import { NextResponse, type NextRequest } from "next/server";
import { hubRedirect, hubWorkspace, mentoriaHubOnly } from "@/utils/mentoriaHubServer";

export async function proxy(request: NextRequest) {
  try {
    if (!await mentoriaHubOnly()) return NextResponse.next();
    if (request.method === "GET" || request.method === "HEAD") return hubRedirect(hubWorkspace, 307);
    return NextResponse.json({ error: "Use o CEO Club Hub para acessar sua conta." }, {
      status: 403, headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "A Mentoria está indisponível no momento." }, {
      status: 503, headers: { "Cache-Control": "private, no-store" },
    });
  }
}

export const config = {
  matcher: ["/login", "/esqueci-senha", "/redefinir-senha", "/api/auth/recuperar-senha", "/api/auth/redefinicao-senha"],
};
