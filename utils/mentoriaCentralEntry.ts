import { centralHubOrigin } from "@/utils/centralHubUrl";

const challengePattern = /^[a-f0-9]{64}$/;
const returnCodePattern = /^#mentoria=([A-Za-z0-9_-]{43})$/;

export async function createMentoriaCentralReturn(
  challenge: string, hub: string, session: string, signal: AbortSignal,
) {
  const response = await fetch("/api/central-suporte/mentoria-entry", {
    method: "POST",
    credentials: "same-origin",
    headers: { Authorization: "Bearer " + session, "Content-Type": "application/json" },
    body: JSON.stringify({ challenge, hub }),
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.url !== "string") {
    throw new Error(result?.error || "A entrada da Central não foi confirmada.");
  }
  const destination = new URL(result.url);
  const code = returnCodePattern.exec(destination.hash)?.[1];
  if (destination.origin !== hub || destination.pathname !== "/suporte/" || !code) {
    throw new Error("O endereço de retorno da Central é inválido.");
  }
  return { code, destination };
}

export async function openEmbeddedMentoriaSupport(session: string) {
  const signal = AbortSignal.timeout(15000);
  const challenge = await new Promise<string>((resolve, reject) => {
    function receiveChallenge(event: MessageEvent) {
      const data = event.data;
      if (event.origin !== centralHubOrigin || event.source !== window.parent ||
          data?.type !== "ceo-club-hub:mentoria-support-challenge" ||
          typeof data.challenge !== "string" || !challengePattern.test(data.challenge)) return;
      window.removeEventListener("message", receiveChallenge);
      resolve(data.challenge);
    }
    window.addEventListener("message", receiveChallenge, { signal });
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    window.parent.postMessage({ type: "ceo-club-hub:mentoria-support" }, centralHubOrigin);
  });
  const { code } = await createMentoriaCentralReturn(challenge, centralHubOrigin, session, signal);
  window.parent.postMessage({ type: "ceo-club-hub:mentoria-support-code", code }, centralHubOrigin);
}
