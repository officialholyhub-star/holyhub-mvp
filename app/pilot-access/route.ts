import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { INVITATION_ONLY, PRIVATE_PILOT } from "@/lib/private-pilot";

function page(state: "form" | "failed" | "done") {
  const nonce = randomBytes(18).toString("base64");
  const content = state === "done"
    ? "<h2>Password saved</h2><p>Sign in with your email and new password.</p>"
    : state === "failed"
    ? '<h2>We couldn’t finish that request</h2><p>Check you used the email that received your link. If you need a new link, <a href="mailto:official.holyhub@gmail.com">contact HolyHub</a>. Never send your password or link.</p>'
    : `<p id="help">Open the full private link from your email with JavaScript enabled.</p>
<form hidden method="post" action="/pilot-access">
<h2 id="title"></h2>
<input type="hidden" name="token"><input type="hidden" name="kind">
<p><label>Invited email <input name="email" type="email" required maxlength="254" autocomplete="username"></label></p>
<p><label>New password (12 to 72 characters) <input type="password" name="password" autocomplete="new-password" required minlength="12" maxlength="72"></label></p>
<p><label>Repeat password <input type="password" name="confirm" autocomplete="new-password" required maxlength="72"></label></p>
<p id="adult"><label><input type="checkbox" name="adult" value="yes"> I confirm I am 18 or over.</label></p>
<p>Early access is private. Selling and payments are off.</p>
<button>Save password</button></form>
<script nonce="${nonce}">
const match = /^#(join|reset)\\.([a-zA-Z0-9_-]{43})$/.exec(location.hash);
history.replaceState(null, "", "/pilot-access");
if (match) {
  const form = document.forms[0];
  const join = match[1] === "join";
  document.getElementById("title").textContent = join ? "Create your HolyHub account" : "Reset your password";
  form.elements.kind.value = match[1];
  form.elements.token.value = match[2];
  form.elements.adult.required = join;
  document.getElementById("adult").hidden = !join;
  document.getElementById("help").hidden = true;
  const repeat = form.elements.confirm;
  form.oninput = () => {
    const password = form.elements.password.value;
    repeat.setCustomValidity(password === repeat.value ? "" : "Your passwords don’t match.");
    form.elements.password.setCustomValidity(new TextEncoder().encode(password).length > 72 ? "Use fewer special characters or a shorter password." : "");
  };
  form.hidden = false;
}
</script>`;
  return new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>HolyHub early access</title>
<main><h1>HolyHub</h1>${content}<p><a href="/pilot-login">Sign in</a></p>
<footer><a target="_blank" rel="noreferrer" href="/pilot-login?notice=privacy">Privacy Notice</a> · <a target="_blank" rel="noreferrer" href="/pilot-login?notice=cookies">Cookie &amp; Device Storage Notice</a></footer></main></html>`,
    { status: state === "failed" ? 403 : 200, headers: {
      "Cache-Control": "private, no-store", "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow",
    } });
}

export function GET() {
  if (!INVITATION_ONLY || !PRIVATE_PILOT) return new NextResponse(null, { status: 404 });
  return page("form");
}

export async function POST(request: Request) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL;
  if (!INVITATION_ONLY || !PRIVATE_PILOT || !origin?.startsWith("https://") ||
      request.headers.get("origin") !== origin || new URL(request.url).origin !== origin ||
      request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded" ||
      !/^[1-9]\d{0,3}$/.test(request.headers.get("content-length") ?? "") ||
      Number(request.headers.get("content-length")) > 4096) return page("failed");
  try {
    const body = await request.formData();
    const kind = body.get("kind");
    const email = String(body.get("email") ?? "").trim().toLowerCase();
    const password = String(body.get("password") ?? "");
    const token = String(body.get("token") ?? "");
    if ((kind !== "join" && kind !== "reset") || (kind === "join" && body.get("adult") !== "yes") ||
        !/^[A-Za-z0-9_-]{43}$/.test(token) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        password !== body.get("confirm") || password.length < 12 || Buffer.byteLength(password) > 72 ||
        password.includes("\0")) return page("failed");
    const client = createAdminClient();
    const d = createHash("sha256").update(token).digest("hex");
    const claim = await client.rpc("claim_pilot_link", { d, kind, address: email });
    const target = claim.data;
    if (claim.error || typeof target !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target)) return page("failed");
    // The operator delivers the secret exclusively to the reviewed address.
    // Never retry or convert a duplicate signup into a password reset.
    const result = kind === "join"
      ? await client.auth.admin.createUser({ id: target, email, password, email_confirm: true,
          user_metadata: { age_18_plus_confirmed: true } })
      : await client.auth.admin.updateUserById(target, { password });
    if (result.error || result.data.user?.id !== target || result.data.user.email?.toLowerCase() !== email) return page("failed");
    const done = await client.rpc("finish_pilot_link", { d, target });
    return page(!done.error && done.data === true ? "done" : "failed");
  } catch {
    return page("failed");
  }
}
