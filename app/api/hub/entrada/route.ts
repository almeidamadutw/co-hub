import type { NextRequest } from "next/server";
import {
  canonicalMentoria, embeddedAuthorization, embeddedEntry, embeddedHandoffCookie, embeddedPkceCookie,
  handoffCookie, hubRedirect, mentoriaOrigin, pkceCookie, prepareHubLaunch, setEntryCookie,
} from "@/utils/mentoriaHubServer";

export function GET(request: NextRequest) {
  const embedded = embeddedEntry(request);
  if (!canonicalMentoria(request)) {
    const canonical = new URL("/api/hub/entrada", mentoriaOrigin);
    if (embedded) canonical.searchParams.set("embed", "1");
    return hubRedirect(canonical);
  }
  const { target, state, challenge, cookie } = prepareHubLaunch();
  const response = embedded ? embeddedAuthorization(state, challenge) : hubRedirect(target);
  setEntryCookie(response, embedded ? embeddedPkceCookie : pkceCookie, cookie, 600, embedded);
  setEntryCookie(response, embedded ? embeddedHandoffCookie : handoffCookie, "", 0, embedded);
  return response;
}
