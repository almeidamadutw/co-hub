import "server-only";
import { isTicketId, parseCategory, parseSystem, parseUnit } from "@/utils/centralSuporte";
import { hubEntryOrigin } from "@/utils/centralTicketSession";

type Search = Record<string, string | string[] | undefined>;
const production = "https://cc-one-hub.vercel.app";

export function centralHubHandoff(params: Search) {
  const origin = process.env.CENTRAL_SUPPORT_HUB_URL?.replace(/\/$/, "");
  if (origin !== production && origin !== hubEntryOrigin) return {};

  const target = new URL("/suporte/", origin);
  const hubSupportUrl = target.href;
  const { aba } = params;
  const ticket = isTicketId(params.ticket) ? params.ticket : undefined;
  const system = parseSystem(params.sistema);
  const unit = parseUnit(params.unidade);
  const category = parseCategory(params.categoria);
  // These legacy operations still use the native account and Auth code.
  const nativeAdministration = aba === "gerenciar-acessos" && (!system || system === "mentoria" || system === "cc-one");
  const opensNew = !ticket && (params.novo === "1" || Boolean(system && (!aba || aba === "chamados")));
  // Only pass structure from the old URL. Search text, email and user identifiers stay local.
  if (ticket) target.searchParams.set("ticket", ticket);
  if (system) target.searchParams.set("sistema", aba === "integracoes" && system === "cc-one" ? "central" : system);
  if (unit) target.searchParams.set("unidade", unit);
  if (category) target.searchParams.set("categoria", category);
  if (opensNew) target.searchParams.set("novo", "1");

  const tab = aba === "acessos" ? "pedidos-de-acesso" :
    aba === "integracoes" || aba === "gerenciar-acessos" || aba === "aprovacoes" ? aba : "chamados";
  if (!opensNew) target.searchParams.set("aba", tab);
  if (opensNew || aba === "integracoes" || aba === "aprovacoes" || (aba === "gerenciar-acessos" && !nativeAdministration)) {
    return { redirect: target.href, hubSupportUrl };
  }
  // A Mentoria requester still uses the native application to see or reply to their own history.
  if (!nativeAdministration) return { staffRedirect: target.href, hubSupportUrl };
  return { hubSupportUrl };
}
