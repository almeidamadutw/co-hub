import { NextRequest } from "next/server";
import { activeSession, fail, sessionCookie } from "@/utils/hubServer";

// Only operations used by the Mentoria client are exposed through its session.
const resources = new Set([
  "agenda_eventos",
  "aulas",
  "financeiro_ajustes_administrativos",
  "financeiro_cobrancas",
  "materiais_aula",
  "modulo_atividades_mentorados",
  "modulo_liberacoes",
  "modulos",
  "profiles",
  "progresso_aulas",
  "simulado_alternativas",
  "simulado_perguntas",
  "simulado_respostas",
  "simulado_tentativas",
  "simulados",
  "suporte_logs",
]);
const functions = new Set([
  "financeiro_criar_cobranca",
  "financeiro_listar_cobrancas_suporte",
  "financeiro_listar_historico_suporte",
  "financeiro_listar_minhas_cobrancas",
  "pode_ajustar_financeiro",
  "suporte_registrar_log",
]);
const personalFields = new Set([
  "nome",
  "telefone",
  "genero",
  "nascimento",
  "nacionalidade",
  "profissao",
  "cidade",
  "updated_at",
]);

const safeHeaders = [
  "accept",
  "content-type",
  "prefer",
  "range",
  "range-unit",
  "x-upsert",
  "if-match",
  "if-none-match",
];
const resultHeaders = [
  "content-type",
  "content-range",
  "range-unit",
  "etag",
  "preference-applied",
];

async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  if (
    !["HEAD", "GET"].includes(req.method) &&
    req.headers.get("origin") !== req.nextUrl.origin
  )
    return fail(403);
  const { path } = await ctx.params;
  if (
    !["rest", "storage"].includes(path[0]) ||
    path[1] !== "v1" ||
    !path.slice(2).length ||
    path.some(
      (p) => !p || p === "." || p === ".." || /[\\/%?#\u0000-\u001f]/.test(p),
    )
  )
    return fail(404);
  if (path[0] === "storage" && path[2] !== "object") return fail(404);
  try {
    const session = await activeSession(
      "mentoria",
      req.cookies.get(sessionCookie("mentoria"))?.value,
    );
    if (!session) return fail(401);
    if (path[0] === "rest") {
      const allowed =
        (path.length === 3 && resources.has(path[2])) ||
        (path.length === 4 && path[2] === "rpc" && functions.has(path[3]));
      if (!allowed) return fail(403);
    }
    if (path[0] === "storage") {
      const bucket = ["sign", "authenticated", "public"].includes(path[3])
        ? path[4]
        : path[3];
      if (
        ![
          "ceo-club-biblioteca",
          "ceo-club-materiais",
          "ceo-club-avatares",
        ].includes(bucket)
      )
        return fail(403);
    }
    const base = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    base.pathname = "/" + path.map(encodeURIComponent).join("/");
    base.search = req.nextUrl.search;
    if (path[2] === "profiles" && !["HEAD", "GET"].includes(req.method)) {
      if (
        req.method !== "PATCH" ||
        !req.headers.get("content-type")?.startsWith("application/json")
      )
        return fail(403);
      const values = await req.clone().json();
      if (
        !values ||
        typeof values !== "object" ||
        Array.isArray(values) ||
        Object.keys(values).some((field) => !personalFields.has(field))
      )
        return fail(403);
      base.searchParams.set("id", "eq." + session.grant.subject);
    }
    const key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!key) return fail(503);
    const headers = new Headers({
      apikey: key,
      Authorization: "Bearer " + session.native,
    });
    for (const h of safeHeaders)
      if (req.headers.has(h)) headers.set(h, req.headers.get(h)!);
    const upstream = await fetch(base, {
      method: req.method,
      headers,
      body: ["GET", "HEAD"].includes(req.method)
        ? undefined
        : await req.arrayBuffer(),
      cache: "no-store",
      redirect: "error",
    });
    const out = new Headers({ "Cache-Control": "private, no-store" });
    for (const h of resultHeaders)
      if (upstream.headers.has(h)) out.set(h, upstream.headers.get(h)!);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: out,
    });
  } catch {
    return fail(503);
  }
}
export {
  handle as GET,
  handle as HEAD,
  handle as POST,
  handle as PATCH,
  handle as DELETE,
  handle as PUT,
};
