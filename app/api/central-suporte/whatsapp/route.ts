import { createHash, timingSafeEqual } from "node:crypto";
import { processarWhatsAppSuporte } from "@/utils/centralSupportWhatsApp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function autorizado(request: Request) {
  const segredo = process.env.CRON_SECRET?.trim();
  if (!segredo) return false;

  const esperado = createHash("sha256").update(`Bearer ${segredo}`).digest();
  const recebido = createHash("sha256")
    .update(request.headers.get("authorization") ?? "")
    .digest();

  return timingSafeEqual(esperado, recebido);
}

export async function GET(request: Request) {
  if (!autorizado(request)) {
    return Response.json({ erro: "Não autorizado." }, { status: 401 });
  }

  try {
    return Response.json(await processarWhatsAppSuporte(12), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : "Falha do WhatsApp da Central de Suporte.");
    return Response.json({ erro: "O processamento será retomado na próxima execução." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}

export const POST = GET;
