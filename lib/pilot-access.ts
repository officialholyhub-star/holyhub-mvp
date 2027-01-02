import type { SupabaseClient } from "@supabase/supabase-js";

export const stageRef = process.env.NEXT_PUBLIC_PILOT_PROJECT_REF;

// This branch has no production fallback. Only public configuration goes in browser code.
export function stagingConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!stageRef || !/^[a-z0-9]{20}$/.test(stageRef) || url !== "https://" + stageRef + ".supabase.co" || !key?.startsWith("sb_publishable_")) {
    throw new Error("Invalid pilot project configuration");
  }
  return { url, key };
}

export async function invited(client: SupabaseClient) {
  try {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user?.id || data.user.is_anonymous) return false;
    const check = await client.rpc("pilot_invited");
    return !check.error && check.data === true;
  } catch {
    return false;
  }
}

export function pilotRoute(path: string) {
  if (path === "/pilot-login" || path === "/pilot-access") return "login";
  if (/^\/(?:_next\/image|auth\/(?!mfa(?:\/|$))|checkout\b|admin\/payments\b|lister\/(?:orders|stripe-connect)\b|api\/stripe\b)/i.test(path)) return "disabled";
  return "private";
}
