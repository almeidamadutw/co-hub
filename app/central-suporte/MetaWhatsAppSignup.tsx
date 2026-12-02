import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./central-support.module.css";

export type MetaOnboarding = { provider: "meta"; appId: string; configId: string; graphVersion: string };

type MetaCode = { authResponse?: { code?: string } };
type MetaSdk = {
  init: (options: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }) => void;
  login: (callback: (response: MetaCode) => void, options: Record<string, unknown>) => void;
};
type Session = { signupEvent: string; wabaId: string; phoneId: string };
type MetaValues = Session & { authorizationCode: string };
type Attempt = { code?: string; session?: Session; timeout?: number; finishing: boolean; onComplete: (values: MetaValues) => Promise<void> };

const signupOrigins = new Set(["https://www.facebook.com", "https://web.facebook.com"]);
const coexistenceEvent = "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING";

function getSdk() {
  return (window as Window & { FB?: MetaSdk }).FB;
}

export function MetaWhatsAppSignup({ config, disabled, onComplete }: {
  config: MetaOnboarding; disabled: boolean; onComplete: (values: MetaValues) => Promise<void>;
}) {
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const current = useRef<Attempt | null>(null);

  const clear = useCallback((attempt: Attempt) => {
    if (current.current !== attempt) return false;
    window.clearTimeout(attempt.timeout);
    current.current = null;
    return true;
  }, []);

  const fail = useCallback((attempt: Attempt, message: string) => {
    if (clear(attempt)) {
      setPending(false);
      setStatus("");
      setError(message);
    }
  }, [clear]);

  const finish = useCallback(async (attempt: Attempt) => {
    if (current.current !== attempt || !attempt.code || !attempt.session || attempt.finishing) return;
    attempt.finishing = true;
    window.clearTimeout(attempt.timeout);
    setStatus("Validando a conexão com a Meta…");
    try {
      await attempt.onComplete({ ...attempt.session, authorizationCode: attempt.code });
      if (clear(attempt)) setStatus("");
    } catch (error) {
      fail(attempt, error instanceof Error ? error.message : "A Meta não confirmou a conexão.");
    } finally {
      setPending(false);
    }
  }, [clear, fail]);

  useEffect(() => {
    let active = true;
    const boot = () => {
      if (!active) return;
      const sdk = getSdk();
      if (!sdk) {
        setError("O componente da Meta não ficou disponível.");
        return;
      }
      try {
        sdk.init({ appId: config.appId, autoLogAppEvents: false, xfbml: false, version: config.graphVersion });
        setReady(true);
      } catch {
        setError("O cadastro incorporado da Meta não ficou disponível.");
      }
    };
    const sdkError = () => {
      if (active) setError("Não foi possível carregar o cadastro da Meta. Recarregue a página e tente novamente.");
    };
    const existing = document.querySelector<HTMLScriptElement>('script[data-central-meta-sdk="true"]');
    if (getSdk()) queueMicrotask(boot);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", boot);
    script.addEventListener("error", sdkError);
    if (!existing && !getSdk()) {
      script.src = "https://connect.facebook.net/pt_BR/sdk.js";
      script.async = true;
      script.dataset.centralMetaSdk = "true";
      document.head.appendChild(script);
    }
    return () => {
      active = false;
      script.removeEventListener("load", boot);
      script.removeEventListener("error", sdkError);
      if (current.current) clear(current.current);
    };
  }, [clear, config.appId, config.graphVersion]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      const attempt = current.current;
      if (!attempt || attempt.finishing || !signupOrigins.has(event.origin)) return;
      let message: unknown = event.data;
      if (typeof message === "string") {
        try { message = JSON.parse(message); } catch { return; }
      }
      if (!message || typeof message !== "object") return;
      const item = message as { type?: string; event?: string; data?: Record<string, unknown> };
      if (item.type !== "WA_EMBEDDED_SIGNUP") return;
      if (item.event === "CANCEL" || item.event === "ERROR") {
        fail(attempt, "O cadastro foi interrompido na Meta.");
        return;
      }
      if (item.event === "FINISH") {
        fail(attempt, "A Meta concluiu o cadastro comum. Para vincular a unidade, escolha a opção que mantém o WhatsApp Business no celular.");
        return;
      }
      const wabaId = item.data?.waba_id;
      const phoneId = item.data?.phone_number_id;
      if (item.event !== coexistenceEvent || typeof wabaId !== "string" || !/^\d{3,32}$/.test(wabaId)) return;
      if (phoneId != null && (typeof phoneId !== "string" || !/^\d{3,32}$/.test(phoneId))) return;
      attempt.session = { signupEvent: item.event, wabaId, phoneId: typeof phoneId === "string" ? phoneId : "" };
      void finish(attempt);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [fail, finish]);

  function launch() {
    const sdk = getSdk();
    if (!sdk || !ready || disabled || current.current) return;
    const attempt: Attempt = { finishing: false, onComplete };
    current.current = attempt;
    attempt.timeout = window.setTimeout(() => fail(attempt, "O tempo de cadastro da Meta expirou. Tente novamente."), 8 * 60 * 1000);
    setError("");
    setPending(true);
    setStatus("Na Meta, escolha manter o WhatsApp Business no celular.");
    try {
      sdk.login((response) => {
        if (current.current !== attempt) return;
        const code = response?.authResponse?.code;
        if (typeof code !== "string" || !code || code.length > 4096) {
          fail(attempt, "A Meta encerrou a janela antes da confirmação.");
          return;
        }
        attempt.code = code;
        void finish(attempt);
      }, {
        config_id: config.configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      });
    } catch {
      fail(attempt, "Não foi possível abrir a janela da Meta.");
    }
  }

  return <>
    {status && <p className={styles.hint} role="status">{status}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div>
      <button type="button" className={styles.primary} disabled={!ready || disabled || pending} onClick={launch}>
        {pending ? "Aguardando Meta…" : "Conectar pelo WhatsApp Business"}
      </button>
    </div>
  </>;
}
