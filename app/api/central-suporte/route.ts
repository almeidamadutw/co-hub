import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { criarClienteAdmin, erroConfig } from "@/utils/apiAuth";
import { obterAcessoChamados } from "@/utils/centralSuporteServer";
import { ticketCookie } from "@/utils/centralTicketSession";
import { agendarEnvioWhatsAppSuporte } from "@/utils/centralSupportWhatsApp";
import { emailDoLogin } from "@/utils/loginCEO";
import { centralStages, isAccessCategory, isMentoriaCodeCategory, isTicketId, parseCategory, parseSystem, parseUnit, type CentralAction, type CentralTicket } from "@/utils/centralSuporte";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const proofBucket = "central-suporte-comprovantes";
const storeLimit = 3 * 1024 * 1024;
const listLimit = 200;
const actions = new Set<CentralAction>(["triage", "forward", "approve", "deny", "start", "complete", "reply", "cancel"]);
const companyFields = "hub_company_id,hub_branch_id,hub_company_name,hub_branch_name";
const ticketFields = [
  "id", "usuario_id", "nome_usuario", "email_usuario", "categoria", "prioridade",
  "assunto", "mensagem", "created_at", "updated_at", "responsavel_nome",
  "sistema", "hub_login_alvo", "unidade", "etapa", "identidade_verificada", "legado", "encaminhado_em",
  "aprovador_nome", "decidido_em", "motivo_decisao", "comprovante_texto", "comprovante_path", companyFields,
].join(", ");
const queueFields = "id,assunto,sistema,unidade,etapa,updated_at," + companyFields;
const eventFields = "id,ticket_id,action,actor_id,actor_name,from_stage,to_stage,note,created_at";
const messageFields = "id,ticket_id,autor_id,autor_nome,autor_role,mensagem,tipo,created_at";
type Authorized = Extract<Awaited<ReturnType<typeof obterAcessoChamados>>, { ok: true }>;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function success<T>(data: T) {
  return NextResponse.json({ ok: true, ...data }, { headers: { "Cache-Control": "no-store" } });
}

function safelyLog(operation: string, error: { code?: string }) {
  console.error("[central-suporte]", operation, error.code ?? "unexpected");
}

function readableMutationError(error: { code?: string; message: string }, operation: string) {
  if (error.code === "42501" || error.code === "PT403") return failure("Sua conta não tem permissão para esta ação.", 403);
  if (error.code === "P0002" || error.code === "PT404") return failure("Chamado não encontrado.", 404);
  if (error.code === "22023" || error.code === "23514" || error.code === "PT400") return failure("Confira os campos e tente novamente.", 400);
  if (operation === "cancel" && error.code === "PT409") return failure("Este chamado não pode ser cancelado na etapa atual ou já tem uma operação em andamento ou registrada. Atualize o chamado e confira o histórico.", 409);
  if (error.code === "40001" || error.code === "23505" || error.code === "PT409") return failure("O chamado mudou de etapa. Atualize a fila e tente novamente.", 409);
  if (error.code === "P0001") return failure("A ação não está disponível para este chamado. Confira a etapa e tente novamente.", 409);
  if (error.code === "54000" || error.code === "PT429") return failure("Limite de pedidos atingido. Aguarde antes de enviar outro.", 429);
  safelyLog(operation, error);
  return failure("Serviço temporariamente indisponível. Tente novamente.", 503);
}

function stringField(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function authenticated(req: NextRequest) {
  return req.headers.has("authorization") || req.cookies.has(ticketCookie) || req.headers.has("x-central-subject");
}

function limitedGuestBucket(req: NextRequest) {
  const candidate = (req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim();
  const ip = candidate && isIP(candidate) ? candidate : "unknown";
  const secret = process.env.CENTRAL_SUPPORT_RATE_SECRET ?? process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHmac("sha256", secret).update("central-suporte:" + ip).digest("hex") : null;
}

function projectTicket(row: unknown, role: Authorized["role"]): CentralTicket {
  const { comprovante_path, ...ticket } = row as Omit<CentralTicket, "tem_comprovante"> & { comprovante_path: string | null };
  const staff = role !== "requester";
  return {
    ...ticket,
    tem_comprovante: staff && Boolean(comprovante_path),
    comprovante_texto: staff ? ticket.comprovante_texto : null,
    motivo_decisao: staff ? ticket.motivo_decisao : null,
  };
}

function ticketScope(access: Authorized) {
  if (access.role === "support") return "";
  if (access.role === "approver") return `encaminhado_para_id.eq.${access.userId},usuario_id.eq.${access.userId}`;
  return `usuario_id.eq.${access.userId}`;
}

export async function GET(req: NextRequest) {
  if (erroConfig()) return failure("A Central precisa ser conectada ao banco deste ambiente.", 503);
  const access = await obterAcessoChamados(req);
  if (!access.ok) return failure(access.mensagem, access.status);
  const admin = criarClienteAdmin();
  const params = req.nextUrl.searchParams;
  const ticketId = params.get("ticket");
  const mode = params.get("mode");
  const scope = ticketScope(access);
  if (mode === "role") return success({
    role: access.role, approverConfigured: access.approverConfigured,
    ticketSession: access.ticketSession, userId: access.userId, tickets: [], nextPage: null,
  });

  if (ticketId && !isTicketId(ticketId)) return failure("Chamado inválido.", 400);

  if (mode === "proof") {
    if (!ticketId || access.role === "requester") return failure("Comprovante não encontrado.", 404);
    let proofQuery = admin.from("suporte_tickets").select("comprovante_path").eq("id", ticketId);
    if (scope) proofQuery = proofQuery.or(scope);
    const { data, error } = await proofQuery.maybeSingle();
    if (error) return failure("Não foi possível consultar o comprovante.", 503);
    if (!data?.comprovante_path) return failure("Comprovante não encontrado.", 404);
    const { data: file, error: storageError } = await admin.storage.from(proofBucket).download(data.comprovante_path);
    if (storageError || !file) return failure("Não foi possível abrir o comprovante.", 503);
    return new Response(file.stream(), {
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (mode === "notifications") {
    const { data, error } = await admin.from("central_suporte_notifications")
      .select("id,ticket_id,kind,read_at,created_at").eq("recipient_id", access.userId)
      .order("created_at", { ascending: false }).limit(80);
    if (error) return failure("Não foi possível carregar as notificações.", 503);
    return success({ notifications: data ?? [] });
  }

  if (ticketId) {
    let detailQuery = admin.from("suporte_tickets").select(ticketFields + ",encaminhado_para_id").eq("id", ticketId);
    if (scope) detailQuery = detailQuery.or(scope);
    const { data: row, error: detailError } = await detailQuery.maybeSingle();
    if (detailError) return failure("Não foi possível consultar o chamado.", 503);
    if (!row) return failure("Chamado não encontrado.", 404);
    const { encaminhado_para_id, ...fields } = row as unknown as Record<string, unknown>;
    const ticket = projectTicket(fields, access.role);
    const canDecideForwarded = access.role === "approver" && ticket.etapa === "aguardando_dra" &&
      encaminhado_para_id === access.userId;
    const [events, messages, cancellation] = await Promise.all([
      access.role === "requester" ? Promise.resolve({ data: [], error: null }) :
        admin.from("central_suporte_events").select(eventFields).eq("ticket_id", ticketId).order("event_sequence"),
      admin.from("suporte_ticket_mensagens").select(messageFields).eq("ticket_id", ticketId).order("created_at").order("id"),
      admin.rpc("central_suporte_can_cancel", { p_actor_id: access.userId, p_ticket_id: ticketId }),
    ]);
    if (events.error || messages.error) return failure("Não foi possível carregar o histórico.", 503);
    if (cancellation.error) safelyLog("cancel-check", cancellation.error);
    return success({ ticket, canDecideForwarded, canCancel: cancellation.data === true,
      events: events.data ?? [], messages: messages.data ?? [] });
  }

  const page = Number(params.get("page") ?? "1");
  if (!Number.isSafeInteger(page) || page < 1 || page > 500) return failure("Página inválida.", 400);
  let query = admin.from("suporte_tickets").select(queueFields);
  if (scope) query = query.or(scope);
  const system = parseSystem(params.get("sistema"));
  const unit = parseUnit(params.get("unidade"));
  const category = parseCategory(params.get("categoria"));
  const stage = params.get("etapa");
  const priority = params.get("prioridade");
  const term = params.get("busca")?.replace(/[^\p{L}\p{N}\s@.+_\-]/gu, " ").replace(/[%_]/g, " ").trim().slice(0, 100);
  const accessCodes = ["acesso", "ativacao_acesso", "desativacao_acesso", "alteracao_senha", "codigo", "troca_perfil"];
  if (system) query = query.eq("sistema", system);
  if (unit) query = query.eq("unidade", unit);
  if (category) query = query.eq("categoria", category);
  else if (params.get("aba") === "acessos") query = query.in("categoria", accessCodes);
  if (stage && Object.hasOwn(centralStages, stage)) query = query.eq("etapa", stage);
  if (priority && ["baixa", "media", "alta", "urgente"].includes(priority)) query = query.eq("prioridade", priority);
  if (params.get("identidade") === "verificada") query = query.eq("identidade_verificada", true);
  if (params.get("identidade") === "pendente") query = query.eq("identidade_verificada", false);
  if (term) {
    if (isTicketId(term)) query = query.eq("id", term);
    else query = query.or(`assunto.ilike.%${term}%,nome_usuario.ilike.%${term}%,email_usuario.ilike.%${term}%,login_alvo.ilike.%${term}%`);
  }
  const from = (page - 1) * listLimit;
  const { data, error } = await query.order("updated_at", { ascending: false }).order("id").range(from, from + listLimit);
  if (error) return failure("Não foi possível carregar a fila.", 503);
  return success({
    role: access.role,
    approverConfigured: access.approverConfigured,
    tickets: (data ?? []).slice(0, listLimit),
    nextPage: (data?.length ?? 0) > listLimit ? page + 1 : null,
  });
}

async function imageFormat(proof: File) {
  if (proof.size <= 0 || proof.size > storeLimit) return null;
  const header = Buffer.from(await proof.slice(0, 12).arrayBuffer());
  if (proof.type === "image/png" && header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (proof.type === "image/jpeg" && header[0] === 255 && header[1] === 216 && header[2] === 255) return "jpg";
  if (proof.type === "image/webp" && header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

export async function POST(req: NextRequest) {
  if (erroConfig()) return failure("A Central precisa ser conectada ao banco deste ambiente.", 503);
  const contentType = req.headers.get("content-type") ?? "";
  const multipart = contentType.startsWith("multipart/form-data");
  if (!multipart && !contentType.startsWith("application/json")) return failure("Formato de envio inválido.", 415);
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > (multipart ? storeLimit + 16 * 1024 : 32 * 1024)) return failure("O envio é grande demais.", 413);

  const access = authenticated(req) ? await obterAcessoChamados(req) : null;
  if (access && !access.ok) return failure(access.mensagem, access.status);
  if (multipart && access?.role !== "support") return failure("Sua conta não tem permissão para anexar comprovantes.", 403);

  let body: Record<string, unknown>;
  try {
    const data: unknown = multipart ? Object.fromEntries(await req.formData()) : await req.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) return failure("Solicitação inválida.", 400);
    body = data as Record<string, unknown>;
  } catch {
    return failure("Não foi possível ler a solicitação.", 400);
  }

  const action = stringField(body.action);
  const admin = criarClienteAdmin();
  if (action === "create" && !multipart) {
    const idempotency = body.idempotency;
    const system = parseSystem(body.sistema);
    const unit = parseUnit(body.unidade);
    const category = parseCategory(body.categoria);
    const companyId = isTicketId(body.companyId) ? body.companyId : null;
    const branchId = isTicketId(body.branchId) ? body.branchId : null;
    if ((body.companyId != null && !companyId) || (body.branchId != null && (!companyId || !branchId))) {
      return failure("Selecione uma empresa e uma unidade válidas.", 400);
    }
    if (companyId && isAccessCategory(category) && system !== "cc-one") {
      return failure("Selecione o CEO Club Hub para pedidos de acesso.", 400);
    }
    const subject = stringField(body.assunto);
    const description = stringField(body.mensagem);
    const name = stringField(body.nome);
    const suppliedLogin = stringField(body.login_alvo);
    const mentoriaAccess = system === "mentoria" && isAccessCategory(category);
    const usesAppLogin = (system === "lyrva" || system === "sterya") && isAccessCategory(category);
    const appLogin = suppliedLogin.toLowerCase();
    let accountLogin = mentoriaAccess && suppliedLogin ? emailDoLogin(suppliedLogin) : "";
    if (usesAppLogin && system === "lyrva" && /^[a-z0-9][a-z0-9._-]{2,39}@lyvrafinanceiro$/.test(appLogin)) {
      accountLogin = appLogin;
    }
    if (usesAppLogin && system === "sterya" && /^[a-z0-9][a-z0-9._-]{2,39}@(cpe\.ceoclub|ceoclubcpe)$/.test(appLogin)) {
      accountLogin = appLogin.replace(/@ceoclubcpe$/, "@cpe.ceoclub");
    }
    const email = stringField(body.email).toLowerCase();
    if (!system || (!companyId && !unit) || !category || subject.length < 3 || subject.length > 160 || description.length < 5 || description.length > 5000 || !isTicketId(idempotency)) {
      return failure("Preencha o sistema, a unidade, o tipo de pedido, o assunto e a descrição.", 400);
    }
    if (!access && (name.length < 2 || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return failure("Informe seu nome e um e-mail válido para retorno.", 400);
    }
    if ((mentoriaAccess && suppliedLogin && !accountLogin) ||
        (isMentoriaCodeCategory(system, category) && !access && !accountLogin)) {
      return failure("Informe o login da Mentoria no formato nome@ceoclubmentoria.", 400);
    }
    if (usesAppLogin && !accountLogin) {
      const example = system === "lyrva" ? "nome@lyvrafinanceiro" : "nome@cpe.ceoclub";
      return failure("Informe o login da conta no formato " + example + ".", 400);
    }
    if (!access && stringField(body.confirmacao)) return failure("Não foi possível enviar o chamado.", 400);
    const bucket = access ? null : limitedGuestBucket(req);
    if (!access && !bucket) return failure("Central de suporte indisponível.", 503);
    const hubAccess = system === "cc-one" && isAccessCategory(category);
    const hubLogin = stringField(body.hub_login_alvo).toLowerCase();
    if (hubAccess && !/^[a-z0-9][a-z0-9._-]{0,47}@ceoclubhub$/.test(hubLogin)) {
      return failure("Informe o usuário no formato nome@ceoclubhub.", 400);
    }
    if (hubAccess && !companyId && unit === "outra") return failure("Selecione a unidade do acesso ou todas as unidades do Hub.", 400);
    const ticket = {
      p_actor_id: access?.userId ?? null,
      p_sistema: system,
      p_categoria: category,
      p_assunto: subject,
      p_mensagem: description,
      p_nome: access ? null : name,
      p_email: access ? null : email,
      p_rate_bucket: bucket,
      p_idempotencia: idempotency,
      p_login_alvo: hubAccess ? hubLogin : accountLogin || null,
    };
    const { data, error } = companyId
      ? await admin.rpc("hub_create_company_ticket", { ...ticket, p_company_id: companyId, p_branch_id: branchId })
      : await admin.rpc(hubAccess ? "hub_create_access_ticket" : "central_suporte_create", { ...ticket, p_unidade: unit });
    if (error) return readableMutationError(error, action);
    agendarEnvioWhatsAppSuporte();
    return success({ id: data });
  }

  if (!access) return failure("Entre na sua conta para continuar.", 401);
  if (action === "read") {
    if (!isTicketId(body.ticketId)) return failure("Chamado inválido.", 400);
    const { error } = await admin.from("central_suporte_notifications")
      .update({ read_at: new Date().toISOString() }).eq("recipient_id", access.userId)
      .eq("ticket_id", body.ticketId).is("read_at", null);
    if (error) return failure("Não foi possível atualizar a notificação.", 503);
    return success({});
  }

  const ticketId = body.ticketId;
  const note = stringField(body.text);
  const proof = body.proof;
  if (!isTicketId(ticketId) || !actions.has(action as CentralAction) || note.length > 5000) return failure("Solicitação inválida.", 400);
  if (action === "cancel" && multipart) return failure("Formato de envio inválido.", 415);
  if (action === "deny" && note.length < 3) return failure("Informe o motivo da negativa.", 400);
  if (action === "reply" && !note) return failure("Escreva uma mensagem.", 400);
  if (action === "forward" && !access.approverConfigured) return failure("O login da aprovadora ainda precisa ser vinculado.", 409);
  if (action === "complete" && access.role !== "support") return failure("Somente o suporte pode registrar a execução.", 403);
  if (action === "complete" && !note && !(proof instanceof File)) return failure("Adicione um relato ou um print como comprovação.", 400);

  let proofPath: string | null = null;
  if (proof instanceof File) {
    if (action !== "complete") return failure("O print só pode ser anexado na conclusão.", 400);
    const extension = await imageFormat(proof);
    if (!extension) return failure("Envie um print PNG, JPEG ou WebP de até 3 MB.", 400);
    const { data: allowed, error: lookupError } = await admin.from("suporte_tickets")
      .select("id").eq("id", ticketId).eq("etapa", "em_execucao").maybeSingle();
    if (lookupError) return failure("Não foi possível consultar o chamado.", 503);
    if (!allowed) return failure("O chamado precisa estar em execução.", 409);
    proofPath = `${ticketId}/${randomUUID()}.${extension}`;
    const { error: uploadError } = await admin.storage.from(proofBucket)
      .upload(proofPath, proof, { contentType: proof.type, upsert: false });
    if (uploadError) return failure("Não foi possível salvar o print.", 503);
  }

  const { data, error } = await admin.rpc("central_suporte_transition", {
    p_actor_id: access.userId, p_ticket_id: ticketId, p_action: action,
    p_text: action === "cancel" ? null : note || null, p_proof_path: proofPath,
  });
  if (error) {
    if (proofPath && error.code) {
      const { data: saved, error: lookupError } = await admin.from("suporte_tickets")
        .select("comprovante_path").eq("id", ticketId).maybeSingle();
      if (!lookupError && saved?.comprovante_path !== proofPath) {
        await admin.storage.from(proofBucket).remove([proofPath]);
      }
    }
    return readableMutationError(error, action);
  }
  return success({ id: data });
}
