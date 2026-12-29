import { NextResponse } from "next/server";
import { loginClient } from "@/lib/supabase/server";
import { invited } from "@/lib/pilot-access";

const headers = {
  "Cache-Control": "private, no-store",
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

function form(failed = false) {
  return new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>HolyHub private staging</title>
<main><h1>HolyHub</h1><h2>Invited lister sign-in</h2>
${failed ? '<p role="alert">Access unavailable. Check your details or contact your host.</p>' : ""}
<form method="post" action="/pilot-login">
<p><label>Email <input required type="email" autocomplete="username" name="email" maxlength="254"></label></p>
<p><label>Password <input required type="password" autocomplete="current-password" name="password" maxlength="128"></label></p>
<button>Log in</button></form></main></html>`, { headers, status: failed ? 403 : 200 });
}

export function GET() { return form(); }

export async function POST(request: Request) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL;
  if (!origin || request.headers.get("origin") !== origin || new URL(request.url).origin !== origin ||
      !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return form(true);
  const body = await request.formData();
  const email = String(body.get("email") ?? "").trim().toLowerCase();
  const password = String(body.get("password") ?? "");
  if (!email || email.length > 254 || !password || password.length > 128) return form(true);
  const client = await loginClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) return form(true);
  if (!await invited(client)) {
    await client.auth.signOut({ scope: "local" });
    return form(true);
  }
  return NextResponse.redirect(new URL("/account", origin), 303);
}
