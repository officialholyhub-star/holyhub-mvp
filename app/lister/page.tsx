import { loadListerActivation } from "@/lib/lister-activation";
import { ListerSetupChecklist } from "@/components/lister-setup-checklist";
import { ListingStage } from "@/components/listing-stage";
import { HolyHubIcon } from "@/components/holyhub-icon";
import Link from "next/link";
import { requireRole } from "@/lib/auth/require-user";
import { getSellerFulfilmentSummary } from "@/lib/fulfilment-summary";
import { readAllRows } from "@/lib/read-all-rows";
import styles from "@/components/lister-onboarding.module.css";
import { loadSellerStripeMapping } from "@/lib/stripe-connect-server";
import { stripeConnectStatusLabel, type StripeConnectStatus } from "@/lib/stripe-connect";
export const dynamic = "force-dynamic";
export default async function ListerDashboardPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const params = await searchParams;
  const { supabase, user } = await requireRole("lister");
  const [summary, shopResult, catalogue, sales, activation, stripeMapping, returns] = await Promise.all([
    getSellerFulfilmentSummary(supabase, user.id),
    supabase.from("lister_storefronts").select("business_name").eq("user_id", user.id).maybeSingle(),
    readAllRows(offset => supabase.from("products").select("id, name, review_status, is_published, review_reason").eq("lister_user_id", user.id).order("id").range(offset, offset + 999)),
    supabase.from("seller_orders").select("id", { count: "exact", head: true }).eq("seller_user_id", user.id),
    loadListerActivation(supabase, user.id),
    loadSellerStripeMapping(user.id).catch(() => null),
    supabase.from("lister_returns_addresses").select("use_business").eq("user_id", user.id).maybeSingle(),
  ]);
  const stripeStatus: StripeConnectStatus = stripeMapping?.connect_status ?? "not_started";
  const products = catalogue.data ?? [];
  const live = activation.ready ? products.filter(product => product.review_status === "approved" && product.is_published).length : 0;
  const pending = products.filter(product => product.review_status === "pending").length;
  const hour = new Date().getUTCHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return <section className={styles.shell}>
    {(shopResult.error || catalogue.error) && <p role="alert" className="notice notice-error">Some shop setup details could not be loaded. Refresh to check your progress.</p>}
    {params?.error && <p role="alert" className="notice notice-error">{params.error}</p>}
    {params?.message && <p role="status" className="notice notice-success">{params.message}</p>}
    <section className={styles.welcomeHero} aria-labelledby="lister-space-welcome">
      <div>
        <p className="eyebrow">Your HolyHub Lister Space</p>
        <h1 id="lister-space-welcome">{shopResult.data?.business_name ? `${greeting}, ${shopResult.data.business_name}` : "Welcome to your HolyHub Lister Space"}</h1>
        <p className="lead">Make a little room for your next big idea. Your shop setup, products and orders are all here when you need them.</p>
        <div className={styles.welcomeHeroActions}>
          {!shopResult.error && <Link className="button button-primary" href="/lister/onboarding">Continue shop setup</Link>}
          {!catalogue.error && <Link className="button button-quiet" href={products.length ? "/lister/products" : "/lister/products/new"}>{products.length ? "View products" : "Add your first product"}</Link>}
        </div>
      </div>
      <aside className={styles.welcomeHeroAside}>
        <span>A thoughtful start</span>
        <strong>Build your shop one step at a time.</strong>
        <p>Prepare your storefront and products while HolyHub reviews the steps that need attention.</p>
      </aside>
    </section>
    {stripeStatus !== "ready" && <aside className={styles.paymentReminder} aria-labelledby="stripe-payment-reminder">
      <div>
        <p className="eyebrow">Payments</p>
        <h2 id="stripe-payment-reminder">Set up payments with Stripe</h2>
        <p>Stripe can wait until after the private pilot.</p>
      </div>
      <div>
        <strong>{stripeConnectStatusLabel(stripeStatus)}</strong>
        <Link className="button button-primary" href="/lister/stripe-connect">
          {stripeStatus === "under_review" ? "View review status" : stripeStatus === "needs_attention" ? "Resolve setup needs" : "Set up payments"}
        </Link>
      </div>
    </aside>}
    <ListerSetupChecklist returnsStatus={returns.error ? "unknown" : returns.data ? "saved" : "missing"} shop={shopResult.data} shopError={Boolean(shopResult.error)} activation={activation} products={products} catalogueError={Boolean(catalogue.error)} stripeStatus={stripeStatus} />
    {!catalogue.error && !shopResult.error && shopResult.data && <ListingStage products={products} publiclyAvailable={activation.ready} />}
    <div className={styles.actions}><Link className="button button-primary" href="/lister/products/new">+ Add product</Link><Link className="button button-quiet" href="/lister/orders">Orders to fulfil</Link><Link className="button button-quiet" href="/lister/storefront"><HolyHubIcon name="settings" className="storefront-settings-icon" />Storefront settings</Link><Link className="button button-quiet" href="/lister/legal-details">Seller legal details</Link><Link className="button button-quiet" href="/lister/terms">Lister Terms</Link></div>
    <div className={styles.grid}>
      <Link className={styles.tile} href="/lister/products"><strong>Products</strong><p>{catalogue.error ? "Product counts unavailable. Refresh to try again." : `${live} live · ${pending} awaiting review`}</p></Link>
      <Link className={styles.tile} href="/lister/orders"><strong>Orders to fulfil</strong><p>{summary ? `${summary.toFulfil} need preparing or dispatch` : "Order counts unavailable. Refresh to try again."}</p></Link>
      <Link className={styles.tile} href="/lister/orders"><strong>Sales</strong><p>{sales.error || sales.count == null ? "Sales count unavailable. Refresh to try again." : `${sales.count} orders received`}</p></Link>
      <Link className={styles.tile} href="/lister/storefront"><strong>Shop</strong><p>{shopResult.error ? "Shop details unavailable. Refresh to try again." : shopResult.data?.business_name || "Set up your shop"}</p></Link>
    </div>
    <div className={styles.actions}><Link href="/lister/products/bulk">Bulk upload products</Link><Link href="/account">Your account</Link>{!shopResult.error && shopResult.data && <Link href={`/lister/storefront/${user.id}`}>View shop</Link>}</div>
  </section>;
}
