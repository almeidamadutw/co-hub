import "server-only";
import { centralHubSupportUrl } from "@/utils/centralHubUrl";
import { isTicketId, parseCategory, parseSystem, parseUnit } from "@/utils/centralSuporte";

const operations = new Map([
  ["/suporte/biblioteca", "biblioteca"],
  ["/suporte/financeiro", "financeiro"],
  ["/suporte/logs", "historico"],
]);
const accounts = new Set([
  "/suporte/usuarios", "/suporte/mentor", "/suporte/mentores", "/suporte/mentorados",
  "/suporte/reset-senha", "/central-suporte/emitir-codigo",
]);

function single(search: URLSearchParams, key: string) {
  const values = search.getAll(key);
  return values.length === 1 ? values[0] : undefined;
}

export function centralHubHandoff({ pathname, searchParams }: URL) {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/suporte/conta") return "/mentor/conta";

  const target = new URL(centralHubSupportUrl);
  const ticket = single(searchParams, "ticket");
  const selectedSystem = single(searchParams, "sistema");
  const system = parseSystem(selectedSystem === "lyvra" ? "lyrva" : selectedSystem);
  const unit = parseUnit(single(searchParams, "unidade"));
  const category = parseCategory(single(searchParams, "categoria"));
  const tab = single(searchParams, "aba");
  const operation = operations.get(path);
  if (isTicketId(ticket)) target.searchParams.set("ticket", ticket);

  if (operation) {
    target.searchParams.set("aba", "operacoes");
    target.searchParams.set("sistema", "mentoria");
    target.searchParams.set("visao", operation);
    return target.href;
  }
  if (accounts.has(path)) {
    target.searchParams.set("aba", "gerenciar-acessos");
    target.searchParams.set("sistema", "mentoria");
    return target.href;
  }

  const opensNew = !isTicketId(ticket) && (single(searchParams, "novo") === "1" ||
    Boolean(system && (!tab || tab === "chamados") && path === "/central-suporte"));
  if (opensNew) {
    target.searchParams.set("novo", "1");
  } else {
    const destination = tab === "acessos" ? "pedidos-de-acesso" :
      tab === "integracoes" || tab === "gerenciar-acessos" || tab === "aprovacoes" ||
      tab === "pedidos-de-acesso" || tab === "operacoes" ? tab : "chamados";
    target.searchParams.set("aba", destination);
  }
  if (tab === "integracoes" && (system === "cc-one" || selectedSystem === "central")) {
    target.searchParams.set("sistema", "central");
  } else if (tab === "integracoes" && system === "lyrva") {
    target.searchParams.set("sistema", "lyvra");
  } else if (system) {
    target.searchParams.set("sistema", system);
  }
  const view = single(searchParams, "visao");
  if (tab === "operacoes" && system === "mentoria" && view && [...operations.values()].includes(view)) {
    target.searchParams.set("visao", view);
  }
  if (unit) target.searchParams.set("unidade", unit);
  if (category) target.searchParams.set("categoria", category);
  return target.href;
}

export function redirectLegacySupport(request: Request) {
  return new Response(null, {
    status: 307,
    headers: {
      Location: centralHubHandoff(new URL(request.url)),
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
