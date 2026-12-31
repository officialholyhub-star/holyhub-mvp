import Link from "next/link";
import { activationLabel } from "@/components/lister-activation";
import type { ActivationGate, ListerActivation } from "@/lib/lister-activation";
import type { ListingProgress } from "@/components/listing-stage";
import { stripeConnectStatusLabel, type StripeConnectStatus } from "@/lib/stripe-connect";
import styles from "@/components/lister-onboarding.module.css";

type ChecklistState = "complete" | "pending" | "attention";

type ChecklistItem = {
  title: string;
  state: ChecklistState;
  status: string;
  detail: string;
  href: string;
  action: string;
};

function gateState(state: string): ChecklistState {
  if (state === "complete") return "complete";
  if (state === "error" || state === "pending_review" || state === "waiting") return "pending";
  return "attention";
}

function gateLabel(kind: "identity" | "dispatch" | "terms", gate: ActivationGate): string {
  const label = activationLabel(kind, gate);
  if (label) return label;
  if (gate.state !== "complete") return "Status unavailable";
  if (kind === "dispatch") return "Dispatch promise saved";
  if (kind === "terms") return "Current Terms accepted";
  return "Verified";
}

export function ListerSetupChecklist({
  shop,
  shopError,
  missing = [],
  activation,
  products,
  catalogueError,
  returnsStatus,
  stripeStatus = "not_started",
}: {
  shop: { business_name: string } | null;
  shopError: boolean;
  missing?: string[];
  activation: ListerActivation;
  products: ListingProgress[];
  catalogueError: boolean;
  returnsStatus?: "unknown" | "saved" | "missing";
  stripeStatus?: StripeConnectStatus;
}) {
  const identityState = gateState(activation.identity.state);
  const dispatchState = gateState(activation.dispatch.state);
  const termsState = gateState(activation.terms.state);
  const rejected = products.find(product => product.review_status === "rejected");
  const draft = products.find(product => product.review_status === "draft");
  const awaitingReview = products.some(product => product.review_status === "pending");
  const approved = products.find(product => product.review_status === "approved" && product.is_published);
  const hidden = products.find(product => product.review_status === "approved" && !product.is_published);
  const stripeItem: ChecklistItem = {
    title: "Set up payments with Stripe",
    state: stripeStatus === "ready" ? "complete" : stripeStatus === "under_review" ? "pending" : "attention",
    status: stripeConnectStatusLabel(stripeStatus),
    detail: stripeStatus === "under_review"
      ? "Stripe is reviewing the seller information. No resubmission is needed while review is in progress."
      : stripeStatus === "ready"
        ? "Stripe Express facts indicate payment setup readiness."
        : "Complete secure payment setup so your shop is ready when HolyHub launches.",
    href: "/lister/stripe-connect",
    action: stripeStatus === "ready" ? "View payment status" : "Set up payments",
  };

  let productItem: ChecklistItem;
  if (catalogueError) {
    productItem = { title: "Product listings", state: "pending", status: "Status unavailable", detail: "Refresh to check your saved products.", href: "/lister/products", action: "View products" };
  } else if (rejected) {
    productItem = { title: "Product listings", state: "attention", status: "Changes needed", detail: rejected.review_reason || "Review the feedback and update your product.", href: `/lister/products/${rejected.id}/edit`, action: "Edit product" };
  } else if (draft && returnsStatus) {
    productItem = { title: "Product listings", state: "complete", status: "Private draft saved", detail: "Only you and authorised reviewers can see this draft.", href: `/lister/products/${draft.id}/edit`, action: "Edit draft" };
  } else if (draft) {
    productItem = { title: "Product listings", state: "attention", status: "Draft to finish", detail: "Complete your product details before submitting it for review.", href: `/lister/products/${draft.id}/edit`, action: "Finish product" };
  } else if (awaitingReview) {
    productItem = { title: "Product listings", state: "pending", status: "Awaiting review", detail: "HolyHub is reviewing your submitted product. No resubmission is needed.", href: "/lister/products", action: "View products" };
  } else if (approved && activation.ready) {
    productItem = { title: "Product listings", state: "complete", status: "Approved and published", detail: "Your approved product is published in the marketplace.", href: "/lister/products", action: "View products" };
  } else if (approved) {
    productItem = { title: "Product listings", state: "pending", status: "Approved · activation needed", detail: "Your product is prepared; complete the activation requirements before it can be visible to customers.", href: "/lister/products", action: "View products" };
  } else if (hidden) {
    productItem = { title: "Product listings", state: "attention", status: "Visibility needs checking", detail: "Review the visibility settings for your approved product.", href: `/lister/products/${hidden.id}/edit`, action: "Review product" };
  } else {
    productItem = { title: "Product listings", state: "attention", status: "Not started", detail: "Add a product when your shop is ready.", href: "/lister/products/new", action: "Add a product" };
  }

  const items: ChecklistItem[] = [
    shopError
      ? { title: "Shop profile", state: "pending", status: "Status unavailable", detail: "Refresh to check your shop details.", href: "/lister/storefront", action: "Open shop settings" }
      : missing.length
        ? { title: "Shop profile", state: "attention", status: "Details needed", detail: "Complete your " + missing.join(", ") + ".", href: "/lister/onboarding", action: "Finish shop profile" }
      : shop
        ? { title: "Shop profile", state: "complete", status: "Complete", detail: `${shop.business_name} is saved.`, href: "/lister/storefront", action: "View shop settings" }
        : { title: "Shop profile", state: "attention", status: "Not started", detail: "Add your shop details and delivery settings.", href: "/lister/onboarding", action: "Set up your shop" },
    {
      title: "Seller details",
      state: identityState,
      status: gateLabel("identity", activation.identity),
      detail: identityState === "complete" ? "Your seller identity has been verified." : "Seller identity verification is required before customer sales can begin.",
      href: "/lister/legal-details",
      action: identityState === "complete" ? "View details" : "Review details",
    },
    {
      title: "Dispatch promise",
      state: dispatchState,
      status: gateLabel("dispatch", activation.dispatch),
      detail: dispatchState === "complete" ? "Your delivery timeframe is saved." : "Choose a valid dispatch timeframe for your shop.",
      href: "/lister/storefront",
      action: dispatchState === "complete" ? "View settings" : "Set dispatch",
    },
    {
      title: "Lister Terms",
      state: termsState,
      status: gateLabel("terms", activation.terms),
      detail: termsState === "complete" ? "The current reviewed version is accepted." : "Current Terms acceptance is required for customer sales.",
      href: "/lister/terms",
      action: termsState === "complete" ? "View Terms status" : "Check Terms",
    },
    returnsStatus ? {
      title: "Returns address",
      state: returnsStatus === "saved" ? "complete" : returnsStatus === "unknown" ? "pending" : "attention",
      status: returnsStatus === "saved" ? "Saved" : returnsStatus === "unknown" ? "Status unavailable" : "Choose an address",
      detail: "Reuse your business address or save a separate address for returns. Stripe can wait until later.",
      href: "/lister/returns-address",
      action: "Review returns address",
    } : stripeItem,
    productItem,
  ];
  const completeCount = items.filter(item => item.state === "complete").length;

  return (
    <section className={styles.checklist} aria-labelledby="setup-checklist-title">
      <div className={styles.checklistHeader}>
        <div>
          <p className="eyebrow">Your seller setup</p>
          <h2 id="setup-checklist-title">A clear path to getting started</h2>
        </div>
        <strong className={styles.checklistCount}>{completeCount} of {items.length} complete</strong>
      </div>
      <progress className={styles.progress} value={completeCount} max={items.length} aria-label={`${completeCount} of ${items.length} seller setup steps complete`} />
      <p className={styles.checklistNote}>Pending items are awaiting HolyHub review or a status refresh. Customer sales remain unavailable until seller activation and product review are complete.</p>
      <ol className={styles.checklistItems}>
        {items.map((item, index) => (
          <li key={item.title}>
            <Link className={styles.checklistLink} href={item.href}>
              <span className={styles.checklistNumber} aria-hidden="true">{item.state === "complete" ? "✓" : index + 1}</span>
              <span className={styles.checklistBody}>
                <span className={styles.checklistTitle}>{item.title}</span>
                <span className={styles.checklistDetail}>{item.detail}</span>
              </span>
              <span className={styles.checklistRight}>
                <span className={styles.checklistStatus} data-state={item.state}>{item.state === "attention" ? "Needs attention" : item.state === "complete" ? "Completed" : "Pending"} · {item.status}</span>
                <span className={styles.checklistAction}>{item.action} <span aria-hidden="true">→</span></span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
