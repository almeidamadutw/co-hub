"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase";
import { centralHubOrigin } from "@/utils/centralHubUrl";
import {
  limparUsuarioLogado,
  sincronizarUsuarioComSessao,
} from "@/utils/auth";

const PREFIXOS_PROTEGIDOS = [
  "/mentor",
  "/mentorado",
  "/suporte",
  "/financeiro",
  "/dashboard",
  "/usuarios",
  "/agenda",
  "/modulos",
  "/simulados",
  "/relatorios",
  "/conta",
];

function rotaProtegida(pathname: string) {
  return PREFIXOS_PROTEGIDOS.some(
    (prefixo) => pathname === prefixo || pathname.startsWith(`${prefixo}/`)
  );
}

export default function AuthSessionSync() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    let componenteAtivo = true;

    function sairDaRotaProtegida(type: "ceo-club-hub:workspace" | "ceo-club-hub:unavailable") {
      if (window.parent !== window) {
        window.parent.postMessage({ type }, centralHubOrigin);
      } else {
        router.replace("/login");
      }
    }

    async function validarSessao() {
      const usuario = await sincronizarUsuarioComSessao();

      if (!componenteAtivo) return;

      if (!usuario && rotaProtegida(pathname)) {
        sairDaRotaProtegida("ceo-club-hub:unavailable");
      }
    }

    if (pathname !== "/entrada-hub") void validarSessao();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_OUT" && session) return;

      limparUsuarioLogado();

      if (rotaProtegida(pathname)) {
        sairDaRotaProtegida(event === "SIGNED_OUT" ? "ceo-club-hub:workspace" : "ceo-club-hub:unavailable");
      }
    });

    return () => {
      componenteAtivo = false;
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  return null;
}
