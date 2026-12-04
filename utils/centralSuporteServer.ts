import "server-only";
import type { NextRequest } from "next/server";
import { criarClienteAdmin, verificarAcesso } from "@/utils/apiAuth";
import { hashTicketCredential, isTicketActor, ticketCookie, ticketCredential } from "@/utils/centralTicketSession";

type PapelCentral = "support" | "approver" | "requester";

type AcessoCentral =
  | { ok: true; userId: string; role: PapelCentral; approverConfigured: boolean; ticketSession: boolean }
  | { ok: false; status: 401 | 403 | 503; mensagem: string };

export async function obterAcessoCentral(req: NextRequest): Promise<AcessoCentral> {
  const sessao = await verificarAcesso(req, ["mentor", "mentorado", "financeiro", "suporte"]);
  if (!sessao.ok) return sessao;

  return acessoDoPerfil(sessao.userId);
}

async function acessoDoPerfil(userId: string, expectedRole?: "support" | "approver"): Promise<AcessoCentral> {
  const admin = criarClienteAdmin();
  const { data, error } = await admin.rpc("central_suporte_access", {
    p_actor_id: userId,
  }).maybeSingle<{ role: PapelCentral | null; approver_configured: boolean }>();

  if (error) {
    return { ok: false, status: 503, mensagem: "A central está indisponível. Tente novamente em instantes." };
  }
  if (!data?.role || (expectedRole && data.role !== expectedRole)) {
    return { ok: false, status: 403, mensagem: "Seu perfil não tem acesso à central." };
  }
  return { ok: true, userId, role: data.role, approverConfigured: data.approver_configured, ticketSession: Boolean(expectedRole) };
}

// Somente a rota da fila aceita esta sessão. Administração e emissão de códigos
// continuam chamando obterAcessoCentral, que exige o token nativo da Mentoria.
export async function obterAcessoChamados(req: NextRequest): Promise<AcessoCentral> {
  if (req.nextUrl.pathname !== "/api/central-suporte" || req.headers.has("authorization")) {
    return obterAcessoCentral(req);
  }
  const local = req.cookies.get(ticketCookie)?.value;
  if (!local || !ticketCredential.test(local)) {
    return { ok: false, status: 401, mensagem: "Sessão de chamados não encontrada." };
  }
  if (req.method !== "GET" && req.headers.get("origin") !== req.nextUrl.origin) {
    return { ok: false, status: 403, mensagem: "Origem da solicitação inválida." };
  }
  const { data, error } = await criarClienteAdmin().rpc("hub_resolve_central_ticket_session", {
    p_local_hash: hashTicketCredential(local),
  });
  if (error && !["PT401", "PT403"].includes(error.code)) {
    return { ok: false, status: 503, mensagem: "A Central está indisponível. Tente novamente em instantes." };
  }
  if (error || !isTicketActor(data)) {
    return { ok: false, status: 401, mensagem: "Reabra a fila pelo CEO Club Hub para renovar a sessão." };
  }
  const subject = req.headers.get("x-central-subject");
  const discovery = req.method === "GET" && req.nextUrl.searchParams.get("mode") === "role";
  if ((!discovery || subject !== null) && subject !== data.userId) {
    return { ok: false, status: 401, mensagem: "A conta mudou. Reabra a fila pelo CEO Club Hub." };
  }
  return acessoDoPerfil(data.userId, data.role);
}
