import { INVITATION_ONLY } from "@/lib/private-pilot";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { invited } from "@/lib/pilot-access";

export async function updateSession(request: NextRequest) {
  // Always overwrite caller-supplied values. Used only as a safe return path, never authorization.
  request.headers.set("x-holyhub-request-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  if (!INVITATION_ONLY || await invited(supabase)) return response;
  if (request.method === "GET" && !request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.redirect(new URL(request.nextUrl.pathname === "/" ? "/pilot-login?notice=coming-soon" : "/pilot-login", request.url));
  }
  return new NextResponse(null, { status: 403 });
}
