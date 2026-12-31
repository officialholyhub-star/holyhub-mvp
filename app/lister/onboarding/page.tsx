import { LISTER_FEE_NOTICE } from "@/lib/lister-fees";
import { PRIVATE_PILOT } from "@/lib/private-pilot";
import { SHOP_FIELDS, shopRequirements, shopDefaults, shopDraft } from "@/lib/shop-setup";
import { loadListerActivation } from "@/lib/lister-activation";
import { ListerActivationSummary } from "@/components/lister-activation";
import { ClearDraft } from "@/components/draft-form";
import Link from "next/link";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth/require-user";
import { firstProductStatus, onboardingCookie, onboardingStep } from "@/lib/lister-onboarding";
import { advanceOnboarding } from "./actions";
import { saveStorefront } from "@/app/lister/storefront/actions";
import { StorefrontForm } from "@/components/storefront-form";
import { getListerApplication } from "@/lib/lister-applications";
import styles from "@/components/lister-onboarding.module.css";
export default async function OnboardingPage() {
  const { user, supabase } = await requireRole("lister");
  const { data: shop, error } = await supabase.from("lister_storefronts").select(SHOP_FIELDS).eq("user_id", user.id).maybeSingle();
  if (error) return <section className={styles.shell}><h1>Your shop</h1><p role="alert">We couldn’t load your shop. Please refresh to try again.</p><Link href="/lister">Go to dashboard</Link></section>;
  const missing = shopRequirements(shop);
  const progress = await supabase.from("lister_progress").select("step,shop_revision,shop_base,shop_draft").eq("user_id", user.id).maybeSingle();
  if (progress.error) return <p role="alert">Couldn’t load setup progress. Refresh to try again.</p>;
  const legacy = (await cookies()).get(onboardingCookie(user.id))?.value;
  const savedStep = progress.data?.step ?? (legacy ? onboardingStep(legacy) : shop ? 3 : 1);
  const activation = await loadListerActivation(supabase, user.id);
  const status = !missing.length && !activation.ready ? await firstProductStatus(supabase, user.id) : null;
  if (!missing.length && (activation.ready || status === "returning")) {
    return <section className={styles.shell}>
      <h1>Your shop details are saved</h1>
      <ListerActivationSummary activation={activation} />
      <Link className="button button-primary" href="/lister">View shop checklist</Link>
      <Link className="button button-quiet" href="/lister/products">View products and drafts</Link>
    </section>;
  }
  const step = missing.length ? (!shop && savedStep === 1 ? 1 : 2) : Math.max(3, savedStep);
  const identitySaved = activation.identity.state === "complete" || activation.identity.state === "pending_review";
  const prefill = step === 2 ? await getListerApplication(supabase, user.id) : null;
  const reusedShop = shopDefaults(shop, prefill?.application);
  return <section className={styles.shell}>
    <p className="eyebrow">Your shop starts here · Step {step} of 6</p>
    <progress className={styles.progress} value={step - 1} max={6} aria-label={`${step - 1} of 6 steps complete`} />
    <p>Setup progress is separate from activation. You can prepare products while requirements are pending.</p>
    <ListerActivationSummary activation={activation} onboarding />
    <p>{LISTER_FEE_NOTICE}</p>
    <div className={styles.panel} key={step}>
    {step === 1 && <><h1>Welcome to HolyHub 💙</h1><p className="lead">Let’s get your shop ready.</p><p>You can be ready to start listing in just a few minutes.</p></>}
    {step === 2 && <><h1>Shop profile and delivery details</h1><p>Check your prefilled details and complete these requirements before continuing.</p><p>Still to save · {missing.join(", ")}.</p>{prefill?.error && <p role="alert">We couldn’t load your application. Refresh to try again.</p>}<StorefrontForm key={JSON.stringify([user.id, progress.data?.shop_revision, shop?.updated_at])} staleDraft={Boolean(progress.data?.shop_draft && progress.data.shop_base !== (shop?.updated_at ?? null))} action={saveStorefront} userId={user.id} storefront={reusedShop} onboarding
      revision={progress.data?.shop_revision ?? 0} updatedAt={shop?.updated_at ?? null}
      savedDraft={progress.data?.shop_draft ? shopDraft(progress.data.shop_draft, user.id, shop?.logo_url) : undefined} /></>}
    {step === 3 && <><ClearDraft draftKey={`hh-shop-draft-${user.id}`} /><p role="status">Shop saved</p><h1>Seller details</h1>{identitySaved
      ? <p>Your seller details are on file. Only edit them if something has changed.</p>
      : <><p>Check your seller details for HolyHub verification.</p><Link className="button button-primary" href="/lister/legal-details?onboarding=1">Review seller details →</Link></>} <Link href="/lister/returns-address">Choose your returns address</Link></>}
    {step === 4 && <><h1>Lister Terms</h1><p>{activation.terms.state === "waiting" ? "Final Lister Terms are under legal review. This step is waiting on HolyHub; you can continue preparing your shop and products." : activation.terms.state === "complete" ? "You have accepted the current version." : activation.terms.state === "error" ? "Terms status could not be loaded. Refresh before checking again." : "Check whether the final version is available for acceptance."}</p><Link className="button button-quiet" href="/lister/terms?onboarding=1">Check Lister Terms status →</Link></>}
    {step === 5 && (PRIVATE_PILOT
      ? <><h1>Payments are paused</h1><p>Your drafts and payment setup are saved. Stripe verification is required before trading.</p></>
      : <><h1>Payments</h1><Link href="/lister/stripe-connect?onboarding=1">Check Stripe verification</Link></>)}
    {step === 6 && <><h1>Prepare your products</h1><p>Have these handy. We’ll guide you through the rest.</p><p><Link href="/lister/products/bulk">Adding lots of products? Bulk upload with CSV →</Link></p><ul className={styles.list}>{['Product photos','Product name + description','Price','Sizes/variants if applicable','Stock quantity','Delivery information'].map((item,i)=><li key={item} style={{animationDelay:`${i*60}ms`}}><span className={styles.check} aria-hidden="true">{i+1}</span>{item}</li>)}</ul></>}
    <div className={styles.actions}>
    {step === 3 && <Link href="/lister/storefront">Edit shop details</Link>}
    {step > 3 && <form action={advanceOnboarding}><button className="button button-quiet" name="step" value={step-1}>Back</button></form>}
    {step !== 2 && <form action={advanceOnboarding}><input type="hidden" name="step" value={Math.min(step+1,6)} />{step === 6 && <input type="hidden" name="open_product" value="1" />}<button className="button button-primary">{step === 5 && PRIVATE_PILOT ? "Skip Stripe for now →" : "Continue →"}</button></form>}
    {step !== 2 && <form action={advanceOnboarding}><input type="hidden" name="step" value={step}/><input type="hidden" name="later" value="1"/><button className="button button-quiet">Finish later</button></form>}
    </div></div>
  </section>;
}
