export type StripeConnectStatus =
  | "not_started"
  | "incomplete"
  | "under_review"
  | "needs_attention"
  | "ready";

export type StripeConnectAccountFacts = {
  id: string;
  country?: string | null;
  details_submitted?: boolean | null;
  charges_enabled?: boolean | null;
  payouts_enabled?: boolean | null;
  deleted?: boolean | void;
  requirements?: {
    currently_due?: string[] | null;
    past_due?: string[] | null;
    pending_verification?: string[] | null;
    disabled_reason?: string | null;
  } | null;
  capabilities?: {
    transfers?: string | null;
  } | null;
};

export type StripeConnectStatusResult = {
  status: StripeConnectStatus;
  available: boolean;
  data: {
    country?: string;
    details_submitted?: boolean;
    charges_enabled?: boolean;
    payouts_enabled?: boolean;
    transfers?: "active" | "inactive" | "pending" | "other";
    requirements_due?: boolean;
    country_mismatch?: boolean;
  };
};

export function classifyStripeConnectStatus(
  account: StripeConnectAccountFacts | null,
  legalCountry?: string | null,
): StripeConnectStatusResult {
  if (!account) {
    return { status: "not_started", available: true, data: {} };
  }

  if (
    account.deleted
    || account.details_submitted == null
    || account.charges_enabled == null
    || account.payouts_enabled == null
  ) {
    return { status: "needs_attention", available: false, data: {} };
  }

  const country = account.country?.trim().toUpperCase() || undefined;
  const legal = legalCountry?.trim().toUpperCase() || undefined;
  const countryMismatch = Boolean(country && legal && country !== legal);
  const currentlyDue = account.requirements?.currently_due ?? [];
  const pastDue = account.requirements?.past_due ?? [];
  const pendingVerification = account.requirements?.pending_verification ?? [];
  const disabledReason = account.requirements?.disabled_reason ?? "";
  const transferCapability = account.capabilities?.transfers ?? null;
  const transferState: "active" | "inactive" | "pending" | "other" =
    transferCapability === "active"
      ? "active"
      : transferCapability === "inactive"
        ? "inactive"
        : transferCapability === "pending"
          ? "pending"
          : transferCapability
            ? "other"
            : "pending";

  const data: StripeConnectStatusResult["data"] = {
    ...(country ? { country } : {}),
    details_submitted: account.details_submitted,
    charges_enabled: account.charges_enabled,
    payouts_enabled: account.payouts_enabled,
    transfers: transferState,
    requirements_due: currentlyDue.length > 0 || pastDue.length > 0,
    ...(countryMismatch ? { country_mismatch: true } : {}),
  };

  if (countryMismatch) {
    return { status: "under_review", available: true, data };
  }
  if (currentlyDue.length > 0 || pastDue.length > 0) {
    return { status: "needs_attention", available: true, data };
  }
  if (
    pendingVerification.length > 0
    || /under_review|pending|verification/i.test(disabledReason)
  ) {
    return { status: "under_review", available: true, data };
  }
  if (!account.details_submitted) {
    return { status: "incomplete", available: true, data };
  }
  if (transferCapability !== "active" || !account.charges_enabled || !account.payouts_enabled) {
    return { status: "incomplete", available: true, data };
  }
  return { status: "ready", available: true, data };
}

export function assertSafeStripeAccountMapping(
  existing: { seller_user_id: string; stripe_account_id: string | null } | null,
  accountOwnerId: string,
  accountId: string,
) {
  if (!accountId.startsWith("acct_")) throw new Error("Invalid Stripe account mapping.");
  if (existing?.seller_user_id && existing.seller_user_id !== accountOwnerId) {
    throw new Error("This Stripe account cannot be reassigned.");
  }
  if (existing?.stripe_account_id && existing.stripe_account_id !== accountId) {
    throw new Error("This Stripe account cannot be reassigned.");
  }
}

export function stripeConnectStatusLabel(status: StripeConnectStatus) {
  switch (status) {
    case "not_started": return "Not started";
    case "incomplete": return "Incomplete";
    case "under_review": return "Under review";
    case "needs_attention": return "Needs attention";
    case "ready": return "Ready";
  }
}

export function stripeConnectNextAction(status: StripeConnectStatus) {
  switch (status) {
    case "not_started": return "Set up payments";
    case "incomplete": return "Continue setup";
    case "under_review": return "View review status";
    case "needs_attention": return "Resolve setup needs";
    case "ready": return "View payment status";
  }
}

export function aggregateStripeConnectStatuses(
  rows: Array<{ connect_status: string | null }>,
) {
  const counts: Record<StripeConnectStatus, number> = {
    not_started: 0,
    incomplete: 0,
    under_review: 0,
    needs_attention: 0,
    ready: 0,
  };
  for (const row of rows) {
    if (row.connect_status && row.connect_status in counts) {
      counts[row.connect_status as StripeConnectStatus] += 1;
    } else {
      counts.not_started += 1;
    }
  }
  return counts;
}
