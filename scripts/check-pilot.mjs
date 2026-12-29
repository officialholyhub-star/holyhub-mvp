// Run before any Netlify build. No fallback to team-wide production secrets.
export function checkPilot(env) {
  if (!env.SITE_ID || env.SITE_ID !== env.PILOT_SITE_ID ||
      env.CONTEXT !== "production" || env.BRANCH !== "staging/private-listers-9441" ||
      !/^https:\/\/[a-z0-9-]+\.netlify\.app$/.test(env.URL ?? "") ||
      env.NEXT_PUBLIC_SITE_URL !== env.URL ||
      env.NEXT_PUBLIC_SUPABASE_URL !== "https://ueqwzpuiuidihzhtbmvo.supabase.co" ||
      !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_") ||
      Object.keys(env).some(key => env[key] && /^(?:NEXT_PUBLIC_)?(?:STRIPE_|SMTP_|RESEND_|SENDGRID_|POSTMARK_|SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL|SUPABASE_DB_URL|GOOGLE_PLACES_API_KEY)/.test(key))) {
    throw new Error("Unexpected pilot site, branch, credential or build context");
  }
}
if (process.env.NETLIFY === "true") checkPilot(process.env);
