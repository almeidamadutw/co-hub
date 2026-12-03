import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { criarClienteAdmin, erroConfig } from "@/utils/apiAuth";
import { obterAcessoCentral } from "@/utils/centralSuporteServer";
import { isTicketId, parseSystem, parseUnit, type CentralSystem, type CentralUnit } from "@/utils/centralSuporte";
import {
  type AdminAction, type AdminData, type AdminResult, type AdminSection, adminActions,
  errorResult, executeBridge, isAdminAction, supportBridge, ticketCategories,
} from "@/utils/centralSupportAdminServer";
import { POST as createMentoriaAccount, PATCH as updateMentoriaAccount, DELETE as archiveMentoriaAccount } from "@/utils/adminUsuariosServer";
import { POST as issueMentoriaCode } from "@/app/api/auth/recuperar-senha/suporte/route";
import { loginVisivel } from "@/utils/loginCEO";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const mentoriaRoles = [
  { value: "mentor", label: "Mentor" },
  { value: "mentorado", label: "Mentorado" },
  { value: "financeiro", label: "Financeiro" },
  { value: "suporte", label: "Suporte" },
];
const mentoriaStatuses = Object.entries({
  active: "Ativo", inactive: "Inativo", pending: "Pendente", blocked: "Bloqueado",
  cancelled: "Cancelado", suspended: "Suspenso",
}).map(([value, label]) => ({ value, label }));
const mentoriaStatusLookup = Object.fromEntries(mentoriaStatuses.map(entry => [entry.value, entry.label]));
const mentoriaAccountFields = [
  { key: "telefone", label: "Telefone" },
  { key: "codigo_inscricao", label: "Código de inscrição", roles: ["mentorado"] },
  { key: "nascimento", label: "Nascimento (AAAA-MM-DD)" },
  { key: "genero", label: "Gênero" },
  { key: "nacionalidade", label: "Nacionalidade" },
  { key: "profissao", label: "Profissão" },
  { key: "cidade", label: "Cidade" },
  { key: "acesso_suporte", label: "Permissão auxiliar de suporte", type: "select",
    options: [{value: "false", label: "Desativada"}, {value: "true", label: "Ativa"}] },
];

function json(body: AdminData, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function record(value: unknown): AdminData {
  return value && typeof value === "object" && !Array.isArray(value) ? value as AdminData : {};
}

function string(value: unknown, limit = 180) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

async function support(req: NextRequest) {
  if (erroConfig()) return json({ error: "A administração precisa ser conectada ao banco deste ambiente." }, 503);
  const actor = await obterAcessoCentral(req);
  if (!actor.ok) return json({ error: actor.mensagem }, actor.status);
  if (actor.role !== "support") return json({ error: "Somente a equipe de suporte pode gerenciar acessos e integrações." }, 403);
  return actor;
}

function allowedUnit(system: CentralSystem, unit: CentralUnit) {
  return system === "mentoria" || system === "cc-one"
    ? unit === "mentoria"
    : unit === "sorocaba" || unit === "salto";
}

function localIntegrations(system: CentralSystem) {
  if (system === "cc-one") return [{
    id: "whatsapp", name: "WhatsApp da Central",
    status: process.env.CENTRAL_SUPPORT_WHATSAPP_ENABLED !== "1" ? "Desativado" :
      process.env.CENTRAL_SUPPORT_WHATSAPP_TOKEN && process.env.CENTRAL_SUPPORT_WHATSAPP_PHONE_ID &&
      process.env.CENTRAL_SUPPORT_WHATSAPP_SUPPORT_TO && process.env.CENTRAL_SUPPORT_WHATSAPP_NEW_TEMPLATE
        ? "Configurado" : "Configuração incompleta",
  }];
  return [{ id: "supabase", name: "Autenticação e banco da Mentoria", status: "Conectado" }];
}

async function mentoriaAccounts(): Promise<AdminResult> {
  const { data, error } = await criarClienteAdmin().from("profiles")
    .select("id,nome,email,role,status,telefone,codigo_inscricao,acesso_suporte,nascimento,genero,nacionalidade,profissao,cidade")
    .is("excluido_em", null).order("nome").limit(1000);
  if (error) return errorResult("Não foi possível consultar as contas da Mentoria.", 502);
  const accounts = (data ?? []).map(p => ({
    id: p.id, name: p.nome, email: loginVisivel(p.email), unit: "mentoria", role: p.role,
    status: mentoriaStatuses.find(s => s.label.toLowerCase() === p.status?.trim()?.toLowerCase())?.value ?? (p.status ? "unknown" : "active"),
    capabilities: p.status?.trim()?.toLowerCase() === "cancelado"
      ? ["account.update", "account.archive"]
      : p.status && p.status.trim().toLowerCase() !== "ativo" ? ["account.update"] : ["account.update", "account.code"],
    fields: {
      telefone: p.telefone ?? "", codigo_inscricao: p.codigo_inscricao ?? "", acesso_suporte: String(Boolean(p.acesso_suporte)),
      nascimento: p.nascimento ?? "", genero: p.genero ?? "", nacionalidade: p.nacionalidade ?? "",
      profissao: p.profissao ?? "", cidade: p.cidade ?? "",
    },
  }));
  return { success: true, definitive: true, status: 200, body: {
    accounts, roles: mentoriaRoles, statuses: mentoriaStatuses, accountFields: mentoriaAccountFields,
    capabilities: adminActions.filter(a => a.startsWith("account.")), accountScope: "tenant",
  } };
}

function options(value: unknown) {
  return Array.isArray(value) ? value.slice(0, 150).map(x => {
    const o = record(x);
    return { value: string(o.value, 180), label: string(o.label, 150) };
  }).filter(x => x.value && x.label) : [];
}

function dateMetadata(value: unknown) {
  if (typeof value !== "string" || value.length > 40) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

function safeMetadata(body: AdminData) {
  const accountFields = Array.isArray(body.accountFields) ? body.accountFields.slice(0, 30).map(entry => {
    const f = record(entry);
    return {
      key: string(f.key, 80), label: string(f.label), required: f.required === true, type: string(f.type, 20),
      options: options(f.options), actions: Array.isArray(f.actions) ? f.actions.filter(isAdminAction) : undefined, placeholder: string(f.placeholder), help: string(f.help, 260), roles: Array.isArray(f.roles) ? f.roles.map(x => string(x, 40)).filter(Boolean) : undefined,
    };
  }) : [];
  const accounts = Array.isArray(body.accounts) ? body.accounts.slice(0, 1000).map(entry => {
    const account = record(entry);
    const fields = record(account.fields);
    return {
      id: string(account.id), name: string(account.name), email: string(account.email, 254),
      unit: string(account.unit, 40), role: string(account.role, 50), status: string(account.status, 50),
      capabilities: Array.isArray(account.capabilities) ? account.capabilities.filter(isAdminAction) : undefined,
      fields: Object.fromEntries(accountFields.filter(f => f.key in fields).map(f => [f.key, string(fields[f.key], 250)])),
    };
  }) : undefined;
  const integrations = Array.isArray(body.integrations) ? body.integrations.slice(0, 25).map(entry => {
    const integration = record(entry);
    const fields = Array.isArray(integration.fields) ? integration.fields.slice(0, 25).map(candidate => {
      const f = record(candidate);
      return {
        key: string(f.key, 80), label: string(f.label), secret: f.secret === true || f.type === "password",
        configured: f.configured === true, type: string(f.type, 25), required: f.required === true,
        options: options(f.options), actions: Array.isArray(f.actions) ? f.actions.filter(isAdminAction) : undefined,
        placeholder: string(f.placeholder), help: string(f.help, 260),
        value: f.secret === true || f.type === "password" ? undefined : string(f.value, 500),
      };
    }) : undefined;
    const meta = record(integration.onboarding);
    const onboarding = meta.provider === "meta" && /^\d{5,25}$/.test(string(meta.appId)) &&
      /^\d{5,25}$/.test(string(meta.configId)) && /^v\d{1,3}\.\d{1,2}$/.test(string(meta.graphVersion))
      ? { provider: "meta", appId: string(meta.appId), configId: string(meta.configId), graphVersion: string(meta.graphVersion) }
      : undefined;
    return {
      onboarding, id: string(integration.id, 80), name: string(integration.name), status: string(integration.status),
      lastAttemptAt: dateMetadata(integration.lastAttemptAt), lastSuccessAt: dateMetadata(integration.lastSuccessAt),
      fields, description: string(integration.description, 250) || undefined,
      actions: Array.isArray(integration.actions) ? integration.actions.filter(isAdminAction) : undefined,
      capabilities: Array.isArray(integration.capabilities) ? integration.capabilities.filter(isAdminAction) : undefined,
    };
  }) : undefined;
  return {
    accounts, integrations, accountFields, roles: options(body.roles), statuses: options(body.statuses),
    accountLoginLabel: string(body.accountLoginLabel, 120) || undefined,
    accountCodeKinds: options(body.accountCodeKinds),
    accountEditableFields: Array.isArray(body.accountEditableFields) ? body.accountEditableFields.map(x => string(x, 80)).filter(Boolean) : undefined,
    capabilities: Array.isArray(body.capabilities) ? body.capabilities.filter(isAdminAction) : [],
    accountScope: body.accountScope === "tenant" ? "tenant" : "unit",
  };
}

async function readAdmin(system: CentralSystem, unit: CentralUnit, section: AdminSection, actorId: string): Promise<AdminResult | null> {
  if (system === "mentoria" || system === "cc-one") {
    if (section === "accounts" && system === "mentoria") return mentoriaAccounts();
    if (section === "accounts" && system === "cc-one" && process.env.CEO_HUB_ORIGIN) {
      const { data, error } = await criarClienteAdmin().rpc("hub_list_central_profiles");
      if (error) return errorResult("Não foi possível consultar os perfis da Central.", 503);
      const accounts = (data ?? []).map((p: { id: string; name: string; email: string; role: string }) => ({
        id: p.id, name: p.name, email: p.email, role: p.role, unit: "mentoria", status: "active"
      }));
      const roles = [{ value: "support", label: "Suporte" }, { value: "approver", label: "Aprovação" }, { value: "requester", label: "Solicitante" }];
      return { success: true, definitive: true, status: 200, body: { accounts, roles, accountScope: "tenant", capabilities: [] } };
    }
    return { success: true, definitive: true, status: 200, body: {
      integrations: section === "integrations" ? localIntegrations(system) : [], capabilities: [],
    } };
  }
  const bridge = supportBridge(system);
  return bridge ? executeBridge(bridge, { system, unit, actorId, action: section === "accounts" ? "accounts.list" : "integrations.list" }) : null;
}

export async function GET(req: NextRequest) {
  const actor = await support(req);
  if (actor instanceof Response) return actor;

  const params = req.nextUrl.searchParams;
  const system = parseSystem(params.get("system"));
  const unit = parseUnit(params.get("unit"));
  const section = params.get("section");
  if (!system || !unit || !allowedUnit(system, unit) || (section !== "accounts" && section !== "integrations")) {
    return json({ error: "Selecione um sistema e uma unidade compatível." }, 400);
  }

  const result = await readAdmin(system, unit, section, actor.userId);
  if (!result) return json({ ok: true, configured: false });
  if (!result.success) return json(result.body, result.status);
  const safe = safeMetadata(result.body);
  const categories = Array.from(new Set(safe.capabilities.flatMap(action => ticketCategories[action])));

  const tickets = categories.length ? await criarClienteAdmin().from("suporte_tickets")
    .select("id,assunto,categoria").eq("sistema", system).eq("unidade", unit).eq("etapa", "em_execucao")
    .not("decidido_em", "is", null).in("categoria", categories)
    .order("updated_at", { ascending: false }).limit(100) : null;

  if (tickets?.error) return json({ error: "Não foi possível conferir os chamados autorizados." }, 503);
  return json({ ok: true, configured: true, ...safe, tickets: (tickets?.data ?? []).map(t => ({
    id: t.id, assunto: t.assunto, actions: safe.capabilities.filter(action => ticketCategories[action].includes(t.categoria)),
  })) });
}

async function changeMentoria(req: NextRequest, action: AdminAction, data: AdminData, ticketId: string): Promise<AdminResult> {
  if (!action.startsWith("account.")) return errorResult("Integração indisponível para alteração.", 404);
  const id = data.id;
  if (action !== "account.create" && !isTicketId(id)) return errorResult("Selecione uma conta." );
  const fields = record(data.fields);
  const headers = { authorization: req.headers.get("authorization") ?? "", "content-type": "application/json" };

  const body = action === "account.code" ?
    { profileId: id, ticketId, identidadeConfirmada: data.identityConfirmed === true } :
    { id, nome: data.name, email: loginVisivel(string(data.email, 254)), role: data.role,
      status: mentoriaStatusLookup[string(data.status, 30)] ?? data.status,
      telefone: fields.telefone, codigo_inscricao: fields.codigo_inscricao,
      nascimento: fields.nascimento, genero: fields.genero, nacionalidade: fields.nacionalidade,
      profissao: fields.profissao, cidade: fields.cidade,
      acesso_suporte: fields.acesso_suporte === undefined ? undefined : fields.acesso_suporte === true || fields.acesso_suporte === "true",
    };

  const route = action === "account.create" ? createMentoriaAccount : action === "account.update" ? updateMentoriaAccount :
    action === "account.archive" ? archiveMentoriaAccount : issueMentoriaCode;
  const method = action === "account.update" ? "PATCH" : action === "account.archive" ? "DELETE" : "POST";
  const response = await route(new NextRequest(req.url, { method, headers, body: JSON.stringify(body) }));
  const result = record(await response.json().catch(() => null));
  if (!response.ok) return {
    ...errorResult(response.status < 500 ? string(result.error) || "A Mentoria recusou a alteração." :
      "A Mentoria não confirmou o resultado da alteração.", response.status),
    definitive: response.status < 500,
  };
  return { success: true, definitive: true, status: 200, body: { data: {
    message: action === "account.code" ? "Código de uso único emitido." : "Alteração registrada na Mentoria.",
    code: typeof result.codigo === "string" ? result.codigo : undefined,
  } } };
}

export async function POST(req: NextRequest) {
  const actor = await support(req);
  if (actor instanceof Response) return actor;
  if (!req.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Formato de envio inválido." }, 415);

  const raw = await req.text().catch(() => "");
  if (!raw || Buffer.byteLength(raw, "utf8") > 32_768) return json({ error: "Pedido inválido ou grande demais." }, 400);
  let body: AdminData;
  try { body = record(JSON.parse(raw)); }
  catch { return json({ error: "Pedido inválido." }, 400); }
  const system = parseSystem(body.system);
  const unit = parseUnit(body.unit);
  const action = body.action;
  if (process.env.CEO_HUB_ORIGIN && typeof action === "string" && action.startsWith("account.")) {
    return json({ error: "Gerencie contas, permissões e códigos pela área de acessos do CEO Club Hub." }, 409);
  }
  const ticketId = body.ticketId;
  const data = record(body.data);
  if (!system || !unit || !allowedUnit(system, unit) || !isAdminAction(action) || !isTicketId(ticketId)) {
    return json({ error: "Selecione a unidade, a operação e um chamado aprovado em execução." }, 400);
  }
  if (action === "account.code" && data.identityConfirmed !== true) {
    return json({ error: "Confirme a identidade do titular por um canal conhecido antes de emitir o código." }, 400);
  }
  if (action === "account.archive" && (system !== "mentoria" || data.confirmed !== true)) {
    return json({ error: "Confirme a exclusão da conta cancelada." }, 400);
  }
  const resource = string(action === "account.create" ? data.email : data.id);
  const emailResource = action.startsWith("account.") && /^[a-z0-9._+%-]+@[a-z0-9.-]+$/i.test(resource);
  const validResource = emailResource || (action !== "account.create" && /^[a-z0-9_.:-]{1,180}$/i.test(resource));
  if (!validResource) return json({ error: "Informe a conta ou integração desta operação." }, 400);
  const bridge = supportBridge(system);
  if (system !== "mentoria" && !bridge) return json({ error: "Conector do sistema indisponível." }, 503);
  const operationId = randomUUID();
  const admin = criarClienteAdmin();
  const { error: claimError } = await admin.rpc("central_support_admin_claim", {
    p_id: operationId, p_ticket_id: ticketId, p_actor_id: actor.userId, p_system: system,
    p_unit: unit, p_action: action, p_resource: resource,
  });
  if (claimError) {
    if (claimError.code === "23505") return json({ error: "Já existe um registro desta operação no chamado. Confira o histórico." }, 409);
    if (claimError.code === "PT403" || claimError.code === "PT400") return json({ error: claimError.message }, claimError.code === "PT403" ? 403 : 400);
    return json({ error: "A Central não conseguiu registrar a operação." }, 503);
  }

  let result: AdminResult;
  try {
    result = bridge ? await executeBridge(bridge, { system, unit, actorId: actor.userId, ticketId, action, operationId, data }) :
      await changeMentoria(req, action, data, ticketId);
  } catch {
    result = { ...errorResult("O sistema não confirmou a alteração.", 502), definitive: false };
  }

  const { data: recorded, error: finishError } = await admin.rpc("central_support_admin_finish", {
    p_id: operationId, p_actor_id: actor.userId,
    p_status: result.success ? "succeeded" : result.definitive ? "rejected" : "uncertain",
  });
  if (finishError || recorded !== true) return json({ error: "A Central não confirmou o registro. Confira a operação no histórico antes de repetir." }, 503);
  if (!result.success) return json(result.body, result.status);
  const details = record(result.body.data);
  return json({ ok: true, data: {
    message: string(details.message, 220) || "Operação registrada no chamado.",
    code: action === "account.code" || action === "account.create" ? string(details.code, 80) : undefined,
  } });
}
