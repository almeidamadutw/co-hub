"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { supabase } from "@/utils/supabase";
import {
  alphabeticalSupportOptions, centralCategories, centralStages, centralSupportTitle, centralSystems, centralUnits, isAccessCategory, isMentoriaCodeCategory, isTicketId,
  notificationLabels, ticketReference,
  type CentralAction, type CentralCategory, type CentralEvent, type CentralMessage,
  type CentralNotification, type CentralRole, type CentralSystem, type CentralTicket, type CentralTicketSummary, type CentralUnit,
} from "@/utils/centralSuporte";
import TicketDetail from "./TicketDetail";
import SupportAdministration from "./SupportAdministration";
import styles from "./central-support.module.css";

const api = "/api/central-suporte";
const timeFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "short" });
const pages = {
  chamados: "Chamados", acessos: "Pedidos de acesso", aprovacoes: "Aprovações",
  "gerenciar-acessos": "Gerenciar acessos", integracoes: "Integrações",
} as const;
const priorities = { baixa: "Baixa", media: "Média", alta: "Alta", urgente: "Urgente" };
type Tab = keyof typeof pages;
type Session = { kind: "native"; token: string; id: string; key: string } | { kind: "hub"; id: string; key: string };
type Details = { canDecideForwarded: boolean; ticket: CentralTicket; events: CentralEvent[]; messages: CentralMessage[] };
type Initial = {
  initialSystem?: CentralSystem;
  initialUnit?: CentralUnit;
  initialCategory?: CentralCategory;
  initialTicket?: string;
  initialOpen: boolean;
  hasTicketCookie: boolean;
  initialTab: Tab;
  initialSearch?: string;
  staffRedirect?: string;
  hubSupportUrl?: string;
};
type View = { role: CentralRole; approverConfigured: boolean; tickets: CentralTicketSummary[]; nextPage: number | null };
type Filters = { busca: string; sistema: string; unidade: string; categoria: string; etapa: string; prioridade: string; identidade: string };
const defaultFilters: Filters = { busca: "", sistema: "", unidade: "", categoria: "", etapa: "", prioridade: "", identidade: "" };
const icons = {
  tickets: <><path d="M4 7.5A2.5 2.5 0 0 0 4 12.5V17a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 17v-4.5a2.5 2.5 0 0 1 0-5V7a1.5 1.5 0 0 0-1.5-1.5h-13A1.5 1.5 0 0 0 4 7Z"/><path d="M14 8.5v1m0 2v1m0 2v1"/></>,
  shield: <><path d="M12 22s7-3.5 7-9V5l-7-3-7 3v8c0 5.5 7 9 7 9Z"/><path d="m9 12 2 2 4-4"/></>,
  key: <><circle cx="8" cy="9" r="4.5"/><path d="m11.2 12.2 8 8 2-2-2.2-2.2 1.7-1.7-2.3-2.3-1.7 1.7-3.3-3.3"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  search: <><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}

class TicketApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function transport(session?: Session | null | "probe") {
  const headers = new Headers();
  if (session && session !== "probe") {
    if (session.kind === "native") headers.set("Authorization", "Bearer " + session.token);
    else headers.set("X-Central-Subject", session.id);
  }
  const credentials: RequestCredentials = session === "probe" || session?.kind === "hub" ? "same-origin" : "omit";
  return { headers, credentials };
}

async function request<T>(suffix = "", session?: Session | null | "probe", data?: Record<string, unknown> | FormData): Promise<T> {
  const { headers, credentials } = transport(session);
  if (data && !(data instanceof FormData)) headers.set("Content-Type", "application/json");
  const result = await fetch(api + suffix, {
    headers, credentials, cache: "no-store", method: data ? "POST" : "GET",
    body: data instanceof FormData ? data : data ? JSON.stringify(data) : undefined,
  });
  const payload = await result.json().catch(() => null);
  if (!result.ok || !payload?.ok) {
    if (result.status === 401 && session && session !== "probe" && session.kind === "hub") {
      window.dispatchEvent(new CustomEvent("central-ticket-session-invalid", { detail: session.key }));
    }
    throw new TicketApiError(result.status, result.status === 401 ? "Sua sessão expirou. Entre novamente." :
      payload?.error ?? "Não foi possível concluir a solicitação.");
  }
  return payload as T;
}

function describe(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a solicitação.";
}

function SelectField({ label, name, value, onChange, options, placeholder, required, id, alphabetical = false }: {
  label: string; name: string; value?: string; onChange?: (value: string) => void; options: Record<string, string>; placeholder: string; required?: boolean; id?: string; alphabetical?: boolean;
}) {
  const entries = alphabetical ? alphabeticalSupportOptions(options) : Object.entries(options);
  return <label className={styles.field} htmlFor={id}>
    <span>{label}</span>
    <select id={id} name={name} value={onChange ? value : undefined} defaultValue={onChange ? undefined : value ?? ""}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined} required={required}>
      <option value="">{placeholder}</option>
      {entries.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  </label>;
}

function FormCard({ initial, guest, onSend, onClose }: {
  initial: Initial; guest: boolean; onSend: (body: Record<string, unknown>) => Promise<string>; onClose?: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");
  const [category, setCategory] = useState<CentralCategory | "">(initial.initialCategory ?? "");
  const [origin, setOrigin] = useState<CentralSystem | "">(initial.initialSystem ?? "");
  const [unit, setUnit] = useState<CentralUnit | "">(initial.initialUnit ?? (initial.initialSystem === "mentoria" ? "mentoria" : ""));
  const attempt = useRef<{ body: string; key: string } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setError("");
    const body = Object.fromEntries(new FormData(event.currentTarget));
    const encoded = JSON.stringify(body);
    if (attempt.current?.body !== encoded) attempt.current = { body: encoded, key: crypto.randomUUID() };
    setSending(true);
    try {
      const id = await onSend({ ...body, action: "create", idempotency: attempt.current.key });
      setCreated(id);
    } catch (error) {
      setError(describe(error));
    } finally {
      setSending(false);
    }
  }

  if (created) return <section className={styles.confirmation} role="status">
    <span className={styles.emptyIcon}><Icon name="shield" /></span>
    <h2>Chamado enviado</h2>
    <p>Protocolo <strong>{ticketReference(created)}</strong>. Guarde esse número para falar com o suporte.</p>
    <button className={styles.outline} type="button" onClick={() => { setCreated(""); attempt.current = null; }}>Abrir outro chamado</button>
  </section>;

  return <section className={styles.newCard}>
    <div className={styles.cardHeading}>
      <div><h2>Abrir chamado</h2><p>O suporte vai acompanhar seu pedido por aqui.</p></div>
      {onClose && <button type="button" className={styles.iconButton} aria-label="Fechar formulário" onClick={onClose}><Icon name="close" /></button>}
    </div>
    <form onSubmit={submit} className={styles.form}>
      {guest && <div className={styles.formGrid}>
        <label className={styles.field}><span>Seu nome</span><input name="nome" autoComplete="name" required minLength={2} maxLength={120} /></label>
        <label className={styles.field}><span>E-mail para retorno</span><input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      </div>}
      <div className={styles.formGrid}>
        <SelectField label="Sistema" name="sistema" value={origin} onChange={(value) => {
          setOrigin(value as CentralSystem);
          if (value === "mentoria") setUnit("mentoria");
          else if (unit === "mentoria") setUnit("");
        }} options={centralSystems} placeholder="Selecione" required alphabetical />
        <SelectField label="Unidade" name="unidade" value={unit} onChange={(value) => setUnit(value as CentralUnit)}
          options={origin === "cc-one" && isAccessCategory(category)
            ? { salto: centralUnits.salto, sorocaba: centralUnits.sorocaba, mentoria: "Hub · todas as unidades" }
            : centralUnits} placeholder="Selecione" required alphabetical />
      </div>
      <SelectField label="Tipo de pedido" name="categoria" value={category} onChange={(value) => setCategory(value as CentralCategory)}
        options={centralCategories} placeholder="Selecione" required alphabetical />
      {origin === "cc-one" && isAccessCategory(category) && <label className={styles.field}>
        <span>Usuário do Hub para este pedido</span>
        <input name="hub_login_alvo" autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="nome@ceoclubhub" maxLength={58} required />
      </label>}
      {guest && isMentoriaCodeCategory(origin, category) && <label className={styles.field}><span>Login da Mentoria</span>
        <input name="login_alvo" autoCapitalize="none" autoComplete="username" placeholder="nome@ceoclubmentoria" maxLength={84} required />
      </label>}
      <label className={styles.field}><span>Assunto</span><input name="assunto" required minLength={3} maxLength={160}
        placeholder={category && isAccessCategory(category) ? "Ex. Ativar acesso ao Finance" : "Ex. Ajustar relatório de acompanhamento"} /></label>
      <label className={styles.field}><span>Descrição</span><textarea name="mensagem" rows={4} required minLength={5} maxLength={5000}
        placeholder={category && isAccessCategory(category) ? "Informe o login ou a pessoa que precisa de acesso e o que deve ser alterado." : "Explique o que aconteceu ou o que você gostaria de mudar."} /></label>
      <div hidden aria-hidden="true"><input name="confirmacao" tabIndex={-1} autoComplete="off" /></div>
      <p className={styles.hint}>Evite incluir senhas, códigos de acesso ou dados de pacientes.</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.formActions}><button className={styles.primary} disabled={sending}>{sending ? "Enviando…" : "Enviar chamado"}</button></div>
    </form>
  </section>;
}

function Empty({ icon = "tickets", children }: { icon?: keyof typeof icons; children: ReactNode }) {
  return <div className={styles.empty}><span className={styles.emptyIcon}><Icon name={icon} /></span>{children}</div>;
}

export default function CentralSupport(initial: Initial) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [sessionError, setSessionError] = useState("");
  const [requestedTab, setTab] = useState<Tab>(initial.initialTab);
  const [filters, setFilters] = useState<Filters>({ ...defaultFilters, busca: initial.initialSearch ?? "" });
  const [page, setPage] = useState(1);
  const [view, setView] = useState<View | null>(null);
  const tab = (session?.kind === "hub" && (requestedTab === "integracoes" || requestedTab === "gerenciar-acessos")) ||
    (requestedTab === "aprovacoes" && view?.role !== "support" && view?.role !== "approver") ? "chamados" : requestedTab;
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [selected, setSelected] = useState(initial.initialTicket ?? "");
  const [details, setDetails] = useState<Details | null>(null);
  const [detailError, setDetailError] = useState("");
  const [showForm, setShowForm] = useState(initial.initialOpen && !initial.initialTicket);
  const [notice, setNotice] = useState("");
  const [notifications, setNotifications] = useState<CentralNotification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | "unavailable">("unavailable");
  const announced = useRef(new Set<string>());
  const account = useRef<string | null>(null);
  const detailPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    let generation = 0;
    let preferHub = initial.hasTicketCookie;
    let native: Extract<Session, { kind: "native" }> | null | undefined;
    const apply = (next: Session | null | undefined) => {
      if (!active) return;
      const nextKey = next?.key ?? null;
      if (account.current !== nextKey) {
        if (account.current) {
          setSelected("");
          setShowForm(false);
          setFilters(defaultFilters);
          setPage(1);
          setTab("chamados");
        }
        account.current = nextKey;
        setView(null);
        setDetails(null);
        setNotifications([]);
        setListError("");
        setDetailError("");
        setNotice("");
        setShowNotifications(false);
        setLoading(true);
        announced.current.clear();
      }
      setSession(current => current?.key === next?.key && current?.kind === "native" &&
        next?.kind === "native" && current.token === next.token ? current :
        current?.kind === "hub" && next?.kind === "hub" && current.key === next.key ? current : next);
    };
    const observeNative = (auth: { access_token: string; user: { id: string } } | null) => {
      native = auth ? {kind:"native", token:auth.access_token, id:auth.user.id, key:"native:" + auth.user.id} : null;
      if (!preferHub) apply(native);
    };
    // Every mutation is tied to this account. A failed call is never retried under another identity.
    const resolveHub = async () => {
      if (!initial.hasTicketCookie) return;
      const current = ++generation;
      try {
        const value = await request<{ ticketSession?: boolean; userId?: string }>("?mode=role", "probe");
        if (!active || current !== generation) return;
        if (!value.ticketSession || !isTicketId(value.userId)) throw new TicketApiError(401, "Sessão indisponível.");
        preferHub = true;
        setSessionError("");
        apply({kind:"hub", id:value.userId, key:"hub:" + value.userId});
      } catch (error) {
        if (!active || current !== generation) return;
        if (error instanceof TicketApiError && [401, 403].includes(error.status)) {
          preferHub = false;
          setSessionError("");
          apply(native);
        } else {
          preferHub = true;
          apply(undefined);
          setSessionError("Não foi possível verificar a sessão do Hub.");
        }
      }
    };
    const invalid = (event: Event) => {
      if (!(event instanceof CustomEvent) || event.detail !== account.current) return;
      preferHub = true;
      apply(undefined);
      void resolveHub();
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, auth) => observeNative(auth));
    void supabase.auth.getSession().then(({ data }) => {
      if (native === undefined) observeNative(data.session);
    }).catch(() => { if (native === undefined) observeNative(null); });
    void resolveHub();
    window.addEventListener("focus", resolveHub);
    window.addEventListener("central-ticket-session-invalid", invalid);
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener("focus", resolveHub);
      window.removeEventListener("central-ticket-session-invalid", invalid);
    };
  }, [initial.hasTicketCookie]);

  const refreshList = useCallback(async (previous?: () => boolean) => {
    if (!session) return;
    const params = new URLSearchParams({ page: String(page), aba: tab });
    const adminTab = tab === "gerenciar-acessos" || tab === "integracoes";
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
    if (tab === "aprovacoes") params.set("etapa", "aguardando_dra");
    try {
      const data = await request<View>(adminTab ? "?mode=role" : "?" + params, session);
      if (previous?.() || account.current !== session.key) return;
      if (initial.staffRedirect && (data.role === "support" || data.role === "approver")) {
        window.location.replace(initial.staffRedirect);
        return;
      }
      setView(data);
      setListError("");
    } catch (error) {
      if (!previous?.() && account.current === session.key) setListError(describe(error));
    } finally {
      if (!previous?.() && account.current === session.key) setLoading(false);
    }
  }, [session, filters, tab, page, initial.staffRedirect]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const timer = window.setTimeout(() => void refreshList(() => cancelled), filters.busca ? 250 : 0);
    const interval = window.setInterval(() => void refreshList(() => cancelled), 20000);
    return () => { cancelled = true; window.clearTimeout(timer); window.clearInterval(interval); };
  }, [session, refreshList, filters.busca]);

  const refreshDetails = useCallback(async (id: string, previous?: () => boolean) => {
    if (!session) return false;
    try {
      const data = await request<Details>("?ticket=" + encodeURIComponent(id), session);
      if (!previous?.() && account.current === session.key) { setDetails(data); setDetailError(""); }
      return true;
    } catch (error) {
      if (!previous?.() && account.current === session.key) setDetailError(describe(error));
      return false;
    }
  }, [session]);

  const refreshNotifications = useCallback(async () => {
    if (!session) return;
    const data = await request<{ notifications: CentralNotification[] }>("?mode=notifications", session);
    if (account.current === session.key) setNotifications(data.notifications);
  }, [session]);

  useEffect(() => {
    if (!session || !selected) return;
    let cancelled = false;
    void refreshDetails(selected, () => cancelled).then(async (visible) => {
      if (!visible || cancelled) return;
      try {
        await request("", session, { action: "read", ticketId: selected });
        if (!cancelled) await refreshNotifications();
      } catch { /* Reading a ticket does not depend on notification state. */ }
    });
    const interval = window.setInterval(() => void refreshDetails(selected, () => cancelled), 20000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [selected, session, refreshDetails, refreshNotifications]);

  const role = view?.role;

  useEffect(() => {
    if (!session || !role || role === "requester") return;
    const get = () => void refreshNotifications().catch(() => undefined);
    get();
    const interval = window.setInterval(get, 12000);
    window.addEventListener("focus", get);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", get); };
  }, [session, role, refreshNotifications]);

  const unread = notifications.filter((item) => !item.read_at);

  useEffect(() => {
    if (!session) return;
    const unread = notifications.filter((item) => !item.read_at);
    document.title = unread.length ? `(${unread.length}) ${centralSupportTitle}` : centralSupportTitle;
    if (!("Notification" in window)) return () => { document.title = centralSupportTitle; };
    for (const item of unread) {
      if (Notification.permission !== "granted" || announced.current.has(item.id)) continue;
      announced.current.add(item.id);
      const key = "cc-one-support-notification:" + item.id;
      try {
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, "1");
      } catch { /* The per-tab deduplication still works. */ }
      const copy = notificationLabels[item.kind];
      try {
        const notification = new Notification(copy.title, { body: copy.body, tag: item.id });
        notification.onclick = () => { window.focus(); window.location.assign("/central-suporte?ticket=" + item.ticket_id); };
      } catch { /* The counter remains available when a browser blocks desktop banners. */ }
    }
    return () => { document.title = centralSupportTitle; };
  }, [session, notifications, browserPermission]);

  function setFilter(key: keyof Filters, value: string) {
    setPage(1);
    setLoading(true);
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function changeTab(next: Tab) {
    if (next === tab) return;
    setPage(1);
    setLoading(true);
    setFilters(defaultFilters);
    setTab(next);
    setShowForm(false);
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({ aba: next, ...(initial.initialSystem ? { sistema: initial.initialSystem } : {}) }).toString();
    window.history.replaceState(window.history.state, "", url);
  }

  function selectTicket(id: string) {
    if (tab === "gerenciar-acessos" || tab === "integracoes") setTab("chamados");
    setSelected(id);
    setDetailError("");
    setShowForm(false);
    setShowNotifications(false);
    const url = new URL(window.location.href);
    url.search = new URLSearchParams({ ticket: id }).toString();
    window.history.replaceState(window.history.state, "", url);
    if (selected === id && session) void request("", session, { action: "read", ticketId: id }).then(refreshNotifications).catch(() => undefined);
    if (window.matchMedia("(max-width: 900px)").matches) window.setTimeout(() => detailPanel.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 70);
  }

  async function create(body: Record<string, unknown>) {
    const result = await request<{ id: string }>("", session, body);
    if (session && account.current === session.key) {
      setNotice("Chamado " + ticketReference(result.id) + " criado.");
      selectTicket(result.id);
      await refreshList();
    }
    return result.id;
  }

  async function ticketAction(action: CentralAction, text?: string, proof?: File) {
    if (!selected || !session) return;
    let body: Record<string, unknown> | FormData = { action, ticketId: selected, text };
    if (proof) {
      body = new FormData();
      body.set("action", action);
      body.set("ticketId", selected);
      body.set("text", text ?? "");
      body.set("proof", proof);
    }
    await request("", session, body);
    await Promise.all([refreshDetails(selected), refreshList()]);
  }

  async function openProof() {
    if (!selected || !session) return;
    const windowForProof = window.open("about:blank", "_blank");
    if (!windowForProof) throw new Error("Permita abrir uma nova aba para ver o comprovante.");
    windowForProof.opener = null;
    try {
      const result = await fetch(api + "?mode=proof&ticket=" + encodeURIComponent(selected), {
        ...transport(session), cache: "no-store",
      });
      if (!result.ok) throw new Error("Não foi possível abrir o comprovante.");
      const blob = await result.blob();
      if (account.current !== session.key) throw new Error("A conta em uso mudou.");
      const image = URL.createObjectURL(blob);
      windowForProof.location.href = image;
      window.setTimeout(() => URL.revokeObjectURL(image), 60000);
    } catch (error) {
      windowForProof.close();
      throw error;
    }
  }

  const split = typeof window === "undefined" ? "" : window.location.search;
  const loginReturn = "/central-suporte" + (selected && !split ? "?ticket=" + selected : split);
  const login = "/login?retorno=" + encodeURIComponent(loginReturn);
  const isStaff = view?.role === "support" || view?.role === "approver";
  const adminSection = tab === "gerenciar-acessos" ? "accounts" : tab === "integracoes" ? "integrations" : null;
  const handoffActive = Boolean(isStaff && initial.hubSupportUrl);
  const navigation: Tab[] = handoffActive ? (adminSection === "accounts" ? ["gerenciar-acessos"] : []) :
    view?.role === "support" && session?.kind === "native"
    ? ["chamados", "acessos", "aprovacoes", "gerenciar-acessos", "integracoes"]
    : isStaff ? ["chamados", "acessos", "aprovacoes"] : ["chamados", "acessos"];
  const accessCategories = Object.fromEntries(Object.entries(centralCategories).filter(([key]) => isAccessCategory(key)));
  const current = details?.ticket.id === selected ? details : null;

  return <main className={styles.root}>
    <header className={styles.top}>
      <div className={styles.topInner}>
        <Link href="/central-suporte" className={styles.brand}>
          <Image src="/images/logo.jpeg" alt="" width={44} height={44} className={styles.logo} />
          <span>CEO Club <strong>One</strong></span>
        </Link>
        <div className={styles.topActions}>
          {isStaff && <div className={styles.notificationWrap}>
            <button className={styles.bell} aria-label={unread.length ? `${unread.length} notificações não lidas` : "Notificações"}
              aria-expanded={showNotifications} onClick={() => {
                setShowNotifications(!showNotifications);
                setBrowserPermission("Notification" in window ? Notification.permission : "unavailable");
              }}><Icon name="bell" />{unread.length > 0 && <b>{unread.length}</b>}</button>
            {showNotifications && <section className={styles.notificationPopover} aria-label="Notificações">
              <h2>Notificações</h2>
              {browserPermission === "default" && <button className={styles.textButton} onClick={async () => {
                setBrowserPermission(await Notification.requestPermission());
              }}>Ativar alertas do navegador</button>}
              {browserPermission === "denied" && <p className={styles.hint}>Os alertas estão bloqueados nas permissões do navegador.</p>}
              {browserPermission === "granted" && <p className={styles.hint}>Alertas do navegador ativos.</p>}
              {!notifications.length && <p>Sem notificações por enquanto.</p>}
              {notifications.map((item) => <button className={styles.notificationItem} key={item.id} onClick={() => selectTicket(item.ticket_id)}>
                <span>{notificationLabels[item.kind].title}</span><span>{ticketReference(item.ticket_id)}{!item.read_at && <i aria-label="Não lida" />}</span>
              </button>)}
            </section>}
          </div>}
          {session === null && <Link className={styles.login} href={login}>Entrar</Link>}
          {session?.kind === "native" && <Link className={styles.login} href="/login">Minha área</Link>}
        </div>
      </div>
    </header>

    <div className={styles.shell}>
      <section className={styles.hero}>
        <div><h1>Central de Suporte</h1><p>{isStaff ? "Acompanhe chamados, acessos e aprovações em uma única fila." : "Abra pedidos de acesso, mudança ou ajuda com os sistemas."}</p></div>
        {handoffActive ? <a className={styles.primary} href={initial.hubSupportUrl}>Abrir Suporte no Hub</a> :
          session && <button type="button" className={styles.primary} onClick={() => { if (adminSection) changeTab("chamados"); setShowForm(true); setNotice(""); }}><Icon name="plus" /> Novo chamado</button>}
      </section>
      {session === undefined ? <div className={styles.hint} role="status">{sessionError ? <>{sessionError} <button type="button" className={styles.textButton} onClick={() => window.location.reload()}>Tentar novamente</button></> : "Verificando sua sessão…"}</div> : session === null ? (
        <div className={styles.guest}>
          {initial.initialTicket || adminSection ? <Empty icon="shield"><h2>{adminSection ? "Entre com seu acesso de suporte" : "Entre para ver o chamado"}</h2>
            <p>{adminSection ? "A gestão de contas e integrações está disponível para a equipe de suporte." : "A decisão e o histórico ficam disponíveis para a conta autorizada."}</p><Link className={styles.primary} href={login}>{adminSection ? "Entrar na Central" : "Entrar e abrir chamado"}</Link></Empty> :
            <><FormCard initial={initial} guest onSend={create} /><aside className={styles.guestAside}>
              <Icon name="key" /><h2>Já tem conta na Mentoria?</h2>
              <p>Entre para acompanhar seus chamados e conversar com o suporte.</p>
              <Link className={styles.outline} href={login}>Entrar na minha conta</Link>
              {initial.initialSystem === "mentoria" && <Link className={styles.textButton} href="/esqueci-senha">Já recebi meu código</Link>}
            </aside></>}
        </div>
      ) : (
        <>
          <nav className={styles.tabs} aria-label="Seções do suporte">
            {navigation.map((item) =>
              <button type="button" key={item} aria-current={tab === item ? "page" : undefined} onClick={() => changeTab(item)}>
                <Icon name={item === "chamados" ? "tickets" : item === "acessos" || item === "gerenciar-acessos" ? "key" : "shield"} />{pages[item]}
              </button>)}
          </nav>
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          {adminSection ? (view?.role === "support" && session.kind === "native"
            ? <SupportAdministration key={adminSection} section={adminSection} token={session.token} initialSystem={initial.initialSystem} initialUnit={initial.initialUnit}
              initialTicket={initial.initialTicket} initialSearch={initial.initialSearch} nativeAccountsOnly={handoffActive} />
            : <Empty icon="shield">
              <h2>{loading ? "Verificando permissões…" : "Área de suporte"}</h2>
              {listError ? <><p role="alert">{listError}</p><button className={styles.textButton} onClick={() => void refreshList()}>Tentar novamente</button></> :
                <p>O acesso é reservado à equipe de suporte.</p>}
            </Empty>) : <div className={styles.workspace}>
            <section className={styles.queue} aria-labelledby="queue-title">
              <div className={styles.queueHeader}>
                <div><h2 id="queue-title">{tab === "chamados" && !isStaff ? "Meus chamados" : pages[tab]}</h2>
                  {tab === "acessos" && <p>Senha, códigos, ativações e alterações de perfil.</p>}
                  {tab === "aprovacoes" && <p>Chamados encaminhados à Dra. Luciana.</p>}</div>
                {tab === "acessos" && view?.role === "support" && session.kind === "native" && <button className={styles.textButton} type="button" onClick={() => changeTab("gerenciar-acessos")}>Gerenciar contas</button>}
              </div>
              <div className={styles.filters}>
                <label className={styles.search}><Icon name="search" /><input type="search" aria-label="Buscar chamados" value={filters.busca}
                  placeholder="Buscar por assunto, nome ou e-mail" onChange={(event) => setFilter("busca", event.target.value)} /></label>
                <div className={styles.filterGrid}>
                  <SelectField label="Sistema" name="filtroSistema" value={filters.sistema} options={centralSystems} placeholder="Todos" onChange={(value) => setFilter("sistema", value)} alphabetical />
                  <SelectField label="Unidade" name="filtroUnidade" value={filters.unidade} options={centralUnits} placeholder="Todas" onChange={(value) => setFilter("unidade", value)} alphabetical />
                  <SelectField label="Tipo" name="filtroTipo" value={filters.categoria} options={tab === "acessos" ? accessCategories : centralCategories} placeholder="Todos" onChange={(value) => setFilter("categoria", value)} alphabetical />
                  {tab !== "aprovacoes" && <SelectField label="Etapa" name="filtroEtapa" value={filters.etapa} options={centralStages} placeholder="Todas" onChange={(value) => setFilter("etapa", value)} />}
                  {isStaff && <SelectField label={tab === "acessos" ? "Identidade" : "Prioridade"} name="filtroAdicional"
                    value={tab === "acessos" ? filters.identidade : filters.prioridade}
                    options={tab === "acessos" ? { verificada: "Verificada", pendente: "A confirmar" } : priorities}
                    placeholder="Todas" onChange={(value) => setFilter(tab === "acessos" ? "identidade" : "prioridade", value)} />}
                </div>
              </div>
              {listError && <div className={styles.listFeedback}><p className={styles.error} role="alert">{listError}</p><button className={styles.textButton} onClick={() => void refreshList()}>Tentar novamente</button></div>}
              {loading && !listError && <p className={styles.listFeedback} role="status">Carregando chamados…</p>}
              {!loading && !listError && !view?.tickets.length && <Empty><h3>Nenhum chamado encontrado</h3><p>{tab === "aprovacoes" ? "Os pedidos aguardando decisão aparecem aqui." : "Abra um chamado ou ajuste os filtros."}</p></Empty>}
              {!loading && !listError && Boolean(view?.tickets.length) && <ul className={styles.ticketList}>
                {view?.tickets.map((ticket) => <li key={ticket.id}>
                  <button type="button" className={styles.ticket} aria-current={selected === ticket.id ? "true" : undefined} onClick={() => selectTicket(ticket.id)}>
                    <span className={styles.ticketLead}><span>{ticketReference(ticket.id)}</span>
                      <span className={styles.stage} data-stage={ticket.etapa}>{centralStages[ticket.etapa]}</span></span>
                    <strong>{ticket.assunto || "Chamado sem assunto"}</strong>
                    <span className={styles.ticketMeta}><span>{centralSystems[ticket.sistema]}{ticket.unidade && (" · " + centralUnits[ticket.unidade])}</span>
                      {ticket.updated_at && <time dateTime={ticket.updated_at}>{timeFormat.format(new Date(ticket.updated_at))}</time>}</span>
                  </button>
                </li>)}
              </ul>}
              {!loading && (page > 1 || view?.nextPage) && <div className={styles.pagination}>
                <button className={styles.outline} disabled={page === 1} onClick={() => { setLoading(true); setPage(page - 1); }}>Anterior</button>
                <span>Página {page}</span>
                <button className={styles.outline} disabled={!view?.nextPage} onClick={() => { setLoading(true); setPage(page + 1); }}>Próxima</button>
              </div>}
            </section>
            <div className={styles.detail} ref={detailPanel}>
              {showForm ? <FormCard key={session.key} initial={initial} guest={false} onSend={create} onClose={() => setShowForm(false)} /> :
                selected ? (detailError ? <Empty><h2>Chamado indisponível</h2><p role="alert">{detailError}</p></Empty> :
                  current && view ? <TicketDetail key={session.key + selected} ticketOnly={session.kind === "hub"} canDecideForwarded={current.canDecideForwarded} ticket={current.ticket} events={current.events} messages={current.messages} role={view.role}
                    approverConfigured={view.approverConfigured} onAction={ticketAction} onOpenProof={openProof} /> :
                    <Empty><p role="status">Carregando chamado…</p></Empty>) :
                <Empty><h2>Selecione um chamado</h2><p>Veja os detalhes, a etapa atual e o histórico.</p></Empty>}
            </div>
          </div>}
        </>
      )}
    </div>
  </main>;
}
