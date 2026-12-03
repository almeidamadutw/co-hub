import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

export type Audience = "central" | "mentoria";
type HubIdentity = { id: string; username: string; displayName: string };
type Provision = { kind: "new"; mentoriaRole?: string };
export type Grant = {
  provision?: Provision | null;
  app: string;
  role: string;
  subject: string;
  units: string[];
};
type NativeSession = {
  token: string;
  native: string;
  exp: number;
  subject: string;
};
type Proof = { state: string; verifier: string; exp: number; query: string };

export function hubOrigin() {
  const value = process.env.CEO_HUB_ORIGIN;
  if (!value) return null;
  const url = new URL(value);
  if (
    url.protocol !== "https:" &&
    !(process.env.NODE_ENV !== "production" && url.hostname === "localhost")
  )
    throw new Error("Origem do Hub inválida.");
  return url.origin;
}

export function validApp(value: unknown): value is Audience {
  return value === "mentoria" || value === "central";
}

function secret(app: Audience) {
  const value =
    process.env[
      "CEO_HUB_" + app.replaceAll("-", "_").toUpperCase() + "_SECRET"
    ];
  if (!value || value.length < 32)
    throw new Error("Conexão com o Hub indisponível.");
  return value;
}

function encrypt<T>(app: Audience, kind: string, data: T) {
  const iv = randomBytes(12);
  const key = createHash("sha256")
    .update(kind + ":" + app + ":" + secret(app))
    .digest();
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(data)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

function decrypt<T extends { exp: number }>(
  app: Audience,
  kind: string,
  raw?: string,
): T | null {
  if (!raw || raw.length > 4000) return null;
  try {
    const data = Buffer.from(raw, "base64url");
    const key = createHash("sha256")
      .update(kind + ":" + app + ":" + secret(app))
      .digest();
    const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    const value = JSON.parse(
      Buffer.concat([
        cipher.update(data.subarray(28)),
        cipher.final(),
      ]).toString(),
    );
    return Number.isFinite(value.exp) && value.exp > Date.now() ? value : null;
  } catch {
    return null;
  }
}

export const sessionCookie = (app: Audience) => "hub_" + app + "_session";
const proofCookie = (app: Audience) => "hub_" + app + "_proof";
export const cookieOptions = {
  path: "/",
  httpOnly: true,
  secure: true,
  sameSite: "none",
  partitioned: true,
} as const;
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};
export const fail = (status: number) =>
  new NextResponse(
    "Acesso indisponível. Abra o aplicativo de novo na área de acesso do CEO Club Hub.",
    { status, headers: privateHeaders },
  );

export function begin(req: NextRequest, app: Audience, query = "") {
  const origin = hubOrigin();
  if (!origin) return fail(503);
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const target = new URL("/api/hub", origin);
  target.search = new URLSearchParams({
    action: "authorize",
    app,
    state,
    challenge,
  }).toString();
  const response = NextResponse.redirect(target, { headers: privateHeaders });
  const proof = encrypt<Proof>(app, "proof", {
    state,
    verifier,
    query,
    exp: Date.now() + 300000,
  });
  response.cookies.set(proofCookie(app), proof, {
    ...cookieOptions,
    maxAge: 300,
  });
  return response;
}

async function requestHub(
  app: Audience,
  action: "exchange" | "introspect",
  data: Record<string, string>,
) {
  const origin = hubOrigin();
  if (!origin) return null;
  const result = await fetch(new URL("/api/hub?action=" + action, origin), {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(7000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + secret(app),
    },
    body: JSON.stringify({ app, ...data }),
  });
  if (!result.ok) return null;
  const response = await result.json();
  const grant = response?.grant as Grant | undefined;
  if (
    !grant ||
    grant.app !== app ||
    typeof grant.role !== "string" ||
    typeof grant.subject !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      grant.subject,
    ) ||
    !Array.isArray(grant.units)
  )
    return null;
  return {
    grant,
    user: response.user as HubIdentity | undefined,
    token: response.token as string | undefined,
    until: Date.parse(response.expiresAt),
  };
}

export function userClient(native: string) {
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) throw new Error("Aplicativo indisponível.");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: native
      ? { headers: { Authorization: "Bearer " + native } }
      : undefined,
  });
}

async function nativeSession(
  grant: Grant,
  userIdentity: HubIdentity | undefined,
  until: number,
) {
  const key =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) throw new Error("Aplicativo indisponível.");
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const subject = grant.subject;
  let {
    data: { user },
    error: lookupError,
  } = await admin.auth.admin.getUserById(subject);
  if (grant.provision != null) {
    if (
      grant.provision.kind !== "new" ||
      !userIdentity ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        userIdentity.id,
      ) ||
      !/^[a-z0-9][a-z0-9._-]{0,47}@ceoclubhub$/.test(userIdentity.username) ||
      typeof userIdentity.displayName !== "string" ||
      !userIdentity.displayName.trim() ||
      userIdentity.displayName.length > 160
    )
      return null;
    if (grant.app === "central" && grant.role !== "requester") return null;
    const centralOnly =
      grant.app === "central" && !grant.provision.mentoriaRole;
    const role =
      grant.app === "central"
        ? (grant.provision.mentoriaRole ?? "mentorado")
        : grant.role;
    if (
      !["mentor", "mentorado", "financeiro"].includes(role) ||
      (grant.app === "mentoria" && !grant.units.includes("mentoria"))
    )
      return null;
    const email = "hub." + subject + "@identity.invalid";
    if (!user) {
      if (lookupError?.status !== 404 && lookupError?.code !== "user_not_found")
        return null;
      const created = await admin.auth.admin.createUser({
        id: subject,
        email,
        email_confirm: true,
        password: randomBytes(32).toString("base64url"),
        app_metadata: {
          hub_broker: "ceoclubhub",
          hub_user_id: userIdentity.id,
          hub_username: userIdentity.username,
        },
        user_metadata: { nome: userIdentity.displayName, role },
      });
      // A concurrent exchange can create the reserved user first. Resolve only the reserved UUID.
      user =
        created.data.user ??
        (await admin.auth.admin.getUserById(subject)).data.user;
    }
    if (
      user?.id !== subject ||
      user.email !== email ||
      user.app_metadata.hub_broker !== "ceoclubhub" ||
      user.app_metadata.hub_user_id !== userIdentity.id
    )
      return null;
    const prepared = await admin.rpc("hub_prepare_native_profile", {
      p_subject: subject,
      p_hub: userIdentity.id,
      p_name: userIdentity.displayName,
      p_role: role,
      p_units: grant.units,
      p_central_only: centralOnly,
    });
    if (prepared.error) return null;
  }
  if (!user?.email || user.id !== subject) return null;
  const link = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: user.email,
  });
  if (link.error || link.data.user.id !== subject) return null;
  // Resume only the existing local identity after verifying the bound UUID on both sides.
  const result = await userClient("").auth.verifyOtp({
    type: "magiclink",
    token_hash: link.data.properties.hashed_token,
  });
  if (
    result.error ||
    result.data.user?.id !== subject ||
    !result.data.session?.expires_at
  )
    return null;
  const native = result.data.session.access_token;
  const exp = Math.min(result.data.session.expires_at * 1000, until);
  if (!Number.isFinite(exp) || exp <= Date.now()) return null;
  const { session_id } = JSON.parse(
    Buffer.from(native.split(".")[1], "base64url").toString(),
  );
  if (typeof session_id !== "string") return null;
  const registered = await admin.rpc("hub_register_native_session", {
    p_session: session_id,
    p_subject: subject,
    p_until: new Date(exp).toISOString(),
  });
  if (registered.error)
    throw new Error("A configuração de sessão local está incompleta.");
  return { native, exp };
}

async function localGrant(grant: Grant, native: string) {
  const client = userClient(native);
  const { data: profile } = await client
    .from("profiles")
    .select("role,status,excluido_em,hub_central_only")
    .eq("id", grant.subject)
    .maybeSingle();
  if (
    !profile ||
    profile.excluido_em ||
    (profile.status && profile.status.toLowerCase() !== "ativo")
  )
    return false;
  if (grant.app === "central") {
    const { criarClienteAdmin } = await import("@/utils/apiAuth");
    const { data } = await criarClienteAdmin()
      .rpc("central_suporte_access", { p_actor_id: grant.subject })
      .maybeSingle<{ role: string }>();
    if (data?.role !== grant.role) return false;
    return (
      grant.role === "requester" ||
      ["sorocaba", "salto", "mentoria", "outra"].every((unit) =>
        grant.units.includes(unit),
      )
    );
  }
  return (
    !profile.hub_central_only &&
    grant.units.includes("mentoria") &&
    ["mentor", "mentorado", "financeiro", "suporte"].includes(grant.role) &&
    profile.role === grant.role
  );
}

function destination(app: Audience, role: string, query: string) {
  if (app === "central")
    return "/central-suporte/interna" + (query ? "?" + query : "");
  if (role === "suporte") return "/suporte/biblioteca";
  if (role === "financeiro") return "/mentor/financeiro";
  return role === "mentor" ? "/mentor/dashboard" : "/mentorado/dashboard";
}

export async function activeSession(app: Audience, raw?: string) {
  const session = decrypt<NativeSession>(app, "session", raw);
  if (!session) return null;
  const current = await requestHub(app, "introspect", { token: session.token });
  if (
    !current ||
    current.grant.subject !== session.subject ||
    !(await localGrant(current.grant, session.native))
  )
    return null;
  return { native: session.native, grant: current.grant };
}

export async function finish(req: NextRequest, app: Audience) {
  const proof = decrypt<Proof>(
    app,
    "proof",
    req.cookies.get(proofCookie(app))?.value,
  );
  const code = req.nextUrl.searchParams.get("code");
  if (
    !proof ||
    proof.state !== req.nextUrl.searchParams.get("state") ||
    !code ||
    code.length > 512
  )
    return fail(403);
  const response = await requestHub(app, "exchange", {
    code,
    verifier: proof.verifier,
  });
  if (!response?.token) return fail(403);
  const pair = await nativeSession(
    response.grant,
    response.user,
    response.until,
  );
  if (!pair || !(await localGrant(response.grant, pair.native)))
    return fail(403);
  const target = destination(app, response.grant.role, proof.query);
  const result = NextResponse.redirect(new URL(target, req.url), {
    headers: privateHeaders,
  });
  const sealed = encrypt<NativeSession>(app, "session", {
    ...pair,
    token: response.token,
    subject: response.grant.subject,
  });
  if (sealed.length > 3800) return fail(503);
  result.cookies.set(sessionCookie(app), sealed, {
    ...cookieOptions,
    expires: new Date(pair.exp),
  });
  result.cookies.set(proofCookie(app), "", { ...cookieOptions, maxAge: 0 });
  return result;
}
