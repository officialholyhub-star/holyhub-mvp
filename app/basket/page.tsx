import { BasketView } from "@/components/basket-view";
import { hasAdultConfirmation } from "@/lib/auth/age-assurance";
import { INVITATION_ONLY, PRIVATE_PILOT } from "@/lib/private-pilot";
import { createClient } from "@/lib/supabase/server";

export default async function BasketPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  if (PRIVATE_PILOT || INVITATION_ONLY) return <BasketView error={error} access="paused" />;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return <BasketView error={error} access="guest" />;
  const { data, error: failed } = await supabase.from("profiles")
    .select("full_name, account_status, age_18_plus_confirmed_at").eq("id", user.id).maybeSingle();
  if (failed || data?.account_status !== "active") return <BasketView access="unavailable" />;
  if (!hasAdultConfirmation(data)) return <BasketView error={error} access="confirm" />;
  return <BasketView key={user.id} error={error} access="delivery" owner={user.id} name={data.full_name ?? ""} />;
}
