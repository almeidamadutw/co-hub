import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  alphabeticalSupportOptions, centralSystems, centralUnits, ticketReference, type CentralSystem, type CentralUnit,
} from "@/utils/centralSuporte";
import shared from "./central-support.module.css";
import styles from "./support-administration.module.css";
import { MetaWhatsAppSignup, type MetaOnboarding } from "./MetaWhatsAppSignup";

const endpoint = "/api/central-suporte/administracao";
const clinicUnits = { sorocaba: centralUnits.sorocaba, salto: centralUnits.salto };
const defaultStatuses = [{ value: "active", label: "Ativo" }, { value: "inactive", label: "Inativo" }];
const defaultCodeKinds = [{ value: "reset", label: "Recuperar acesso" }, { value: "activation", label: "Primeiro acesso" }];
const actionLabels = {
  "account.create": "Cadastrar conta",
  "account.update": "Salvar alterações",
  "account.code": "Emitir código",
  "account.archive": "Excluir e anonimizar",
  "integration.update": "Salvar configuração",
  "integration.check": "Testar conexão",
  "integration.sync": "Sincronizar agora",
} as const;
const integrationActionLabels = {
  "integration.update": "Configuração", "integration.check": "Diagnóstico", "integration.sync": "Sincronização",
} as const;
const statusLabels: Record<string, string> = {
  active: "Ativo", inactive: "Inativo", ativo: "Ativo", inativo: "Inativo", pending: "Pendente",
  pending_activation: "Aguardando ativação", blocked: "Bloqueado", conectado: "Conectado",
  connected: "Conectado", configured: "Configurado", not_configured: "Configuração pendente",
  disconnected: "Desconectado", unavailable: "Indisponível", error: "Com falha", cancelled: "Cancelado",
};

export type AdministrationSection = "accounts" | "integrations";
type Action = keyof typeof actionLabels;
type FieldValue = string | number | boolean;
type Option = { value: string; label: string };
type Field = {
  key: string;
  label: string;
  type?: "text" | "email" | "number" | "boolean" | "select" | "password" | "url";
  required?: boolean;
  secret?: boolean;
  options?: Option[];
  roles?: string[];
  actions?: string[];
  value?: FieldValue | null;
  configured?: boolean;
  placeholder?: string;
  help?: string;
};
type Account = {
  id: string;
  name: string;
  email: string;
  unit: string | null;
  role: string;
  status: string;
  fields?: Record<string, FieldValue>;
  capabilities?: string[];
};
type Integration = {
  id: string;
  name: string;
  description?: string;
  status: string;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  fields?: Field[];
  capabilities?: string[];
  actions?: string[];
  onboarding?: MetaOnboarding;
};
type ApprovedTicket = { id: string; assunto: string | null; actions?: string[]; accountId?: string };
type Result = { message?: string; code?: string; expiresAt?: string };
type AdministrationData = {
  ok: true;
  configured: boolean;
  message?: string;
  roles?: Option[];
  statuses?: Option[];
  capabilities?: string[];
  accountFields?: Field[];
  accountScope?: "unit" | "tenant";
  accountLoginLabel?: string;
  accountEditableFields?: string[];
  accountCodeKinds?: Option[];
  accounts?: Account[];
  integrations?: Integration[];
  tickets?: ApprovedTicket[];
};
type Mutate = (action: Action, ticketId: string, data: Record<string, unknown>) => Promise<Result>;

function describe(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

async function adminRequest<T>(token: string, query: string, body?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch(endpoint + query, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: body ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : { Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const result = await response.json().catch(() => null);
  if (response.status === 401) throw new Error("Entre novamente para continuar.");
  if (!response.ok || !result?.ok) {
    throw new Error(result?.error || "Não foi possível consultar a administração deste sistema.");
  }
  return result as T;
}

function label(options: Option[], value: string) {
  return options.find((option) => option.value === value)?.label ?? statusLabels[value] ?? value;
}

function unitLabel(unit: string | null) {
  return unit && Object.hasOwn(centralUnits, unit) ? centralUnits[unit as CentralUnit] : null;
}

function formatTimestamp(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "" : date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function normalize(text: string) {
  return text.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();
}

function presentFields(fields: Field[], data: FormData) {
  const values: Record<string, FieldValue> = {};
  for (const field of fields) {
    const entry = data.get(field.key);
    if (typeof entry !== "string" || (field.secret && !entry)) continue;
    if (field.type === "boolean" && entry) values[field.key] = entry === "true";
    else if (field.type === "number" && entry) values[field.key] = Number(entry);
    else if (entry.trim() || field.value != null) values[field.key] = entry.trim();
  }
  return values;
}

function DynamicField({ field }: { field: Field }) {
  const { key, label, type, secret, value, configured, options, placeholder, help, required } = field;
  const defaultValue = secret ? "" : String(value ?? "");
  const mandatory = Boolean(required && !(secret && configured));
  const availableOptions = type === "boolean" ? [{ value: "true", label: "Ativado" }, { value: "false", label: "Desativado" }] :
    type === "select" || options?.length ? options ?? [] : null;
  return <label className={shared.field}>
    <span>{label}</span>
    {availableOptions ? <select name={key} defaultValue={defaultValue} required={mandatory}>
      <option value="">Selecione</option>
      {availableOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
    </select> : <input
      name={key}
      type={secret ? "password" : type && type !== "select" && type !== "boolean" ? type : "text"}
      defaultValue={defaultValue}
      required={mandatory}
      placeholder={secret && configured ? "Já configurado" : placeholder}
      autoComplete={secret ? "new-password" : undefined}
      spellCheck={secret ? false : undefined}
    />}
    {secret && configured ? <small>Preencha somente para substituir.</small> : help && <small>{help}</small>}
  </label>;
}

function TicketPicker({ tickets, preferred, value, onChange }: {
  tickets: ApprovedTicket[]; preferred?: string; value?: string; onChange?: (value: string) => void;
}) {
  const selected = preferred && tickets.some((ticket) => ticket.id === preferred) ? preferred : "";
  return <label className={shared.field}>
    <span>Chamado autorizado</span>
    <select name="ticketId" required value={value} defaultValue={value === undefined ? selected : undefined}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined} disabled={!tickets.length}>
      <option value="">{tickets.length ? "Selecione um chamado em execução" : "Nenhum chamado apto"}</option>
      {tickets.map((ticket) => <option value={ticket.id} key={ticket.id}>
        {ticketReference(ticket.id)} · {ticket.assunto ?? "Chamado"}
      </option>)}
    </select>
    {!tickets.length && <small>Abra o chamado aprovado e selecione Iniciar execução para habilitar a operação.</small>}
  </label>;
}

function Receipt({ result, onClose }: { result: Result; onClose: () => void }) {
  const [copy, setCopy] = useState("");
  return <div className={styles.receipt} role="status">
    <div className={styles.panelHeader}>
      <strong>{result.message || "Operação registrada."}</strong>
      <button type="button" className={shared.outline} onClick={onClose}>Fechar</button>
    </div>
    {result.code && <>
      <label className={shared.field}><span>Código de acesso</span><input value={result.code} readOnly autoComplete="off" onFocus={(event) => event.target.select()} /></label>
      <p>{result.expiresAt ? `Válido até ${new Date(result.expiresAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}. ` : ""}Entregue o código apenas à pessoa identificada. Ele aparece só nesta confirmação.</p>
      <div className={styles.actions}>
        <button type="button" className={shared.outline} onClick={async () => {
          try {
            await navigator.clipboard.writeText(result.code ?? "");
            setCopy("Copiado.");
          } catch {
            setCopy("Selecione o código para copiar manualmente.");
          }
        }}>Copiar código</button>
        {copy && <small aria-live="polite">{copy}</small>}
      </div>
    </>}
  </div>;
}

function actionTickets(tickets: ApprovedTicket[], actions: Action[], accountId?: string) {
  return tickets.filter((ticket) => (!ticket.accountId || ticket.accountId === accountId) &&
    (!ticket.actions?.length || actions.some((action) => ticket.actions?.includes(action))));
}

function AccountEditor({ account, registration, data, busy, mutate, preferredTicket, onClose, onArchived }: {
  account?: Account;
  registration: boolean;
  data: AdministrationData;
  busy: boolean;
  mutate: Mutate;
  preferredTicket?: string;
  onClose: () => void;
  onArchived: (message: string) => void;
}) {
  const capabilities = account?.capabilities ?? data.capabilities ?? [];
  const roles = data.roles ?? [];
  const statuses = data.statuses?.length ? data.statuses : defaultStatuses;
  const codeKinds = data.accountCodeKinds?.length ? data.accountCodeKinds : defaultCodeKinds;
  const canEdit = capabilities.includes(registration ? "account.create" : "account.update");
  const canIssue = !registration && capabilities.includes("account.code");
  const canArchive = !registration && capabilities.includes("account.archive");
  const [role, setRole] = useState(account?.role ?? "");
  const [operation, setOperation] = useState<Action>(registration ? "account.create" : canEdit ? "account.update" : canIssue ? "account.code" : "account.archive");
  const [receipt, setReceipt] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const editing = operation === "account.create" || operation === "account.update";
  const fields = (data.accountFields ?? []).filter((field) => (!field.roles?.length || field.roles.includes(role)) &&
    (!field.actions?.length || field.actions.includes(operation)));
  const eligible = actionTickets(data.tickets ?? [], [operation], account?.id);
  const editable = (field: string) => registration || !data.accountEditableFields || data.accountEditableFields.includes(field);

  function selectOperation(next: Action) {
    setOperation(next);
    setError("");
    setReceipt(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const ticketId = String(values.get("ticketId") || "");
    if (!ticketId || busy) return;
    setError("");
    setReceipt(null);

    const codeKind = String(values.get("kind") || codeKinds[0]?.value);
    const input = editing ? {
      id: account?.id,
      name: String(values.get("name") || "").trim(),
      email: String(values.get("email") || "").trim(),
      role: String(values.get("role") || account?.role || ""),
      status: String(values.get("status") || account?.status || ""),
      fields: presentFields(fields.map((field) => ({ ...field, value: account?.fields?.[field.key] })), values),
    } : operation === "account.code" ? { id: account?.id, codeKind, kind: codeKind, identityConfirmed: values.get("confirmed") === "on" } :
      { id: account?.id, confirmed: values.get("confirmed") === "on" };

    try {
      const result = await mutate(operation, ticketId, input);
      if (operation === "account.archive") {
        onArchived(result.message || "Conta excluída e anonimizada.");
        return;
      }
      if (!editing) form.reset();
      setReceipt(result);
    } catch (error) {
      setError(describe(error));
    }
  }

  return <section className={styles.panel}>
    <header className={styles.panelHeader}>
      <div><h3>{registration ? "Nova conta" : account?.name || account?.email}</h3>{!registration && <p>{account?.email}</p>}</div>
      <button type="button" className={shared.outline} onClick={onClose} disabled={busy}>Fechar</button>
    </header>
    {!registration && [canEdit, canIssue, canArchive].filter(Boolean).length > 1 && <div className={styles.segment} aria-label="Operação da conta">
      {canEdit && <button type="button" className={shared.outline} aria-pressed={editing} disabled={busy}
        onClick={() => selectOperation("account.update")}>Editar conta</button>}
      {canIssue && <button type="button" className={shared.outline} aria-pressed={operation === "account.code"} disabled={busy}
        onClick={() => selectOperation("account.code")}>Emitir código</button>}
      {canArchive && <button type="button" className={shared.outline} aria-pressed={operation === "account.archive"} disabled={busy}
        onClick={() => selectOperation("account.archive")}>Excluir conta</button>}
    </div>}
    {receipt && <Receipt result={receipt} onClose={() => setReceipt(null)} />}
    {!receipt?.code && (canEdit || canIssue || canArchive) && <form key={operation} className={styles.form} onSubmit={submit}>
      <fieldset disabled={busy} className={styles.fields}>
        {editing ? <div className={styles.formGrid}>
          <label className={shared.field}><span>Nome</span><input name="name" defaultValue={account?.name} required minLength={2} maxLength={120} readOnly={!editable("name")} /></label>
          <label className={shared.field}><span>{data.accountLoginLabel || "E-mail ou usuário"}</span><input
            name="email" defaultValue={account?.email} required minLength={3} maxLength={254} autoCapitalize="none" spellCheck={false} autoComplete="off" readOnly={!editable("email")}
          /></label>
          <label className={shared.field}><span>Perfil</span><select name="role" required value={role} disabled={!editable("role")} onChange={(event) => setRole(event.target.value)}>
            <option value="">Selecione</option>
            {role && !roles.some((item) => item.value === role) && <option value={role}>{role}</option>}
            {roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select></label>
          <label className={shared.field}><span>Situação</span><select name="status" required disabled={!editable("status")} defaultValue={account?.status || statuses[0]?.value}>
            {account?.status && !statuses.some((item) => item.value === account.status) && <option value={account.status}>{label(statuses, account.status)}</option>}
            {statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select></label>
          {fields.map((field) => <DynamicField field={{ ...field, value: account?.fields?.[field.key] ?? field.value }} key={field.key} />)}
        </div> : operation === "account.code" ? <>
          <label className={shared.field}><span>Tipo de código</span><select name="kind" defaultValue={codeKinds[0]?.value}>
            {codeKinds.map((kind) => <option value={kind.value} key={kind.value}>{kind.label}</option>)}
          </select></label>
          <label className={styles.checkbox}><input type="checkbox" name="confirmed" required /><span>Confirmei a identidade por um canal conhecido.</span></label>
        </> : <label className={styles.checkbox}><input type="checkbox" name="confirmed" required />
          <span>Confirmo a exclusão e anonimização desta conta cancelada. Esta ação é permanente.</span></label>}
        <TicketPicker key={operation} tickets={eligible} preferred={preferredTicket} />
      </fieldset>
      {error && <p className={shared.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button className={operation === "account.archive" ? styles.danger : shared.primary} disabled={busy || !eligible.length}>{busy ? "Processando…" : actionLabels[operation]}</button>
      </div>
    </form>}
  </section>;
}

function AccountsPanel({ data, busy, mutate, preferredTicket, initialSearch, onChoose }: {
  onChoose?: (account: Account) => void;
  data: AdministrationData; busy: boolean; mutate: Mutate; preferredTicket?: string; initialSearch?: string;
}) {
  const [search, setSearch] = useState(initialSearch ?? "");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [selection, setSelection] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const statuses = data.statuses?.length ? data.statuses : defaultStatuses;
  const roles = data.roles ?? [];
  const accounts = data.accounts ?? [];
  const selected = accounts.find((account) => account.id === selection);
  const term = normalize(search);
  const results = accounts.filter((account) => (!term || normalize(`${account.name} ${account.email}`).includes(term)) &&
    (!role || account.role === role) && (!status || account.status === status));

  return <div className={styles.accountLayout} data-selected={Boolean(selected || selection === "new")}>
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div><h3>Contas</h3><p>{data.accountScope === "tenant" ? "Os acessos deste sistema são compartilhados entre as unidades." : `${accounts.length} ${accounts.length === 1 ? "conta nesta unidade" : "contas nesta unidade"}`}</p></div>
        {!onChoose && (data.capabilities ?? []).includes("account.create") && <button
          type="button" className={shared.primary} disabled={busy} onClick={() => setSelection("new")}
        >Nova conta</button>}
      </header>
      {notice && <p className={styles.receipt} role="status">{notice}</p>}
      <div className={styles.filters}>
        <label className={shared.field}><span>Buscar conta</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, e-mail ou usuário" /></label>
        <label className={shared.field}><span>Perfil</span><select value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="">Todos</option>{roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select></label>
        <label className={shared.field}><span>Situação</span><select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">Todas</option>{statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select></label>
      </div>
      {results.length ? <div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr><th scope="col">Conta</th><th scope="col">Perfil</th><th scope="col">Situação</th><th scope="col">Ação</th></tr></thead>
        <tbody>{results.map((account) => <tr key={account.id} data-selected={selection === account.id}>
          <td><strong>{account.name || account.email}</strong><small>{[account.email, unitLabel(account.unit)].filter(Boolean).join(" · ")}</small></td>
          <td>{label(roles, account.role)}</td>
          <td><span className={styles.status} data-status={account.status}>{label(statuses, account.status)}</span></td>
          <td><button type="button" className={shared.outline} disabled={busy} onClick={() => onChoose ? onChoose(account) : setSelection(account.id)} aria-label={`${onChoose ? "Selecionar" : "Gerenciar"} ${account.name || account.email}`}>{onChoose ? "Vincular ao Hub" : "Gerenciar"}</button></td>
        </tr>)}</tbody>
      </table></div> : <p className={styles.empty} role="status">Nenhuma conta encontrada com esses filtros.</p>}
    </section>
    {(selected || selection === "new") && <AccountEditor
      key={selection}
      account={selected}
      registration={selection === "new"}
      data={data}
      busy={busy}
      mutate={mutate}
      preferredTicket={preferredTicket}
      onClose={() => setSelection(null)}
      onArchived={(message) => { setSelection(null); setNotice(message); }}
    />}
  </div>;
}

function IntegrationCard({ integration, data, busy, mutate, preferredTicket }: {
  integration: Integration; data: AdministrationData; busy: boolean; mutate: Mutate; preferredTicket?: string;
}) {
  const available = integration.actions ?? integration.capabilities ?? data.capabilities ?? [];
  const operations = (Object.keys(integrationActionLabels) as (keyof typeof integrationActionLabels)[])
    .filter((operation) => available.includes(operation));
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Result | null>(null);
  const [chosen, setChosen] = useState(operations[0]);
  const [selectedTicket, setSelectedTicket] = useState(preferredTicket ?? "");
  const action = operations.includes(chosen) ? chosen : operations[0];
  const eligible = actionTickets(data.tickets ?? [], [action]);
  const selectedEligible = eligible.some((ticket) => ticket.id === selectedTicket) ? selectedTicket : "";
  const fields = integration.fields ?? [];
  const editableFields = fields.filter((field) => !field.actions?.length || (action && field.actions.includes(action)));
  const lastAttempt = formatTimestamp(integration.lastAttemptAt);
  const lastSuccess = formatTimestamp(integration.lastSuccessAt);
  const onboarding = action === "integration.update" ? integration.onboarding : undefined;

  function choose(operation: keyof typeof integrationActionLabels) {
    setChosen(operation);
    setError("");
    setSelectedTicket(preferredTicket ?? "");
    setReceipt(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const ticketId = String(values.get("ticketId") || "");
    if (!ticketId || busy) return;
    setError("");
    setReceipt(null);
    try {
      const result = await mutate(action, ticketId, { id: integration.id, values: action === "integration.update" ? presentFields(editableFields, values) : {} });
      for (const field of fields) {
        if (!field.secret) continue;
        const input = form.elements.namedItem(field.key);
        if (input instanceof HTMLInputElement) input.value = "";
      }
      setReceipt(result);
    } catch (error) {
      setError(describe(error));
    }
  }

  return <section className={styles.panel}>
    <header className={styles.panelHeader}>
      <div><h3>{integration.name}</h3>{integration.description && <p>{integration.description}</p>}</div>
      <span className={styles.status} data-status={integration.status}>{label([], integration.status)}</span>
    </header>
    {(lastAttempt || lastSuccess) && <dl className={styles.integrationFacts}>
      {lastAttempt && <div><dt>Última tentativa</dt><dd>{lastAttempt}</dd></div>}
      {lastSuccess && <div><dt>Último resultado confirmado</dt><dd>{lastSuccess}</dd></div>}
    </dl>}
    {operations.length > 1 && <div className={styles.segment} aria-label={`Operação em ${integration.name}`}>
      {operations.map((operation) => <button key={operation} type="button" className={shared.outline}
        aria-pressed={action === operation} disabled={busy} onClick={() => choose(operation)}>
        {integrationActionLabels[operation]}
      </button>)}
    </div>}
    {receipt && <Receipt result={receipt} onClose={() => setReceipt(null)} />}
    {onboarding && <div className={styles.form}>
      {editableFields.length > 0 && <h4>Vincular número</h4>}
      <TicketPicker tickets={eligible} value={selectedEligible} onChange={setSelectedTicket} />
      <MetaWhatsAppSignup config={onboarding} disabled={busy || !selectedEligible}
        onComplete={async (values) => {
          setReceipt(null);
          const result = await mutate("integration.update", selectedEligible, { id: integration.id, values });
          setReceipt(result);
        }} />
    </div>}
    {action && (!onboarding || editableFields.length > 0) && <form key={action} className={styles.form} onSubmit={submit}>
      <fieldset disabled={busy} className={styles.fields}>
        {onboarding && <h4>Configurar conexão</h4>}
        {action === "integration.update" && editableFields.map((field) => <DynamicField field={field} key={field.key} />)}
        <TicketPicker tickets={eligible} preferred={preferredTicket} />
      </fieldset>
      {error && <p className={shared.error} role="alert">{error}</p>}
      <button className={shared.primary} disabled={busy || !eligible.length}>{busy ? "Processando…" : actionLabels[action]}</button>
    </form>}
    {action !== "integration.update" && fields.length > 0 && <dl className={styles.integrationFacts}>
      {fields.map((field) => <div key={field.key}><dt>{field.label}</dt><dd>{field.secret || field.value == null ? (field.configured ? "Configurado" : "Sem configuração") : String(field.value)}</dd></div>)}
    </dl>}
  </section>;
}

function ScopeAdministration({ section, system, unit, token, onBusy, preferredTicket, initialSearch, hubOrigin }: {
  hubOrigin?: string;
  section: AdministrationSection; system: CentralSystem; unit: CentralUnit; token: string;
  onBusy: (busy: boolean) => void; preferredTicket?: string; initialSearch?: string;
}) {
  const [data, setData] = useState<AdministrationData | null>(null);
  const [fetchError, setFetchError] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const mutating = useRef(false);
  const query = "?" + new URLSearchParams({ section, system, unit });

  const refresh = useCallback(async (signal: AbortSignal) => {
    try {
      const result = await adminRequest<AdministrationData>(token, query, undefined, signal);
      if (signal.aborted) return;
      setData(result);
      setFetchError("");
    } catch (error) {
      if (!signal.aborted) setFetchError(describe(error));
    }
  }, [query, token]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh, reload]);

  async function mutate(action: Action, ticketId: string, data: Record<string, unknown>) {
    if (mutating.current) throw new Error("Já existe uma operação em andamento.");
    mutating.current = true;
    setBusy(true);
    onBusy(true);
    try {
      const result = await adminRequest<{ ok: true; data?: Result }>(token, "", { system, unit, ticketId, action, data });
      setReload((current) => current + 1);
      return result.data ?? {};
    } finally {
      mutating.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  if (fetchError && !data) return <div className={`${styles.panel} ${styles.feedback}`} role="alert">
    <h3>Administração indisponível</h3><p>{fetchError}</p>
    <button type="button" className={shared.outline} onClick={() => setReload((current) => current + 1)}>Tentar novamente</button>
  </div>;
  if (!data) return <div className={`${styles.panel} ${styles.feedback}`} role="status">Carregando administração…</div>;
  if (!data.configured) return <div className={`${styles.panel} ${styles.feedback}`}>
    <h3>Conexão com {centralSystems[system]} pendente</h3>
    <p>{data.message || "O conector de administração ainda precisa ser configurado para este sistema."}</p>
  </div>;

  return <>
    {fetchError && <p role="alert" className={`${shared.error} ${styles.refreshError}`}>{fetchError}</p>}
    {section === "accounts" ? <AccountsPanel data={data} busy={busy} mutate={mutate}
      onChoose={hubOrigin ? (account) => {
        window.parent.postMessage({ type: "ceoclubhub:profile", app: system === "lyrva" ? "lyvra" : system === "cc-one" ? "central" : system,
          subject: account.id, name: account.name || account.email, role: account.role, unit: account.unit || unit }, hubOrigin);
      } : undefined}
      preferredTicket={preferredTicket} initialSearch={initialSearch} /> :
      data.integrations?.length ? <div className={styles.integrations}>{data.integrations.map((item) => <IntegrationCard
        key={item.id} integration={item} data={data} busy={busy} mutate={mutate} preferredTicket={preferredTicket}
      />)}</div> : <div className={`${styles.panel} ${styles.feedback}`}><h3>Sem integrações para administrar</h3><p>{data.message || "Este sistema não disponibiliza integrações para esta unidade."}</p></div>}
  </>;
}

export function SupportAdministration({ section, token, initialSystem, initialUnit, initialTicket, initialSearch, hubOrigin }: {
  hubOrigin?: string;
  section: AdministrationSection; token: string; initialSystem?: CentralSystem; initialUnit?: CentralUnit; initialTicket?: string;
  initialSearch?: string;
}) {
  const [system, setSystem] = useState<CentralSystem>(initialSystem ?? "mentoria");
  const [unit, setUnit] = useState<CentralUnit>(() => {
    if (!initialSystem || initialSystem === "mentoria" || initialSystem === "cc-one") return "mentoria";
    return initialUnit === "salto" ? "salto" : "sorocaba";
  });
  const [busy, setBusy] = useState(false);
  const fixedUnit = system === "mentoria" || system === "cc-one";
  return <section className={styles.root}>
    <header className={`${styles.panel} ${styles.toolbar}`}>
      <div className={styles.intro}>
        <h2>{section === "accounts" ? hubOrigin ? "Vincular perfil existente" : "Gerenciar acessos" : "Integrações"}</h2>
        <p>{section === "accounts" ? hubOrigin ? "Selecione a conta usada por esta pessoa no aplicativo." : "Gerencie contas, permissões e códigos de acesso por sistema." : "Confira o estado das conexões e execute alterações aprovadas."}</p>
      </div>
      <div className={styles.scope}>
        <label className={shared.field}><span>Sistema</span><select disabled={busy} value={system} onChange={(event) => {
          const next = event.target.value as CentralSystem;
          setSystem(next);
          setUnit(next === "mentoria" || next === "cc-one" ? "mentoria" : unit === "mentoria" ? "sorocaba" : unit);
        }}>
        {alphabeticalSupportOptions(centralSystems).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
        <label className={shared.field}><span>Unidade</span><select disabled={busy || fixedUnit} value={unit} onChange={(event) => setUnit(event.target.value as CentralUnit)}>
        {alphabeticalSupportOptions(fixedUnit ? { mentoria: centralUnits.mentoria } : clinicUnits).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
      </div>
    </header>
    <ScopeAdministration hubOrigin={hubOrigin} key={`${section}:${system}:${unit}`} section={section} system={system} unit={unit} token={token}
      onBusy={setBusy} preferredTicket={initialTicket} initialSearch={initialSearch} />
    <p className={styles.footer}>Após executar a mudança, registre o comprovante no chamado da Central. {initialTicket ?
      <Link href={`/central-suporte?ticket=${encodeURIComponent(initialTicket)}`}>Voltar ao chamado</Link> :
      <Link href="/central-suporte?aba=acessos">Abrir chamados de acesso</Link>}
    </p>
  </section>;
}

export default SupportAdministration;
