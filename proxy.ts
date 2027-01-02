import { INVITATION_ONLY } from "@/lib/private-pilot";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { pilotRoute, stagingConfig } from "@/lib/pilot-access";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const route = pilotRoute(path);
  stagingConfig();
  let response: NextResponse;
  if (!INVITATION_ONLY) {
    if (/^\/(?:checkout\b|admin\/payments\b|lister\/(?:orders|stripe-connect)\b|api\/stripe\b|pilot-(?:login|access)\b)/i.test(path)) return new NextResponse(null, { status: 404 });
    return updateSession(request);
  }
  if (route === "login" && !request.headers.has("next-action")) {
    response = NextResponse.next();
  } else if (path === "/auth/login" && request.method === "GET") {
    response = NextResponse.redirect(new URL("/pilot-login", request.url));
  } else if (route !== "private") {
    response = new NextResponse(null, { status: 404 });
  } else {
    response = await updateSession(request);
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

// No extension exceptions. Private image handlers also authenticate independently.
export const config = { matcher: ["/((?!_next/static/).*)"] };
