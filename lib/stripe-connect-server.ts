import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  assertSafeStripeAccountMapping,
  classifyStripeConnectStatus,
  type StripeConnectStatus,
  type StripeConnectAccountFacts,
  type StripeConnectStatusResult,
} from "@/lib/stripe-connect";

export type SellerStripeMapping = {
  seller_user_id: string;
  stripe_account_id: string | null;
  connect_status: StripeConnectStatus;
  connect_status_data: Record<string, unknown>;
  connect_status_updated_at: string | null;
  connect_onboarding_started_at: string | null;
};

export async function loadSellerStripeMapping(sellerUserId: string): Promise<SellerStripeMapping | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("seller_stripe_connect_accounts")
    .select("seller_user_id, stripe_account_id, connect_status, connect_status_data, connect_status_updated_at, connect_onboarding_started_at")
    .eq("seller_user_id", sellerUserId)
    .maybeSingle();
  if (error) throw error;
  return data as SellerStripeMapping | null;
}

export async function loadSellerStripeMappingWithClient(
  admin: SupabaseClient,
  sellerUserId: string,
): Promise<SellerStripeMapping | null> {
  const { data, error } = await admin
    .from("seller_stripe_connect_accounts")
    .select("seller_user_id, stripe_account_id, connect_status, connect_status_data, connect_status_updated_at, connect_onboarding_started_at")
    .eq("seller_user_id", sellerUserId)
    .maybeSingle();
  if (error) throw error;
  return data as SellerStripeMapping | null;
}

export function statusIsFresh(mapping: SellerStripeMapping | null, now = Date.now()) {
  if (!mapping?.connect_status_updated_at) return false;
  const updated = Date.parse(mapping.connect_status_updated_at);
  return Number.isFinite(updated) && now - updated < 15 * 60 * 1000;
}

export function classifyAndSaveFacts(
  account: StripeConnectAccountFacts | null,
  legalCountry?: string | null,
): StripeConnectStatusResult {
  return classifyStripeConnectStatus(account, legalCountryToStripeCountry(legalCountry));
}

export async function reconcileSellerStripeMapping(
  admin: SupabaseClient,
  sellerUserId: string,
  account: StripeConnectAccountFacts,
  legalCountry?: string | null,
) {
  const existing = await loadSellerStripeMappingWithClient(admin, sellerUserId);
  assertSafeStripeAccountMapping(existing, sellerUserId, account.id);
  const result = classifyAndSaveFacts(account, legalCountry);
  const now = new Date().toISOString();
  const values = {
    seller_user_id: sellerUserId,
    stripe_account_id: account.id,
    connect_status: result.status,
    connect_status_data: result.data,
    connect_status_updated_at: now,
  };
  const { error } = await admin
    .from("seller_stripe_connect_accounts")
    .upsert(values, { onConflict: "seller_user_id" });
  if (error) throw error;
  return result;
}

export function legalCountryToStripeCountry(country: string | null | undefined) {
  const normalized = (country ?? "").trim().toLowerCase();
  const map: Record<string, string> = {
    uk: "GB", gb: "GB", "united kingdom": "GB", "great britain": "GB",
  };
  if (/^[a-z]{2}$/i.test(normalized)) return normalized.toUpperCase();
  return map[normalized] ?? null;
}

export function approvedStripeCountries() {
  const configured = process.env.HOLYHUB_STRIPE_EXPRESS_COUNTRIES?.trim();
  return new Set((configured ? configured.split(",") : ["GB"])
    .map(value => value.trim().toUpperCase())
    .filter(value => /^[A-Z]{2}$/.test(value)));
}

export function stripeConnectWebhookAccountId(event: {
  type: string;
  account?: string;
  data: { object: { id?: string; account?: string } };
}) {
  if (event.type === "account.application.deauthorized") {
    const accountId = event.account?.trim();
    if (!accountId?.startsWith("acct_")) return null;
    return accountId;
  }
  if (event.type === "account.updated") {
    const accountId = event.data.object.id?.trim();
    if (!accountId?.startsWith("acct_")) return null;
    if (event.account && event.account !== accountId) return null;
    return accountId;
  }
  return null;
}
