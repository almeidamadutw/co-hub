import { createHash, timingSafeEqual } from "node:crypto";
import { criarClienteAdmin, erroConfig } from "@/utils/apiAuth";
import { processarWhatsAppSuporte, statusWhatsAppSuporte } from "@/utils/centralSupportWhatsApp";
import { isMentoriaAccountAction, mentoriaHubAccounts } from "@/utils/mentoriaHubAccounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const centralUnits = ["salto", "sorocaba", "mentoria", "outra"];
const vaultTokenPattern = /^[A-Za-z0-9_-]{43}$/;

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function validUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function POST(request: Request) {
  const secret = process.env.HUB_INTEGRATIONS_SECRET;
  if ((secret && secret.length < 32) || erroConfig()) {
    return json({ error: "Conector da Central indisponível." }, 503);
  }
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (secret ? (!bearer || !timingSafeEqual(digest(bearer), digest(secret))) : !vaultTokenPattern.test(bearer)) {
    return json({ error: "Conector não autenticado." }, 401);
  }
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Formato de envio inválido." }, 415);
  }

  const raw = await request.text().catch(() => "");
  if (!raw || Buffer.byteLength(raw, "utf8") > 8192) return json({ error: "Pedido inválido." }, 400);
  let body: Record<string, unknown>;
  try {
    body = record(JSON.parse(raw));
  } catch {
    return json({ error: "Pedido inválido." }, 400);
  }
  const { system, action } = body;
  const accountAction = system === "mentoria" && isMentoriaAccountAction(action) ? action : null;
  if ((system !== "central" && system !== "mentoria") ||
      (action !== "status" && !accountAction && (system !== "central" || action !== "whatsapp-process"))) {
    return json({ error: "Ação de integração indisponível." }, 404);
  }

  const actor = record(body.actor);
  const units: unknown[] = Array.isArray(actor.units) ? actor.units : [];
  if (!validUuid(actor.id) || !validUuid(actor.subject) || units.length !== centralUnits.length ||
      !centralUnits.every(unit => units.includes(unit))) {
    return json({ error: "A integração exige acesso de suporte a todas as unidades da Central." }, 403);
  }
  const input = record(body.input);
  if (input !== body.input || (!accountAction && Object.keys(input).length)) {
    return json({ error: "A operação não aceita parâmetros adicionais." }, 400);
  }

  try {
    const admin = criarClienteAdmin();
    if (!secret) {
      const { data: verified, error: verificationError } = await admin.rpc("hub_verify_integration_secret", {
        p_system: system, p_digest: digest(bearer).toString("hex"),
      });
      if (verificationError) return json({ error: "Não foi possível verificar o conector da Central." }, 503);
      if (verified !== true) return json({ error: "Conector não autenticado." }, 401);
    }
    const { data: role, error } = await admin.rpc("central_suporte_role", { p_actor_id: actor.subject });
    if (error) return json({ error: "Não foi possível verificar a permissão do suporte." }, 503);
    if (role !== "support") return json({ error: "A integração é restrita ao suporte ativo." }, 403);
    if (accountAction) {
      const response = await mentoriaHubAccounts(accountAction, input, actor.subject, admin);
      return json(response.body, response.status);
    }
    if (system === "mentoria") return json({ provider: "supabase", status: "ready" });

    const status = statusWhatsAppSuporte();
    if (action === "whatsapp-process") {
      if (status !== "ready") return json({ error: "O WhatsApp da Central precisa estar ativo e configurado." }, 409);
      const result = await processarWhatsAppSuporte(12);
      return json({ processed: result.processados });
    }
    const { count, error: queueError } = await admin.from("support_whatsapp_jobs")
      .select("id", { count: "exact", head: true }).in("status", ["pending", "sending"]);
    if (queueError || count === null) return json({ error: "Não foi possível consultar a fila de avisos." }, 503);
    return json({ provider: "whatsapp", status, queued: count });
  } catch {
    return json({ error: "A Central não confirmou a operação. Confira a fila antes de tentar novamente." }, 503);
  }
}
