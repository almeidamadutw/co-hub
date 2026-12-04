import { redirectLegacySupport } from "@/utils/centralHubHandoff";

export function GET(request: Request) {
  return redirectLegacySupport(request);
}
