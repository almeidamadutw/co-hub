import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { criarClienteAdmin, erroConfig, verificarAcesso } from "@/utils/apiAuth";
import { centralHubOrigin } from "@/utils/centralHubUrl";
import { isTicketId } from "@/utils/centralSuporte";
import { hashTicketCredential } from "@/utils/centralTicketSession";

const hubOrigins = new Set([
  centralHubOrigin,
  "https://cc-one-hub-git-work-ceo-hub-access-20261203-cczone.vercel.app",
]);

function response(body: object, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return response({ error: "Origem inválida." }, 403);
  }
  if (request.headers.get("content-type")?.split(";", 1)[0] !== "application/json") {
    return response({ error: "Envie dados JSON." }, 415);
  }
  if (erroConfig()) return response({ error: "A Mentoria está indisponível no momento." }, 503);
  if (Number(request.headers.get("content-length") ?? 0) > 512) {
    return response({ error: "Entrada da Central inválida." }, 400);
  }
  const raw = await request.text().catch(() => "");
  let data;
  try { data = raw.length <= 512 ? JSON.parse(raw) : null; } catch {}
  if (!data || typeof data.challenge !== "string" || !/^[a-f0-9]{64}$/.test(data.challenge) ||
      typeof data.hub !== "string" || !hubOrigins.has(data.hub)) {
    return response({ error: "Entrada da Central inválida." }, 400);
  }

  const access = await verificarAcesso(request, ["mentor", "mentorado", "financeiro", "suporte"]);
  if (!access.ok) return response({ error: access.mensagem }, access.status);
  // verificarAcesso has already verified this exact Supabase bearer. Use only
  // its session id and bounded expiration, never its browser-supplied role.
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  let claims;
  try { claims = JSON.parse(Buffer.from(token?.split(".")[1] || "", "base64url").toString("utf8")); } catch {}
  if (claims?.sub !== access.userId || !isTicketId(claims?.session_id) ||
      !Number.isSafeInteger(claims?.exp) || claims.exp * 1000 <= Date.now() || claims.exp * 1000 > Date.now() + 24 * 3600 * 1000) {
    return response({ error: "A sessão da Mentoria expirou. Entre novamente." }, 401);
  }
  const code = randomBytes(32).toString("base64url");
  const { error } = await criarClienteAdmin().rpc("hub_issue_mentoria_requester_entry", {
    p_native_session: claims.session_id,
    p_subject: access.userId,
    p_native_expiry: new Date(claims.exp * 1000).toISOString(),
    p_code_hash: hashTicketCredential(code),
    p_state_hash: data.challenge,
  });
  if (error && ["PT401", "PT403"].includes(error.code)) {
    return response({ error: "A sessão da Mentoria expirou. Entre novamente." }, 401);
  }
  if (error) return response({ error: "Não foi possível iniciar a sessão da Central." }, 503);
  return response({ url: data.hub + "/suporte/#mentoria=" + code }, 200);
}
