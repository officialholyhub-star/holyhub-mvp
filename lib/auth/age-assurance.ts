import type { SupabaseClient } from "@supabase/supabase-js";

// Authorization comes from the protected profile, never editable auth metadata.
export function hasAdultConfirmation(profile: { account_status?: unknown; age_18_plus_confirmed_at?: unknown } | null) {
  return profile?.account_status === "active"
    && typeof profile.age_18_plus_confirmed_at === "string"
    && Number.isFinite(Date.parse(profile.age_18_plus_confirmed_at));
}

export async function isAdultConfirmed(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase.from("profiles")
    .select("account_status, age_18_plus_confirmed_at").eq("id", userId).maybeSingle();
  return !error && hasAdultConfirmation(data);
}
