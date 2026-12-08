import type { NextRequest } from "next/server";
import { criarClienteAdmin, criarClientePublico, nativeSessionId } from "@/utils/apiAuth";
import { canonicalMentoria, handoffCookie, mentoriaSubject, readHandoff, sessionJson } from "@/utils/mentoriaHubServer";

const unusable = () => sessionJson({ error: "A sessão expirou. Abra a Mentoria novamente pelo CEO Club Hub." }, 401);

export async function POST(request: NextRequest) {
  if (!canonicalMentoria(request) || request.headers.get("origin") !== request.nextUrl.origin ||
      request.headers.get("content-type")?.split(";", 1)[0] !== "application/json") {
    return sessionJson({ error: "Origem inválida." }, 403);
  }

  try {
    const handoff = readHandoff(request.cookies.get(handoffCookie)?.value);
    if (!handoff) return unusable();
    const profile = await mentoriaSubject(handoff.hubTokenHash);
    if (!profile) return unusable();

    const client = criarClientePublico();
    const { data, error } = await client.auth.verifyOtp({ type: "email", token_hash: handoff.otp });
    const session = data?.session;
    if (error || !session) return unusable();

    const native = nativeSessionId(session.access_token, profile.id);
    if (!native || data.user?.id !== profile.id) {
      await client.auth.signOut({ scope: "local" });
      return unusable();
    }

    const binding = await criarClienteAdmin().rpc("mentoria_bind_hub_session", {
      p_hub_token_hash: handoff.hubTokenHash,
      p_subject: profile.id,
      p_native_session: native,
    });
    if (binding.error || binding.data !== true) {
      await client.auth.signOut({ scope: "local" });
      return unusable();
    }

    return sessionJson({ access_token: session.access_token, refresh_token: session.refresh_token }, 200);
  } catch {
    return unusable();
  }
}
