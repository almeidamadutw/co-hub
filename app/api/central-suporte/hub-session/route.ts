import { randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { criarClienteAdmin, erroConfig } from "@/utils/apiAuth";
import { isTicketId } from "@/utils/centralSuporte";
import { hashTicketCredential, hubEntryOrigin, isTicketActor, ticketCookie, ticketCredential } from "@/utils/centralTicketSession";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const views = new Set(["chamados", "acessos", "aprovacoes"]);
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function failure(message: string, status: number) {
  return new NextResponse(message, { status, headers });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== hubEntryOrigin) return failure("Origem da solicitação inválida.", 403);
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") {
    return failure("Formato de solicitação inválido.", 415);
  }
  if (Number(req.headers.get("content-length") ?? 0) > 512) return failure("Solicitação muito grande.", 413);
  const body = await req.text();
  if (body.length > 512) return failure("Solicitação muito grande.", 413);
  const form = new URLSearchParams(body);
  const code = form.get("code") ?? "";
  const view = form.get("view") ?? "";
  const ticket = form.get("ticket");
  if (form.getAll("code").length !== 1 || !ticketCredential.test(code) ||
      form.getAll("view").length !== 1 || !views.has(view) ||
      (ticket !== null && (form.getAll("ticket").length !== 1 || !isTicketId(ticket)))) {
    return failure("Solicitação da Central inválida.", 400);
  }
  if (erroConfig()) return failure("Central temporariamente indisponível.", 503);
  const local = randomBytes(32).toString("base64url");
  const { data, error } = await criarClienteAdmin().rpc("hub_exchange_central_ticket_entry", {
    p_code_hash: hashTicketCredential(code), p_local_hash: hashTicketCredential(local),
  });
  if (error && !["PT401", "PT403", "PT400", "PT409"].includes(error.code)) {
    return failure("Central temporariamente indisponível.", 503);
  }
  if (error || !isTicketActor(data)) {
    return failure("Reabra a fila pelo CEO Club Hub para iniciar uma nova sessão.", 401);
  }
  const params = new URLSearchParams({ aba: view });
  if (ticket) params.set("ticket", ticket);
  const response = new NextResponse(null, { status: 303, headers: { ...headers, Location: "/central-suporte?" + params } });
  response.cookies.set(ticketCookie, local, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 60 });
  return response;
}
