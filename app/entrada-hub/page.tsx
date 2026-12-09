"use client";

import { useEffect, useRef, useState } from "react";
import { centralHubOrigin } from "@/utils/centralHubUrl";
import { rotaInicialUsuario, sincronizarPerfilDoUsuarioVerificado } from "@/utils/auth";
import { openEmbeddedMentoriaSupport } from "@/utils/mentoriaCentralEntry";
import { supabase } from "@/utils/supabase";
import styles from "../login/entrada.module.css";

const hubWorkspace = centralHubOrigin + "/espaco/";
const failed = "A Mentoria não abriu. Volte ao CEO Club Hub para tentar novamente.";

function entradaIncorporada() {
  return window.parent !== window && new URLSearchParams(window.location.search).get("embed") === "1";
}

async function concluirEntrada() {
  if (new URLSearchParams(window.location.search).has("erro")) throw new Error(failed);
  const embedded = entradaIncorporada();
  const response = await fetch(embedded ? "/api/hub/sessao?embed=1" : "/api/hub/sessao", {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(failed);
  const { access_token, refresh_token } = await response.json();
  if (typeof access_token !== "string" || typeof refresh_token !== "string") throw new Error(failed);
  const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error || !data.user || !data.session) throw new Error(failed);
  const usuario = await sincronizarPerfilDoUsuarioVerificado(data.user);
  if (!usuario) throw new Error(failed);
  if (usuario.role !== "suporte") return rotaInicialUsuario(usuario);

  if (embedded) {
    await openEmbeddedMentoriaSupport(data.session.access_token);
    return null;
  }

  // The support workspace lives in the Hub. Carry over this native session
  // through the existing Central entry flow for requester/support permissions.
  const destination = new URL("/api/central-support", centralHubOrigin);
  destination.searchParams.set("mentoria", "entry");
  destination.searchParams.set("next", "/suporte/?aba=chamados&sistema=mentoria");
  return destination.href;
}

export default function EntradaHubPage() {
  const [erro, setErro] = useState(false);
  const entrada = useRef<Promise<string | null> | null>(null);

  useEffect(() => {
    let ativo = true;
    entrada.current ??= concluirEntrada();
    void entrada.current.then(
      destino => { if (ativo && destino) window.location.replace(destino); },
      () => {
        if (!ativo) return;
        setErro(true);
        if (entradaIncorporada()) window.parent.postMessage({ type: "ceo-club-hub:unavailable" }, centralHubOrigin);
      },
    );
    return () => { ativo = false; };
  }, []);

  return <main className={styles.page}>
    <section className={styles.hero}>
      <div className={styles.content}>
        <h1 className={styles.formTitle}>Mentoria CEO Club</h1>
        <p className={styles.lede} role={erro ? "alert" : "status"}>{erro ? failed : "Abrindo seu painel…"}</p>
        {erro && <a className={styles.action} href={hubWorkspace}>Voltar ao CEO Club Hub</a>}
      </div>
    </section>
  </main>;
}
