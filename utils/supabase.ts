import { createClient } from "@supabase/supabase-js";
import {hubMode, hubBrowserSession} from "./hubBrowser";
import { supabaseAuthStorage } from "@/utils/sessionPersistence";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl) {
  throw new Error("Variável NEXT_PUBLIC_SUPABASE_URL não encontrada no .env.local");
}

if (!supabaseKey) {
  throw new Error(
    "Variável NEXT_PUBLIC_SUPABASE_ANON_KEY ou NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY não encontrada no .env.local"
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  ...(hubMode ? {
    accessToken: async () => "hub-session",
    global: {fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== new URL(supabaseUrl).origin || !/^\/(rest|storage)\/v1\//.test(url.pathname)) throw new Error("Recurso indisponível.");
      return fetch("/api/hub/data" + url.pathname + url.search, { ...init, credentials:"same-origin" });
    }},
  } : {}),
  auth: {
    storage: supabaseAuthStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export async function appSession() {
  if (hubMode) return {data:{session:await hubBrowserSession()}, error:null};
  return supabase.auth.getSession();
}
export async function appUser() {
  if (hubMode) {
    const session = await hubBrowserSession();
    return {data:{user:session ? {...session.user, email:""} : null},error:null};
  }
  return supabase.auth.getUser();
}
