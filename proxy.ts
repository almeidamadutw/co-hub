import { NextRequest, NextResponse } from "next/server";
import {
  activeSession,
  cookieOptions,
  fail,
  hubOrigin,
  sessionCookie,
} from "@/utils/hubServer";

export async function proxy(req: NextRequest) {
  const origin = hubOrigin();
  if (!origin) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname === "/suporte") return NextResponse.redirect(new URL("/suporte/",origin));
  if (
    pathname === "/login" &&
    req.cookies.get("hub_confirm_logout")?.value === "1"
  ) {
    const response = NextResponse.redirect(new URL("/acesso/?sair=1", origin));
    response.cookies.set("hub_confirm_logout", "", {
      ...cookieOptions,
      maxAge: 0,
    });
    return response;
  }
  if (pathname === "/login")
    return NextResponse.redirect(
      new URL("/api/hub/start?app=mentoria", req.url),
    );
  if (["/esqueci-senha", "/redefinir-senha"].includes(pathname))
    return NextResponse.redirect(new URL("/acesso/?modo=senha", origin));
  if (!pathname.startsWith("/api/")) return NextResponse.next();
  if (
    pathname.startsWith("/api/hub/") ||
    pathname === "/api/central-suporte/whatsapp"
  )
    return NextResponse.next();
  if (pathname.startsWith("/api/auth/") || pathname === "/api/tickets") return fail(410);
  const central =
    pathname === "/api/central-suporte" ||
    pathname === "/api/central-suporte/administracao";
  const app = central ? "central" : "mentoria";
  const supplied = req.headers.get("authorization");
  if (pathname === "/api/central-suporte" && req.method === "POST" && !supplied)
    return NextResponse.next();
  if (
    !["HEAD", "GET"].includes(req.method) &&
    req.headers.get("origin") !== req.nextUrl.origin
  )
    return fail(403);
  try {
    const session = await activeSession(
      app,
      req.cookies.get(sessionCookie(app))?.value,
    );
    if (!session) return fail(401);
    const headers = new Headers(req.headers);
    headers.set("Authorization", "Bearer " + session.native);
    return NextResponse.next({ request: { headers } });
  } catch {
    return fail(503);
  }
}
export const config = {
  matcher: ["/api/:path*", "/suporte", "/login", "/esqueci-senha", "/redefinir-senha"],
};
