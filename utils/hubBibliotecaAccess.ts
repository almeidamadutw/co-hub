import "server-only";
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { criarClienteAdmin, verificarAcesso, type Permissao, type UserRole } from "@/utils/apiAuth";

const paths = new Map([
  ["/api/biblioteca", "files"],
  ["/api/biblioteca/pastas", "folders"],
]);
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const denied = {
  ok: false,
  status: 401,
  mensagem: "Reabra a Biblioteca pelo CEO Club Hub para renovar o acesso.",
} as const;

export async function verificarAcessoBiblioteca(request: NextRequest, roles: UserRole[]): Promise<Permissao> {
  const token = request.headers.get("x-hub-biblioteca");
  if (token === null) return verificarAcesso(request, roles);
  const resource = paths.get(request.nextUrl.pathname);
  if (!resource || !roles.includes("suporte") || !tokenPattern.test(token) ||
      request.headers.has("authorization") ||
      (request.method !== "GET" && request.headers.get("origin") !== request.nextUrl.origin)) return denied;

  const { data, error } = await criarClienteAdmin().rpc("hub_consume_biblioteca_request", {
    p_token_hash: createHash("sha256").update(token).digest("hex"),
    p_resource: resource,
    p_verb: request.method,
  });
  if (error || typeof data !== "string" || !uuidPattern.test(data)) return denied;
  return { ok: true, userId: data, role: "suporte", acessoSuporte: true };
}
