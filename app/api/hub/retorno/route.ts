import type { NextRequest } from "next/server";
import { criarClienteAdmin } from "@/utils/apiAuth";
import {
  appTokenHash, canonicalMentoria, createHandoff, exchangeHubLaunch, handoffCookie, handoffSeconds,
  hubRedirect, mentoriaOrigin, mentoriaSubject, otpPattern, pkceCookie, readHubLaunch, setEntryCookie,
} from "@/utils/mentoriaHubServer";

export async function GET(request: NextRequest) {
  const landing = new URL("/entrada-hub", mentoriaOrigin);
  const denied = () => {
    landing.searchParams.set("erro", "1");
    const response = hubRedirect(landing);
    setEntryCookie(response, pkceCookie, "", 0);
    setEntryCookie(response, handoffCookie, "", 0);
    return response;
  };

  if (!canonicalMentoria(request)) return denied();
  const proof = readHubLaunch(request);
  if (!proof) return denied();

  try {
    const launch = await exchangeHubLaunch(proof.code, proof.verifier);
    if (!launch) return denied();
    const profile = await mentoriaSubject(appTokenHash(launch.token));
    if (!profile || profile.id !== launch.subject) return denied();

    // Generate a one-use OTP without delivering email to the member.
    const { data, error } = await criarClienteAdmin().auth.admin.generateLink({
      type: "magiclink",
      email: profile.email,
    });
    const otp = data?.properties?.hashed_token;
    if (error || data.user?.id !== profile.id || !otp || !otpPattern.test(otp)) return denied();

    const response = hubRedirect(landing);
    setEntryCookie(response, pkceCookie, "", 0);
    setEntryCookie(response, handoffCookie, createHandoff(launch.token, otp), handoffSeconds);
    return response;
  } catch {
    return denied();
  }
}
