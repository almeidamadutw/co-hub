// Only the presence of Hub mode is public. Credentials stay on the application server.
export const hubMode = process.env.NEXT_PUBLIC_CEO_HUB_MODE === "true";
export async function hubBrowserSession(
  app: "mentoria" | "central" = "mentoria",
) {
  const res = await fetch("/api/hub/session?app=" + app, {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!res.ok) return null;
  const { id } = await res.json();
  return typeof id === "string"
    ? { access_token: "hub-session", user: { id } }
    : null;
}
