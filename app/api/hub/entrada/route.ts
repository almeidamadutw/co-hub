import type { NextRequest } from "next/server";
import { canonicalMentoria, handoffCookie, hubRedirect, mentoriaOrigin, pkceCookie, prepareHubLaunch, setEntryCookie } from "@/utils/mentoriaHubServer";

export function GET(request: NextRequest) {
  if (!canonicalMentoria(request)) return hubRedirect(mentoriaOrigin + "/api/hub/entrada");
  const { target, cookie } = prepareHubLaunch();
  const response = hubRedirect(target);
  setEntryCookie(response, pkceCookie, cookie, 600);
  setEntryCookie(response, handoffCookie, "", 0);
  return response;
}
