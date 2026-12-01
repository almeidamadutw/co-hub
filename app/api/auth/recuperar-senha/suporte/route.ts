import { NextRequest, NextResponse } from "next/server";
import { criarClienteAdmin, erroConfig } from "@/utils/apiAuth";
import { isTicketId } from "@/utils/centralSuporte";
import { obterAcessoCentral } from "@/utils/centralSuporteServer";
import { ErroCodigoSuporte, erroChamadoCodigo, gerarCodigo } from "@/utils/passwordRecoveryServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resposta(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function acessar(request: NextRequest) {
  if (erroConfig()) return resposta({ error: "Serviço de códigos indisponível." }, 503);
  const permissao = await obterAcessoCentral(request);
  if (!permissao.ok) return resposta({ error: permissao.mensagem }, permissao.status);
  if (permissao.role !== "support") return resposta({ error: "Somente o suporte pode emitir códigos." }, 403);
  return permissao;
}

export async function GET(request: NextRequest) {
  const acesso = await acessar(request);
  if (acesso instanceof Response) return acesso;
  const ticketId = request.nextUrl.searchParams.get("ticket");
  if (!isTicketId(ticketId)) return resposta({ error: "Abra um chamado aprovado antes de gerar o código." }, 400);

  const { data, error } = await criarClienteAdmin().rpc("central_suporte_alvo_codigo", {
    p_actor_id: acesso.userId, p_ticket_id: ticketId,
  }).single();
  if (error) {
    const falha = erroChamadoCodigo(error);
    return resposta({ error: falha.message }, falha.status);
  }
  return resposta({ ok: true, conta: data });
}

export async function POST(request: NextRequest) {
  const acesso = await acessar(request);
  if (acesso instanceof Response) return acesso;
  const body = await request.json().catch(() => null);
  if (!isTicketId(body?.ticketId) || !isTicketId(body?.profileId)) {
    return resposta({ error: "Abra um chamado aprovado antes de gerar o código." }, 400);
  }
  if (body.identidadeConfirmada !== true) {
    return resposta({ error: "Confirme a identidade da pessoa por um canal já conhecido." }, 400);
  }

  try {
    const codigo = await gerarCodigo(body.profileId, acesso.userId, body.ticketId);
    return resposta({ ok: true, codigo });
  } catch (error) {
    if (error instanceof ErroCodigoSuporte) return resposta({ error: error.message }, error.status);
    return resposta({ error: "Não foi possível gerar o código. Confira se a conta está ativa e tente novamente." }, 409);
  }
}
