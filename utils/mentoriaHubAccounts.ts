import "server-only";
import { randomUUID } from "node:crypto";
import { criarClienteAdmin } from "@/utils/apiAuth";
import { arquivarContaMentoria, criarContaMentoria, editarContaMentoria } from "@/utils/adminUsuariosServer";
import { ticketCategories } from "@/utils/centralSupportAdminServer";
import { isTicketId } from "@/utils/centralSuporte";
import { emailDoLogin, loginVisivel } from "@/utils/loginCEO";
import { ErroCodigoSuporte, gerarCodigo } from "@/utils/passwordRecoveryServer";

const operations = {
  "account-create": "account.create",
  "account-update": "account.update",
  "account-archive": "account.archive",
  "account-code": "account.code",
} as const;
type Operation = keyof typeof operations;
const profileFields = "id,nome,email,role,status,telefone,codigo_inscricao,acesso_suporte,nascimento,genero,nacionalidade,profissao,cidade";
const changeFields = new Set(profileFields.split(",").filter(field => field !== "id"));
const creationFields = new Set(["nome", "email", "role", "status", "telefone", "codigo_inscricao", "acesso_suporte"]);

function result(status: number, body: Record<string, unknown>) {
  return { status, body };
}

function error(status: number, message: string) {
  return result(status, { error: message });
}

export function isMentoriaAccountAction(value: unknown): value is Operation | "account-overview" {
  return value === "account-overview" || (typeof value === "string" && Object.hasOwn(operations, value));
}

export async function mentoriaHubAccounts(
  action: Operation | "account-overview", input: Record<string, unknown>, subject: string,
  admin: ReturnType<typeof criarClienteAdmin>,
) {
  if (!isTicketId(input.ticketId)) return error(400, "Abra um chamado de acesso da Mentoria aprovado em execução.");
  const { data: ticket, error: ticketError } = await admin.from("suporte_tickets")
    .select("usuario_id,role_usuario,email_usuario,login_alvo,identidade_verificada,categoria,aprovador_id,decidido_em")
    .eq("id", input.ticketId).eq("sistema", "mentoria").eq("unidade", "mentoria").eq("etapa", "em_execucao")
    .maybeSingle();
  if (ticketError) return error(503, "Não foi possível conferir o chamado.");
  if (!ticket?.aprovador_id || !ticket.decidido_em) return error(403, "Selecione um chamado da Mentoria aprovado em execução.");

  const allowed = Object.entries(operations)
    .filter(([, action]) => ticketCategories[action].includes(ticket.categoria))
    .map(([name]) => name);
  if (!allowed.length || (action !== "account-overview" && !allowed.includes(action))) {
    return error(403, "O tipo do chamado não autoriza esta operação.");
  }
  const login = loginVisivel(ticket.login_alvo ?? ticket.email_usuario);
  const email = emailDoLogin(login);
  // A ticket registered by support on behalf of a person binds an explicitly verified login.
  // A ticket from the account holder binds their authenticated profile UUID.
  const selfRequest = isTicketId(ticket.usuario_id) && ticket.role_usuario !== "suporte";
  if (!selfRequest && (!email || (ticket.role_usuario === "suporte" && !ticket.login_alvo))) {
    return error(403, "O chamado precisa identificar o login da conta da Mentoria.");
  }
  const query = admin.from("profiles").select(profileFields).is("excluido_em", null);
  const { data: profile, error: profileError } = await (
    selfRequest ? query.eq("id", ticket.usuario_id) : query.eq("email", email)
  ).maybeSingle();
  if (profileError) return error(503, "Não foi possível conferir a conta da Mentoria.");
  if (profile && ticket.login_alvo && emailDoLogin(loginVisivel(profile.email)) !== email) {
    return error(403, "O login do chamado não corresponde à conta.");
  }
  const existingLogin = profile ? loginVisivel(profile.email) : login;
  const active = !profile?.status || profile.status.trim().toLowerCase() === "ativo";
  const cancelled = profile?.status?.trim().toLowerCase() === "cancelado";
  const actions = allowed.filter(name => name === "account-create" ? !profile && Boolean(email) :
    profile && (name === "account-update" || (name === "account-archive" ? cancelled && profile.id !== subject : active)));

  if (action === "account-overview") return result(200, {
    login: existingLogin, profile: profile ? { ...profile, email: existingLogin } : null, actions,
  });
  if (!actions.includes(action) || (action !== "account-create" && input.profileId !== profile?.id)) {
    return error(409, "Confira a situação e a conta associada ao chamado.");
  }
  if ((!ticket.identidade_verificada || action === "account-code") && input.identityConfirmed !== true) {
    return error(400, "Confirme a identidade da pessoa por um canal conhecido.");
  }
  if (action === "account-code") {
    try {
      const code = await gerarCodigo(profile!.id, subject, input.ticketId);
      return result(200, { code, message: "Código de uso único emitido." });
    } catch (caught) {
      return caught instanceof ErroCodigoSuporte
        ? error(caught.status, caught.message)
        : error(409, "Não foi possível emitir o código. Confira o histórico do chamado.");
    }
  }
  if (action === "account-archive" && input.confirmed !== true) return error(400, "Confirme a exclusão da conta cancelada.");
  const { fields } = input;
  if (action !== "account-archive" && (
    !fields || typeof fields !== "object" || Array.isArray(fields) ||
    !Object.entries(fields).every(([key, value]) =>
      (action === "account-create" ? creationFields : changeFields).has(key) &&
      (key === "acesso_suporte" ? typeof value === "boolean" : typeof value === "string" && value.length <= 320))
  )) return error(400, "Confira os campos do cadastro.");
  if (action === "account-create" && fields && (fields as Record<string, unknown>).email !== login) {
    return error(409, "O login deve corresponder à conta indicada no chamado.");
  }

  const operation = randomUUID();
  const { error: claimError } = await admin.rpc("central_support_admin_claim", {
    p_id: operation, p_ticket_id: input.ticketId, p_actor_id: subject, p_system: "mentoria",
    p_unit: "mentoria", p_action: operations[action], p_resource: profile?.id ?? email,
  });
  if (claimError?.code === "23505") return error(409, "Já existe uma operação registrada neste chamado. Confira o histórico.");
  if (claimError) return claimError.code === "PT403" ? error(403, claimError.message) : error(503, "Não foi possível reservar a operação.");

  let status: "succeeded" | "rejected" | "uncertain" = "uncertain";
  let payload: Record<string, unknown> = {};
  let responseStatus = 503;
  try {
    const response = action === "account-create" ? await criarContaMentoria({ ...fields as object, email: login }, subject) :
      action === "account-update" ? await editarContaMentoria({ ...fields as object, id: profile!.id }, subject) :
        await arquivarContaMentoria({ id: profile!.id }, subject);
    payload = await response.json();
    responseStatus = response.status;
    status = response.ok ? "succeeded" : responseStatus < 500 ? "rejected" : "uncertain";
  } catch { /* Keep the record if the provider's operation may have succeeded. */ }

  const { data: recorded, error: finishError } = await admin.rpc("central_support_admin_finish", {
    p_id: operation, p_actor_id: subject, p_status: status,
  });
  if (finishError || !recorded || status === "uncertain") {
    return error(503, "A Mentoria não confirmou a operação. Confira o cadastro e o histórico antes de tentar novamente.");
  }
  if (status === "rejected") {
    return error(responseStatus, typeof payload.error === "string" ? payload.error : "A Mentoria recusou a operação.");
  }
  return result(200, {
    message: typeof payload.aviso === "string" ? payload.aviso : "Operação registrada no chamado.",
    code: action === "account-create" && typeof payload.codigo === "string" ? payload.codigo : undefined,
  });
}
