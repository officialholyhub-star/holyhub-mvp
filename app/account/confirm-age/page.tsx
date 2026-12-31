import Link from "next/link";
import { requireUser } from "@/lib/auth/require-user";
import { confirmAge } from "./actions";

export default async function ConfirmAgePage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  await requireUser({ allowUnconfirmed: true, returnToBasket: next === "/basket" });
  return <section className="auth-wrap"><div className="card">
    <h1>Confirm you are aged 18 or over</h1>
    <p>HolyHub accounts, buying, selling and favourites are for adults aged 18 or over.</p>
    <form action={confirmAge} className="form">
      {next === "/basket" && <input type="hidden" name="next" value="/basket" />}
      <label className="terms-consent"><input type="checkbox" name="age_18_plus_confirmed" required /><span>I confirm I am aged 18 or over.</span></label>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      <button className="button button-primary" type="submit">Confirm and continue</button>
    </form>
    <Link href="/marketplace">Continue browsing the marketplace</Link>
  </div></section>;
}
