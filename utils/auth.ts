import type { User as AuthUser } from "@supabase/supabase-js";
import { User, UserRole } from "@/data/users";
import { supabase } from "@/utils/supabase";
import {
  definirPersistenciaSessao,
  sessaoDevePersistir,
} from "@/utils/sessionPersistence";

const STORAGE_KEY = "ceoclub_user";
const OLD_STORAGE_KEY = "cohub_user";

export type { User, UserRole };

export function salvarUsuarioLogado(usuario: User, manterConectado = false) {
  if (typeof window === "undefined") return;

  definirPersistenciaSessao(manterConectado);

  localStorage.removeItem(OLD_STORAGE_KEY);
  sessionStorage.removeItem(OLD_STORAGE_KEY);

  localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);

  const storage = manterConectado ? localStorage : sessionStorage;

  storage.setItem(STORAGE_KEY, JSON.stringify(usuario));
}

export function getUsuarioLogado(): User | null {
  if (typeof window === "undefined") return null;

  const usuarioSalvo =
    localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);

  if (!usuarioSalvo) return null;

  try {
    return JSON.parse(usuarioSalvo) as User;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function limparUsuarioLogado() {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem(OLD_STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Alguns navegadores podem bloquear o storage mesmo no cliente.
  }

  try {
    sessionStorage.removeItem(OLD_STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // O logout do Supabase ainda será executado sem o cache local.
  }
}

export async function logoutUsuario() {
  limparUsuarioLogado();

  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error) {
      console.error("Não foi possível encerrar a sessão do Supabase:", error);
    }
  } catch (error) {
    console.error("Não foi possível encerrar a sessão do Supabase:", error);
  }
}

export async function sincronizarUsuarioComSessao(): Promise<User | null> {
  if (typeof window === "undefined") return null;

  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    limparUsuarioLogado();
    return null;
  }

  return sincronizarPerfilDoUsuarioVerificado(authData.user);
}

export async function sincronizarPerfilDoUsuarioVerificado(authUser: Pick<AuthUser, "id" | "email">): Promise<User | null> {
  const { data: perfil, error: perfilError } = await supabase
    .from("profiles")
    .select("nome, email, role, acesso_suporte, status, excluido_em")
    .eq("id", authUser.id)
    .single();

  const role = String(perfil?.role ?? "")
    .trim()
    .toLowerCase() as UserRole;
  const status = String(perfil?.status ?? "").trim().toLowerCase();
  const rolesValidas: UserRole[] = [
    "mentor",
    "mentorado",
    "financeiro",
    "suporte",
  ];

  if (
    perfilError ||
    !perfil ||
    Boolean(perfil.excluido_em) ||
    !rolesValidas.includes(role) ||
    (status && status !== "ativo")
  ) {
    await logoutUsuario();
    return null;
  }

  const usuario: User = {
    id: authUser.id,
    nome: perfil.nome || authUser.email || "Usuário",
    email: perfil.email || authUser.email || "",
    role,
    acesso_suporte: Boolean(perfil.acesso_suporte),
  };

  const usuarioAtual = getUsuarioLogado();
  const manterConectado = usuarioAtual
    ? Boolean(localStorage.getItem(STORAGE_KEY))
    : sessaoDevePersistir();

  salvarUsuarioLogado(usuario, manterConectado);
  return usuario;
}

export function usuarioTemPermissao(
  usuario: User | null,
  rolesPermitidas: UserRole[]
) {
  if (!usuario) return false;

  return rolesPermitidas.includes(usuario.role);
}

export function usuarioTemAcessoSuporte(usuario: User | null) {
  if (!usuario) return false;

  return usuario.role === "suporte" || Boolean(usuario.acesso_suporte);
}

export function rotaInicialUsuario(usuario: User) {
  const rotas: Record<UserRole, string> = {
    mentor: "/mentor/dashboard",
    mentorado: "/mentorado/dashboard",
    financeiro: "/mentor/financeiro",
    suporte: "/suporte",
  };

  return rotas[usuario.role];
}
