import { ClearDraft, DraftForm } from "@/components/draft-form";
import Link from "next/link";
import { requireRole } from "@/lib/auth/require-user";
import { addressFields } from "@/lib/returns-address";
import { saveReturnsAddress } from "./actions";

export const dynamic = "force-dynamic";

export default async function ReturnsAddressPage({ searchParams }: {
  searchParams: Promise<{ saved?: string; invalid?: string; failed?: string }>
}) {
  const { supabase, user } = await requireRole("lister");
  const params = await searchParams;
  const [business, address] = await Promise.all([
    supabase.from("seller_legal_profiles").select("address_line1,address_line2,city,postcode,country").eq("user_id", user.id).maybeSingle(),
    supabase.from("lister_returns_addresses").select("use_business,line1,line2,city,postcode,country").eq("user_id", user.id).maybeSingle(),
  ]);
  const profile = business.data;
  const saved = address.data;
  return <section className="auth-wrap"><div className="card">
    <h1>Returns address</h1>
    <p>Use synthetic details only. A separate returns address stays off your storefront and product pages. Your legal business address has its own disclosure rules.</p>
    {business.error || address.error ? <p role="alert">Returns setup is unavailable. Please try again later.</p>
      : !profile ? <Link href="/lister/legal-details">Save your seller details first</Link>
      : <>
        {params.invalid && <p role="alert">Complete all required address fields.</p>}
        {params.failed && <p role="alert">We couldn’t save your choice. Please try again.</p>}
        {params.saved && saved && <p role="status">Returns address saved.</p>}
        <h2>Business address {saved?.use_business && "· Current choice"}</h2>
        <p>{[profile.address_line1, profile.address_line2, profile.city, profile.postcode, profile.country].filter(Boolean).join(", ")}</p>
        <p>This follows changes to your business address and replaces any separate returns address.</p>
        <form action={saveReturnsAddress}>
          <button className="button button-secondary" name="destination" value="business">Use business address</button>
        </form>
        {params.saved && saved && <ClearDraft draftKey={`hh-returns-${user.id}`} />}
        <details open={saved?.use_business === false || Boolean(params.invalid || params.failed)}>
        <summary>Separate address {saved?.use_business === false && "· Current choice"}</summary>
        <DraftForm draftKey={`hh-returns-${user.id}`} className="form" action={saveReturnsAddress} autoComplete="off">
          {addressFields.map(([key, label, limit]) => <label key={key}>{label}
            <input name={key} required={key !== "line2"} maxLength={limit} defaultValue={saved?.[key] ?? ""} />
          </label>)}
          <button className="button button-primary" name="destination" value="separate">Save separate address</button>
        </DraftForm>
        </details>
      </>}
    <Link href="/lister/onboarding">Return to setup</Link> · <Link href="/lister">Lister dashboard</Link>
  </div></section>;
}
