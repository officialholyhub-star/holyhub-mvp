"use server";

import { PRIVATE_PILOT } from "@/lib/private-pilot";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireRole } from "@/lib/auth/require-user";
import { checkoutOrigin } from "@/lib/checkout-origin";
import { getStripe } from "@/lib/stripe";
import { classifyStripeConnectStatus } from "@/lib/stripe-connect";
import { createAdminClient } from "@/lib/supabase/admin";
import { SELLER_LEGAL_FIELDS, type SellerLegalProfile } from "@/lib/seller-legal";
import {
  approvedStripeCountries,
  legalCountryToStripeCountry,
  loadSellerStripeMappingWithClient,
  reconcileSellerStripeMapping,
} from "@/lib/stripe-connect-server";

async function sellerCountry(supabase: Awaited<ReturnType<typeof requireRole>>["supabase"], sellerUserId: string) {
  const { data, error } = await supabase
    .from("seller_legal_profiles")
    .select(SELLER_LEGAL_FIELDS)
    .eq("user_id", sellerUserId)
    .maybeSingle();
  if (error) throw error;
  return data as SellerLegalProfile | null;
}

export async function startStripeConnect() {
  if (PRIVATE_PILOT) redirect("/account");
  const { supabase, user } = await requireRole("lister");
  const admin = createAdminClient();
  try {
    const existing = await loadSellerStripeMappingWithClient(admin, user.id);
    if (existing?.stripe_account_id) {
      revalidatePath("/lister/stripe-connect");
      redirect("/lister/stripe-connect");
    }
    const legal = await sellerCountry(supabase, user.id);
    if (!legal || legal.verification_status !== "verified") {
      redirect("/lister/stripe-connect?error=Verify%20your%20seller%20legal%20details%20and%20country%20before%20starting%20Stripe.");
    }
    const countryCode = legalCountryToStripeCountry(legal?.country);
    if (!countryCode) redirect("/lister/stripe-connect?error=We%20couldn%E2%80%99t%20confirm%20your%20verified%20seller%20country.%20Please%20check%20your%20seller%20details.");
    if (!approvedStripeCountries().has(countryCode)) {
      redirect("/lister/stripe-connect?error=Stripe%20Express%20is%20held%20for%20HolyHub%20review%20for%20your%20seller%20country.");
    }
    let reservation = existing;
    if (!reservation) {
      const now = new Date().toISOString();
      const reserved = await admin.from("seller_stripe_connect_accounts").insert({
        seller_user_id: user.id,
        stripe_account_id: null,
        connect_status: "incomplete",
        connect_status_data: { setup_key: randomUUID(), country: countryCode },
        connect_status_updated_at: now,
        connect_onboarding_started_at: now,
        created_at: now,
        updated_at: now,
      }).select("seller_user_id, stripe_account_id, connect_status, connect_status_data, connect_status_updated_at, connect_onboarding_started_at").maybeSingle();
      if (reserved.error?.code === "23505") redirect("/lister/stripe-connect");
      if (reserved.error || !reserved.data) throw reserved.error ?? new Error("Setup reservation failed.");
      reservation = reserved.data;
    }

    const { setup_key: setupKey, country } = reservation.connect_status_data;
    const started = reservation.connect_onboarding_started_at;
    const age = Date.now() - Date.parse(started ?? "");
    // Stripe may remove idempotency keys after 24 hours. Older reservations
    // and reservations created before the key was stored need manual review.
    if (typeof setupKey !== "string" || country !== countryCode || !Number.isFinite(age) || age >= 23 * 60 * 60 * 1000) {
      redirect("/lister/stripe-connect?error=Please%20contact%20HolyHub%20to%20review%20your%20existing%20payment%20setup.");
    }
    const account = await getStripe().accounts.create({
      type: "express",
      country: countryCode,
    }, { idempotencyKey: setupKey });
    const status = classifyStripeConnectStatus(account, countryCode);
    const updatedAt = new Date().toISOString();
    const { data: claimed, error } = await admin
      .from("seller_stripe_connect_accounts")
      .update({
        stripe_account_id: account.id,
        connect_status: status.status,
        connect_status_data: status.data,
        connect_status_updated_at: updatedAt,
        updated_at: updatedAt,
      })
      .eq("seller_user_id", user.id)
      .is("stripe_account_id", null)
      .eq("connect_onboarding_started_at", started)
      .select("seller_user_id")
      .maybeSingle();
    if (error) throw error;
    if (!claimed) {
      const current = await loadSellerStripeMappingWithClient(admin, user.id);
      if (current?.stripe_account_id !== account.id) throw new Error("Setup account mapping was reassigned.");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("NEXT_REDIRECT") || message.includes("/lister/stripe-connect")) throw error;
    console.error("Stripe Connect account setup failed", { sellerUserId: user.id });
    redirect("/lister/stripe-connect?error=Payment%20setup%20couldn%E2%80%99t%20start%20right%20now.%20Please%20try%20again.");
  }
  revalidatePath("/lister/stripe-connect");
  redirect("/lister/stripe-connect");
}

export async function refreshStripeConnect() {
  if (PRIVATE_PILOT) redirect("/account");
  const { supabase, user } = await requireRole("lister");
  const admin = createAdminClient();
  try {
    const mapping = await loadSellerStripeMappingWithClient(admin, user.id);
    if (!mapping?.stripe_account_id) {
      revalidatePath("/lister/stripe-connect");
      redirect("/lister/stripe-connect");
    }
    const legal = await sellerCountry(supabase, user.id);
    const account = await getStripe().accounts.retrieve(mapping.stripe_account_id);
    await reconcileSellerStripeMapping(admin, user.id, account, legal?.country);
  } catch (error) {
    if (error instanceof Error
      && (error.message.startsWith("NEXT_REDIRECT") || error.message.includes("/lister/stripe-connect"))) {
      throw error;
    }
    console.error("Stripe Connect status refresh failed", { sellerUserId: user.id });
    redirect("/lister/stripe-connect?error=Stripe%20status%20is%20temporarily%20unavailable.%20No%20verification%20failure%20has%20been%20confirmed.");
  }
  revalidatePath("/lister/stripe-connect");
  redirect("/lister/stripe-connect?refreshed=1");
}

export async function createStripeAccountLink() {
  if (PRIVATE_PILOT) redirect("/account");
  const { user } = await requireRole("lister");
  const admin = createAdminClient();
  try {
    const mapping = await loadSellerStripeMappingWithClient(admin, user.id);
    if (!mapping?.stripe_account_id) redirect("/lister/stripe-connect?error=Start%20secure%20payment%20setup%20before%20opening%20Stripe.");
    const siteUrl = checkoutOrigin(await headers());
    const link = await getStripe().accountLinks.create({
      account: mapping.stripe_account_id,
      type: "account_onboarding",
      refresh_url: `${siteUrl}/lister/stripe-connect?refresh=1`,
      return_url: `${siteUrl}/lister/stripe-connect?return=1`,
    });
    redirect(link.url);
  } catch (error) {
    if (error instanceof Error
      && (error.message.startsWith("NEXT_REDIRECT") || error.message.includes("/lister/stripe-connect"))) {
      throw error;
    }
    console.error("Stripe Account Link creation failed", { sellerUserId: user.id });
    redirect("/lister/stripe-connect?error=Stripe%20couldn%E2%80%99t%20open%20right%20now.%20Please%20try%20again.");
  }
}
