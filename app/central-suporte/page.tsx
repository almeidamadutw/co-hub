import type { Metadata } from "next";
import CentralSupport from "./CentralSupport";
import { isTicketId, parseCategory, parseSystem, parseUnit } from "@/utils/centralSuporte";

export const metadata: Metadata = {
  title: "Central de Suporte | CEO Club One",
  robots: { index: false, follow: false },
};

export default async function CentralSupportPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const ticket = isTicketId(params.ticket) ? params.ticket : undefined;
  return <CentralSupport
    initialSystem={parseSystem(params.sistema)}
    initialUnit={parseUnit(params.unidade)}
    initialCategory={parseCategory(params.categoria)}
    initialTicket={ticket}
    initialOpen={params.novo === "1" || Boolean(params.sistema && !ticket)}
    initialTab={params.aba === "acessos" ? "acessos" : "chamados"}
    initialSearch={typeof params.usuario === "string" ? params.usuario.slice(0, 100) : undefined}
  />;
}
