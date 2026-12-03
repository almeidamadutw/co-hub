import { redirect } from "next/navigation";
import type { Metadata } from "next";
import TicketWorkspace from "./TicketWorkspace";

export const metadata: Metadata = {
  title: "Central de Suporte | CEO Club Hub",
  robots: { index: false, follow: false },
};

export default async function CentralSupportPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.CEO_HUB_ORIGIN) {
    const params = await searchParams;
    const publicForm = params.formulario === "publico";
    const target = new URL(publicForm ? "/central-suporte/publico" : "/suporte/", process.env.CEO_HUB_ORIGIN);
    for (const field of ["aba", "ticket", "sistema", "unidade", "categoria", "usuario", "busca", "novo"]) {
      const value = params[field];
      if (typeof value === "string") target.searchParams.set(field, value.slice(0, 120));
    }
    if (target.searchParams.get("aba") === "acessos") target.searchParams.set("aba", "pedidos-de-acesso");
    redirect(publicForm ? target.pathname + target.search : target.href);
  }
  return <TicketWorkspace searchParams={searchParams} />;
}
