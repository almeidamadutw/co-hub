import "server-only";
import type { NextRequest } from "next/server";
import { criarClienteAdmin, verificarAcesso } from "@/utils/apiAuth";

type PapelCentral = "support" | "approver" | "requester";

type AcessoCentral =
  | { ok: true; userId: string; role: PapelCentral; approverConfigured: boolean }
  | { ok: false; status: 401 | 403 | 503; mensagem: string };

export async function obterAcessoCentral(req: NextRequest): Promise<AcessoCentral> {
  const sessao = await verificarAcesso(req, ["mentor", "mentorado", "financeiro", "suporte"]);
  if (!sessao.ok) return sessao;

  const admin = criarClienteAdmin();
  const { data, error } = await admin.rpc("central_suporte_access", {
    p_actor_id: sessao.userId,
  }).maybeSingle<{ role: PapelCentral | null; approver_configured: boolean }>();

  if (error) {
    return { ok: false, status: 503, mensagem: "A central está indisponível. Tente novamente em instantes." };
  }
  if (!data?.role) {
    return { ok: false, status: 403, mensagem: "Seu perfil não tem acesso à central." };
  }
  return { ok: true, userId: sessao.userId, role: data.role, approverConfigured: data.approver_configured };
}
