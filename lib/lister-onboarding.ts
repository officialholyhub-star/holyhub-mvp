import type { SupabaseClient } from "@supabase/supabase-js";

export function onboardingCookie(userId: string) { return `hh-setup-${userId}`; }
export function onboardingStep(value?: string) {
  const step = Number(value?.split(':')[0]);
  return Number.isInteger(step) && step >= 1 && step <= 6 ? step : 1;
}
export function hasSubmittedProduct(products: { review_status: string }[]) {
  return products.some(product => ['pending', 'approved', 'rejected'].includes(product.review_status));
}

// A private draft is product experience, never a submission or an activation grant.
// The usage ledger also remembers submissions after archival or deletion.
export async function firstProductStatus(supabase: SupabaseClient, userId: string) {
  const [products, usage] = await Promise.all([
    supabase.from("products").select("id", { count: "exact", head: true }).eq("lister_user_id", userId),
    supabase.from("listing_usage").select("product_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (products.count || usage.count) return "returning";
  if (products.error || usage.error || products.count == null || usage.count == null) return "unknown";
  return "first";
}
