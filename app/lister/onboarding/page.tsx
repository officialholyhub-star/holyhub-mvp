import { loadListerActivation } from "@/lib/lister-activation";
import { ListerActivationSummary } from "@/components/lister-activation";
import { ClearDraft } from "@/components/draft-form";
import Link from "next/link";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth/require-user";
import { onboardingCookie, onboardingStep } from "@/lib/lister-onboarding";
import { advanceOnboarding } from "./actions";
import { saveStorefront } from "@/app/lister/storefront/actions";
import { StorefrontForm } from "@/components/storefront-form";
import { getListerApplication } from "@/lib/lister-applications";
import { loadSellerStripeMapping } from "@/lib/stripe-connect-server";
import { stripeConnectStatusLabel, type StripeConnectStatus } from "@/lib/stripe-connect";
import styles from "@/components/lister-onboarding.module.css";
export default async function OnboardingPage() {
  const { user, supabase } = await requireRole("lister");
  const { data: shop, error } = await supabase.from("lister_storefronts").select("business_name, description, category_type, website_url, instagram_url, logo_url, delivery_option, delivery_charge, dispatch_window, dispatch_custom_timeframe").eq("user_id", user.id).maybeSingle();
  if (error) return <section className={styles.shell}><h1>Your shop</h1><p role="alert">We couldn’t load your shop. Please refresh to try again.</p><Link href="/lister">Go to dashboard</Link></section>;
  const applicationResult = await getListerApplication(supabase, user.id);
  const application = applicationResult.application;
  const reusedShop = shop ?? (application ? {
    business_name: application.business_name,
    description: application.description,
    category_type: application.category_type,
    website_url: /^https?:\/\//i.test(application.website_or_social) ? application.website_or_social : null,
    instagram_url: /^https:\/\/(www\.)?instagram\.com\//i.test(application.website_or_social) ? application.website_or_social : null,
    logo_url: null,
    delivery_option: "free",
    delivery_charge: 0,
    dispatch_window: null,
    dispatch_custom_timeframe: null,
  } : null);
  const savedStep = onboardingStep((await cookies()).get(onboardingCookie(user.id))?.value);
  const activation = await loadListerActivation(supabase, user.id);
  const step = !shop && savedStep > 2 ? 2 : savedStep;
  let stripeStatus: StripeConnectStatus = "not_started";
  let stripeStatusUnavailable = false;
  try {
    const mapping = await loadSellerStripeMapping(user.id);
    stripeStatus = mapping?.connect_status ?? "not_started";
  } catch (error) {
    console.error("Unable to load seller Stripe Connect status", error);
    stripeStatusUnavailable = true;
  }
  return <section className={styles.shell}>
    <p className="eyebrow">Your shop starts here · Step {step} of 6</p>
    <progress className={styles.progress} value={step - 1} max={6} aria-label={`${step - 1} of 6 steps complete`} />
    <p>Setup progress is separate from activation. You can prepare products while requirements are pending.</p>
    <ListerActivationSummary activation={activation} onboarding />
    <div className={styles.panel} key={step}>
    {step === 1 && <><h1>Welcome to HolyHub 💙</h1><p className="lead">Let’s get your shop ready.</p><p>You can be ready to start listing in just a few minutes.</p></>}
    {step === 2 && <><h1>Shop profile and delivery details</h1><p>A few details to help customers get to know you. We’ve reused your approved application details where available.</p><StorefrontForm action={saveStorefront} userId={user.id} storefront={reusedShop} onboarding /></>}
    {step === 3 && <><ClearDraft draftKey={`hh-shop-draft-${user.id}`} /><p role="status">Shop saved</p><h1>Seller details</h1><p>Submit your seller details for HolyHub verification. You can continue preparing while review is pending.</p><Link className="button button-primary" href="/lister/legal-details?onboarding=1">Review seller details →</Link> <Link href="/lister/returns-address">Choose your returns address</Link></>}
    {step === 4 && <><h1>Lister Terms</h1><p>{activation.terms.state === "waiting" ? "Final Lister Terms are under legal review. This step is waiting on HolyHub; you can continue preparing your shop and products." : activation.terms.state === "complete" ? "You have accepted the current version." : activation.terms.state === "error" ? "Terms status could not be loaded. Refresh before checking again." : "A current version is available for you to read and accept."}</p><Link className="button button-quiet" href="/lister/terms?onboarding=1">Check Lister Terms status →</Link></>}
    {step === 5 && <><h1>Set up payments with Stripe</h1><p>You can set up Stripe later. Continue to prepare private drafts without a payment account.</p><p><strong>Status:</strong> {stripeStatusUnavailable ? "Temporarily unavailable. Refresh to try again." : stripeConnectStatusLabel(stripeStatus)}</p><Link className="button button-primary" href="/lister/stripe-connect?onboarding=1">View payment setup options →</Link></>}
    {step === 6 && <><h1>Prepare your products</h1><p>Have these handy. We’ll guide you through the rest.</p><p><Link href="/lister/products/bulk">Adding lots of products? Bulk upload with CSV →</Link></p><ul className={styles.list}>{['Product photos','Product name + description','Price','Sizes/variants if applicable','Stock quantity','Delivery information'].map((item,i)=><li key={item} style={{animationDelay:`${i*60}ms`}}><span className={styles.check} aria-hidden="true">{i+1}</span>{item}</li>)}</ul></>}
    <div className={styles.actions}>
    {step > 2 && <form action={advanceOnboarding}><button className="button button-quiet" name="step" value={step-1}>Back</button></form>}
    {step !== 2 && <form action={advanceOnboarding}><input type="hidden" name="step" value={Math.min(step+1,6)} />{step === 6 && <input type="hidden" name="open_product" value="1" />}<button className="button button-primary">{step === 5 ? "Skip Stripe for now →" : "Continue →"}</button></form>}
    {step !== 2 && <form action={advanceOnboarding}><input type="hidden" name="step" value={step}/><input type="hidden" name="later" value="1"/><button className="button button-quiet">Finish later</button></form>}
    </div></div>
  </section>;
}
