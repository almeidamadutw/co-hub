import { cookies } from "next/headers";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import CentralSupport from "./CentralSupport";
import { centralSupportTitle, isTicketId, parseCategory, parseSystem, parseUnit } from "@/utils/centralSuporte";
import { centralHubHandoff } from "@/utils/centralHubHandoff";

export const metadata: Metadata = {
  title: centralSupportTitle,
  robots: { index: false, follow: false },
};

export default async function CentralSupportPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const handoff = centralHubHandoff(params);
  if (handoff.redirect) redirect(handoff.redirect);
  const ticket = isTicketId(params.ticket) ? params.ticket : undefined;
  const tab = params.aba === "aprovacoes" || params.aba === "acessos" || params.aba === "gerenciar-acessos" || params.aba === "integracoes"
    ? params.aba : "chamados";
  const viewKey = [tab, ticket, params.sistema, params.unidade, params.categoria, params.usuario, params.novo].join(":");
  const hasTicketCookie = (await cookies()).has("__Host-central-hub");
  return <CentralSupport key={viewKey} hasTicketCookie={hasTicketCookie}
    staffRedirect={handoff.staffRedirect}
    hubSupportUrl={handoff.hubSupportUrl}
    initialSystem={parseSystem(params.sistema)}
    initialUnit={parseUnit(params.unidade)}
    initialCategory={parseCategory(params.categoria)}
    initialTicket={ticket}
    initialOpen={params.novo === "1" || (tab === "chamados" && Boolean(params.sistema && !ticket))}
    initialTab={tab}
    initialSearch={typeof params.usuario === "string" ? params.usuario.slice(0, 100) :
      typeof params.busca === "string" ? params.busca.slice(0, 100) : undefined}
  />;
}
