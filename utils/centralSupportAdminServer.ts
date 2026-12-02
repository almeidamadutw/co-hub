import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import type { CentralSystem, CentralUnit } from "@/utils/centralSuporte";

export const adminActions = [
  "account.create", "account.update", "account.code", "account.archive", "integration.update", "integration.check", "integration.sync",
] as const;

export type AdminAction = (typeof adminActions)[number];
export type AdminSection = "accounts" | "integrations";

export const ticketCategories: Record<AdminAction, string[]> = {
  "account.create": ["acesso", "ativacao_acesso"],
  "account.update": ["acesso", "ativacao_acesso", "desativacao_acesso", "troca_perfil"],
  "account.code": ["codigo", "alteracao_senha", "ativacao_acesso", "acesso"],
  "account.archive": ["desativacao_acesso"],
  "integration.sync": ["mudanca", "problema_tecnico", "bug"],
  "integration.update": ["mudanca", "problema_tecnico", "bug"],
  "integration.check": ["mudanca", "problema_tecnico", "bug"],
};

export function isAdminAction(value: unknown): value is AdminAction {
  return adminActions.some(action => action === value);
}

export type AdminData = Record<string, unknown>;
type BridgeInfo = { url: URL; secret: string };

const bridgeKeys: Partial<Record<CentralSystem, string>> = {
  avera: "AVERA",
  nezva: "AVERA",
  lyrva: "LYVRA",
  sterya: "STERYA",
  "re-human": "RE_HUMAN",
};

export function supportBridge(system: CentralSystem): BridgeInfo | null {
  const key = bridgeKeys[system];
  if (!key) return null;
  const value = process.env[`CENTRAL_SUPPORT_${key}_ADMIN_URL`];
  const secret = process.env[`CENTRAL_SUPPORT_${key}_ADMIN_SECRET`];
  if (!value || !secret || secret.length < 32) return null;

  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password && !url.hash
    ? { url, secret }
    : null;
}

export type AdminResult = { body: AdminData; success: boolean; definitive: boolean; status: number };

export function errorResult(message: string, status = 400): AdminResult {
  return { body: { error: message }, success: false, definitive: true, status };
}

export async function executeBridge(
  bridge: BridgeInfo,
  payload: {
    system: CentralSystem;
    unit: CentralUnit;
    action: AdminAction | "accounts.list" | "integrations.list";
    actorId: string;
    ticketId?: string;
    operationId?: string;
    data?: AdminData;
  }
): Promise<AdminResult> {
  const raw = JSON.stringify({ ticketId: null, operationId: randomUUID(), data: {}, ...payload });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", bridge.secret).update(timestamp + "." + raw).digest("hex");

  try {
    const response = await fetch(bridge.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-ceo-support-timestamp": timestamp,
        "x-ceo-support-signature": signature,
      },
      body: raw,
      signal: AbortSignal.timeout(payload.action.endsWith(".list") ? 12000 : 38000),
      cache: "no-store",
      redirect: "error",
    });
    const data: unknown = await response.json().catch(() => null);
    if (data && typeof data === "object" && !Array.isArray(data) && "ok" in data && data.ok === true && response.ok) {
      return { body: data as AdminData, success: true, definitive: true, status: 200 };
    }
    if ([400, 403, 404, 409, 422].includes(response.status) && data && typeof data === "object" && "error" in data && typeof data.error === "string") {
      return errorResult("O sistema recusou a operação. Confira os dados, a unidade e as permissões.", response.status);
    }
  } catch { /* A timeout may follow a committed operation in the source system. */ }

  return { ...errorResult("O sistema não confirmou o resultado. Confira o histórico do chamado antes de repetir.", 502), definitive: false };
}
