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
<meta name="viewport" content="width=device-width, initial-scale=1"><title>HolyHub early access</title>
<main><h1>HolyHub</h1><h2>Invited lister sign-in</h2><p>Welcome to HolyHub early access. Live selling is not enabled yet.</p>
${failed ? '<p role="alert">Access unavailable. Check your details or contact your host.</p>' : ""}
<form method="post" action="/pilot-login">
<p><label>Email <input required type="email" autocomplete="username" name="email" maxlength="254"></label></p>
<p><label>Password <input required type="password" autocomplete="current-password" name="password" maxlength="128"></label></p>
<button>Log in</button></form>
<p>Forgot your password? Email <a href="mailto:official.holyhub@gmail.com?subject=HolyHub%20account%20help">HolyHub</a> from your invited address to request a private reset link. Never send your password.</p>
<footer><p><a href="/pilot-login?notice=privacy">Privacy Notice</a> · <a href="/pilot-login?notice=cookies">Cookie &amp; Device Storage Notice</a></p></footer>
</main></html>`, { headers, status: failed ? 403 : 200 });
}

export async function GET(request: Request) {
  const notice = new URL(request.url).searchParams.get("notice");
  if (notice === "coming-soon") {
    return new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>HolyHub · Coming soon</title>
<main><h1>HolyHub</h1><h2>Coming soon</h2>
<p>Our marketplace is getting ready to open. Early access is by invitation only.</p>
<p><a href="/pilot-login">Invited lister sign-in</a></p></main>
<footer><a href="/pilot-login?notice=privacy">Privacy Notice</a> · <a href="/pilot-login?notice=cookies">Cookie &amp; Device Storage Notice</a></footer></html>`, { headers });
  }
  if (notice !== "privacy" && notice !== "cookies") return form();
  // Render only the existing static notices. The authenticated layout and all
  // marketplace routes retain their invitation checks.
  const { renderToStaticMarkup } = await import("react-dom/server");
  const Page = notice === "privacy"
    ? (await import("../privacy/page")).default
    : (await import("../cookies/page")).default;
  const title = notice === "privacy" ? "HolyHub Privacy Notice" : "Cookie &amp; Device Storage Notice";
  const body = renderToStaticMarkup(Page()).replaceAll('href="/cookies"', 'href="/pilot-login?notice=cookies"');
  return new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<main><a href="/pilot-login">Back to sign-in</a>${body}</main></html>`, { headers });
}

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
