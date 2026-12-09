import type { NextRequest } from "next/server";
import { criarClienteAdmin } from "@/utils/apiAuth";
import {
  appTokenHash, canonicalMentoria, createHandoff, embeddedEntry, embeddedHandoffCookie, embeddedPkceCookie,
  exchangeHubLaunch, handoffCookie, handoffSeconds,
  hubRedirect, mentoriaOrigin, mentoriaSubject, otpPattern, pkceCookie, readHubLaunch, setEntryCookie,
} from "@/utils/mentoriaHubServer";

export async function GET(request: NextRequest) {
  const embedded = embeddedEntry(request);
  const pkceName = embedded ? embeddedPkceCookie : pkceCookie;
  const handoffName = embedded ? embeddedHandoffCookie : handoffCookie;
  const landing = new URL("/entrada-hub", mentoriaOrigin);
  if (embedded) landing.searchParams.set("embed", "1");
  const denied = () => {
    landing.searchParams.set("erro", "1");
    const response = hubRedirect(landing);
    setEntryCookie(response, pkceName, "", 0, embedded);
    setEntryCookie(response, handoffName, "", 0, embedded);
    return response;
  };

  if (!canonicalMentoria(request)) return denied();
  const proof = readHubLaunch(request, embedded);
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
    setEntryCookie(response, pkceName, "", 0, embedded);
    setEntryCookie(response, handoffName, createHandoff(launch.token, otp), handoffSeconds, embedded);
    return response;
  } catch {
    return denied();
  }
}
