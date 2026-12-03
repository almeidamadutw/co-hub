import { NextRequest, NextResponse } from "next/server";
import {
  activeSession,
  validApp,
  fail,
  hubOrigin,
  cookieOptions,
  sessionCookie,
} from "@/utils/hubServer";

export async function GET(req: NextRequest) {
  const app = req.nextUrl.searchParams.get("app");
  if (!validApp(app)) return fail(400);
  try {
    const session = await activeSession(
      app,
      req.cookies.get(sessionCookie(app))?.value,
    );
    if (!session) return fail(401);
    return NextResponse.json(
      { id: session.grant.subject },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return fail(503);
  }
}

export async function DELETE(req: NextRequest) {
  if (!hubOrigin() || req.headers.get("origin") !== req.nextUrl.origin)
    return fail(403);
  const response = new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "private, no-store" },
  });
  for (const app of ["central", "mentoria"] as const)
    response.cookies.set(sessionCookie(app), "", {
      ...cookieOptions,
      maxAge: 0,
    });
  response.cookies.set("hub_confirm_logout", "1", {
    ...cookieOptions,
    maxAge: 60,
  });
  return response;
}
