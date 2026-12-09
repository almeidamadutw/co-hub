import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getVercelOidcTokenSync } from "@vercel/oidc";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteAdmin, type UserRole } from "@/utils/apiAuth";
import { centralHubOrigin } from "@/utils/centralHubUrl";

export const mentoriaOrigin = "https://www.ceoclubmentoria.app.br";
export const hubWorkspace = centralHubOrigin + "/espaco/";
export const pkceCookie = "__Host-mentoria-hub-pkce";
export const handoffCookie = "__Host-mentoria-hub-entrada";
export const embeddedPkceCookie = "__Host-mentoria-hub-embed-pkce";
export const embeddedHandoffCookie = "__Host-mentoria-hub-embed-entrada";
export const handoffSeconds = 90;
export const credentialPattern = /^[A-Za-z0-9_-]{43}$/;
export const otpPattern = /^[a-f0-9]{56,64}$/i;
const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const roles = new Set<UserRole>(["mentor", "mentorado", "financeiro", "suporte"]);
const cookieOptions = { path: "/", httpOnly: true, secure: true, sameSite: "lax" } as const;

type Subject = { id: string; email: string; role: UserRole };

export function hubRedirect(destination: string | URL, status = 303) {
  const response = NextResponse.redirect(destination, status);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function sessionJson(body: object, status: number, embedded: boolean) {
  const response = NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
  setEntryCookie(response, embedded ? embeddedHandoffCookie : handoffCookie, "", 0, embedded);
  return response;
}

export function setEntryCookie(response: NextResponse, name: string, value: string, maxAge: number, embedded: boolean) {
  response.cookies.set(name, value, {
    ...cookieOptions,
    sameSite: embedded ? "none" : "lax",
    partitioned: embedded,
    maxAge,
  });
}

export function embeddedEntry(request: NextRequest) {
  return request.nextUrl.searchParams.get("embed") === "1";
}

export function embeddedAuthorization(state: string, challenge: string) {
  const nonce = randomBytes(16).toString("base64");
  const message = JSON.stringify({ type: "ceo-club-hub:authorize", state, challenge });
  const document = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Mentoria CEO Club</title><script nonce="${nonce}">if (window.parent !== window) window.parent.postMessage(${message}, ${JSON.stringify(centralHubOrigin)});</script></html>`;
  return new NextResponse(document, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors ${centralHubOrigin}; base-uri 'none'`,
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function canonicalMentoria(request: NextRequest) {
  return request.nextUrl.origin === mentoriaOrigin;
}

export function prepareHubLaunch() {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const target = new URL("/api/hub", centralHubOrigin);
  target.search = new URLSearchParams({ action: "authorize", app: "mentoria", state, challenge }).toString();
  return { target, state, challenge, cookie: state + "." + verifier };
}

export function readHubLaunch(request: NextRequest, embedded: boolean) {
  const name = embedded ? embeddedPkceCookie : pkceCookie;
  const [state, verifier, extra] = (request.cookies.get(name)?.value ?? "").split(".");
  const search = request.nextUrl.searchParams;
  const code = search.get("code");
  const returnedState = search.get("state");
  if (extra !== undefined || search.getAll("code").length !== 1 || search.getAll("state").length !== 1 ||
      !credentialPattern.test(state) || !credentialPattern.test(verifier ?? "") ||
      !code || !credentialPattern.test(code) || returnedState !== state) return null;
  return { code, verifier };
}

export async function exchangeHubLaunch(code: string, verifier: string) {
  const response = await fetch(new URL("/api/hub?action=exchange", centralHubOrigin), {
    method: "POST",
    headers: { Authorization: "Bearer " + getVercelOidcTokenSync(), "Content-Type": "application/json" },
    body: JSON.stringify({ app: "mentoria", code, verifier }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) return null;
  const result = await response.json();
  if (typeof result?.token !== "string" || !credentialPattern.test(result.token) ||
      result.grant?.app !== "mentoria" || !uuidPattern.test(result.grant.subject ?? "")) return null;
  return { token: result.token as string, subject: result.grant.subject as string };
}

export function appTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function mentoriaSubject(hubTokenHash: string): Promise<Subject | null> {
  const result = await criarClienteAdmin().rpc("mentoria_hub_subject", { p_hub_token_hash: hubTokenHash });
  const value = result.data;
  if (result.error || !value || !uuidPattern.test(value.id ?? "") ||
      typeof value.email !== "string" || value.email.length > 320 || !value.email.includes("@") ||
      !roles.has(value.role)) return null;
  return value as Subject;
}

function handoffSignature(payload: string) {
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("O acesso à Mentoria está indisponível.");
  return createHmac("sha256", key).update("mentoria-hub-entrada\0").update(payload).digest("base64url");
}

export function createHandoff(appToken: string, otp: string) {
  const deadline = Math.floor(Date.now() / 1000) + handoffSeconds;
  const payload = [appToken, otp, String(deadline)].join(".");
  return payload + "." + handoffSignature(payload);
}

export function readHandoff(value?: string) {
  const [token, otp, expiry, signature, extra] = (value ?? "").split(".");
  const now = Math.floor(Date.now() / 1000);
  const deadline = Number(expiry);
  if (extra !== undefined || !credentialPattern.test(token) || !otpPattern.test(otp ?? "") ||
      !/^\d{10}$/.test(expiry ?? "") || deadline <= now || deadline > now + handoffSeconds ||
      !credentialPattern.test(signature ?? "")) return null;
  const signed = handoffSignature([token, otp, expiry].join("."));
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(signed))) return null;
  return { hubTokenHash: appTokenHash(token), otp };
}

export async function mentoriaHubOnly() {
  const { data, error } = await criarClienteAdmin().rpc("mentoria_hub_only");
  if (error || typeof data !== "boolean") throw new Error("Configuração de acesso indisponível.");
  return data;
}
