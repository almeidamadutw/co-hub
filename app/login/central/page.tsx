"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/utils/supabase";
import { centralHubOrigin, centralHubSupportUrl } from "@/utils/centralHubUrl";
import styles from "../entrada.module.css";

const previewOrigin = "https://cc-one-hub-git-work-ceo-hub-access-20261203-cczone.vercel.app";

export default function EntrarNaCentral() {
  const [error, setError] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    async function connect() {
      const params = new URLSearchParams(window.location.search);
      const challenge = params.get("challenge");
      const hub = params.get("hub");
      if (!challenge || !/^[a-f0-9]{64}$/.test(challenge) || (hub !== centralHubOrigin && hub !== previewOrigin)) {
        throw new Error("Comece a entrada pela Central do CEO Club Hub.");
      }
      const { data } = await supabase.auth.getSession();
      if (abort.signal.aborted) return;
      if (!data.session?.access_token) {
        const login = new URL("/login", window.location.origin);
        login.searchParams.set("retorno", window.location.pathname + window.location.search);
        window.location.replace(login.href);
        return;
      }
      const response = await fetch("/api/central-suporte/mentoria-entry", {
        method: "POST",
        credentials: "same-origin",
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ challenge, hub }),
        signal: abort.signal,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.url !== "string") {
        throw new Error(result?.error || "A entrada da Central não foi confirmada.");
      }
      const destination = new URL(result.url);
      if (destination.origin !== hub || destination.pathname !== "/suporte/" ||
          !/^#mentoria=[A-Za-z0-9_-]{43}$/.test(destination.hash)) {
        throw new Error("O endereço de retorno da Central é inválido.");
      }
      if (!abort.signal.aborted) window.location.replace(destination.href);
    }
    void connect().catch(caught => {
      if (!abort.signal.aborted) setError(caught instanceof Error ? caught.message : "A Central está indisponível.");
    });
    return () => abort.abort();
  }, []);

  return <main className={styles.page}>
    <section className={styles.hero}>
      <div className={styles.content}>
        <h1 className={styles.formTitle}>Entrar na Central</h1>
        <p className={styles.lede} role={error ? "alert" : "status"}>{error || "Verificando sua conta da Mentoria…"}</p>
        {error && <Link className={styles.action} href={centralHubSupportUrl}>Voltar à Central</Link>}
      </div>
    </section>
  </main>;
}
