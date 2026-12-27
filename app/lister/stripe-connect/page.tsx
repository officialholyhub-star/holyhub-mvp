import Link from "next/link";
import { requireRole } from "@/lib/auth/require-user";
import { SELLER_LEGAL_FIELDS, type SellerLegalProfile } from "@/lib/seller-legal";
import { loadSellerStripeMapping, statusIsFresh } from "@/lib/stripe-connect-server";
import { stripeConnectNextAction, stripeConnectStatusLabel, type StripeConnectStatus } from "@/lib/stripe-connect";
import { createStripeAccountLink, refreshStripeConnect, startStripeConnect } from "./actions";
import { getStripe } from "@/lib/stripe";
import { reconcileSellerStripeMapping } from "@/lib/stripe-connect-server";
import styles from "@/components/lister-onboarding.module.css";

export const dynamic = "force-dynamic";

export default async function StripeConnectPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string; refreshed?: string; return?: string; refresh?: string; onboarding?: string }> }) {
  const params = await searchParams;
  const { supabase, user } = await requireRole("lister");
  const [mappingResult, legalResult] = await Promise.all([
    loadSellerStripeMapping(user.id).then(mapping => ({ mapping, failed: false })).catch(() => ({ mapping: null, failed: true })),
    supabase.from("seller_legal_profiles").select(SELLER_LEGAL_FIELDS).eq("user_id", user.id).maybeSingle(),
  ]);
  let { mapping } = mappingResult;
  const legal = legalResult.data as SellerLegalProfile | null;
  let available = !mappingResult.failed && !legalResult.error && !params.error;
  if (mapping?.stripe_account_id && (params.return === "1" || params.refresh === "1")) {
    try {
      const account = await getStripe().accounts.retrieve(mapping.stripe_account_id);
      const { createAdminClient } = await import("@/lib/supabase/admin");
      await reconcileSellerStripeMapping(createAdminClient(), user.id, account, legal?.country);
      const reloaded = await loadSellerStripeMapping(user.id);
      if (reloaded) mapping = reloaded;
    } catch {
      available = false;
    }
  }
  const status: StripeConnectStatus = mapping?.connect_status ?? "not_started";
  const countryMismatch = mapping?.connect_status_data.country_mismatch === true;
  const underReview = status === "under_review";
  const needsAttention = status === "needs_attention";
  const fresh = statusIsFresh(mapping);

  return (
    <section className={styles.shell}>
      <p className="eyebrow">Secure payment setup</p>
      <h1>Set up payments with Stripe</h1>
      <p className="lead">Complete your secure Stripe Express setup so your shop is ready when HolyHub launches.</p>
      {params.error && <p className="notice notice-error" role="alert">{params.error}</p>}
      {params.refreshed === "1" && <p className="notice notice-success" role="status">Stripe status refreshed. Redirect completion does not itself confirm verification.</p>}
      {(params.return === "1" || params.refresh === "1") && <p className="notice notice-info" role="status">Stripe has returned you to HolyHub. Use Refresh status to check the latest server-verified account facts.</p>}
      <div className={styles.banner}>
        <p><strong>Status:</strong> {available ? stripeConnectStatusLabel(status) : "Status temporarily unavailable"}</p>
        {underReview && <p>Stripe is reviewing the information. HolyHub will not repeatedly ask you to resubmit while the review is in progress.</p>}
        {countryMismatch && <p>The seller country and Stripe account country do not match. This setup is held for HolyHub review.</p>}
        {needsAttention && <p>Stripe needs more information or a correction. Complete the next account requirement in secure Stripe onboarding.</p>}
        {!available && <p>Stripe status could not be confirmed right now. This is a temporary availability issue, not a verification failure.</p>}
        {!fresh && !params.refreshed && mapping && <p className="muted-small">The saved status may be older than 15 minutes. Refresh to check the latest facts.</p>}
      </div>
      <div className={styles.actions}>
        {!mappingResult.failed && !mapping?.stripe_account_id && <form action={startStripeConnect}><button className="button button-primary" type="submit">{mapping ? "Retry payment setup" : "Set up payments"}</button></form>}
        {mapping?.stripe_account_id && <form action={createStripeAccountLink}><button className="button button-primary" type="submit">Continue in Stripe</button></form>}
        {mapping?.stripe_account_id && <form action={refreshStripeConnect}><button className="button button-quiet" type="submit">Refresh status</button></form>}
      </div>
      <p className="muted-small">{status === "ready" ? "Stripe facts indicate readiness. " : ""}{stripeConnectNextAction(status)}. This setup is separate from live customer payments and does not activate sales.</p>
      <div className={styles.actions}>
        {params.onboarding === "1" && <Link className="button button-quiet" href="/lister/onboarding">Return to onboarding</Link>}
        <Link className="button button-quiet" href="/lister">Back to seller dashboard</Link>
        <Link className="button button-quiet" href="/lister/products">Prepare products</Link>
      </div>
    </section>
  );
}
