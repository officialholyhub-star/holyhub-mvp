"use client";
import { useState } from "react";
import { estimatePence } from "@/lib/lister-fees";

const money = (pence: number) => `£${(pence / 100).toFixed(2)}`;
export function Earnings({ price, delivery }: { price: string; delivery: number }) {
  const [postage, setPostage] = useState("");
  const item = Math.round(Number(price) * 100);
  const charge = Math.round(delivery * 100);
  if (!Number.isSafeInteger(item) || item <= 0) return <p>Enter a price to estimate your earnings.</p>;
  const cost = /^\d+(\.\d{1,2})?$/.test(postage) ? Math.round(Number(postage)*100) : null;
  return <aside>
    <h3>Estimated earnings per order</h3>
    <p>One product {money(item)} + shop delivery {money(charge)}. No commission on delivery.</p>
    <label>Actual postage (£, optional)
      <input type="text" inputMode="decimal" value={postage} onChange={event => setPostage(event.target.value)} />
    </label>
    {postage && cost === null && <p>Use pounds and pence, e.g. 3.50.</p>}
    <p>Estimated Stripe fee {money(estimatePence(item,charge,10).processing)} using an illustrative UK card rate of 1.5% + 20p.</p>
    {([10,5] as const).map(rate => {
      const result = estimatePence(item, charge, rate, cost ?? 0);
      return <p key={rate}>{rate === 10 ? "Standard" : "Founding discount, if eligible"} ({rate}%)
        {" · "}HolyHub commission {money(result.commission)} · You keep <strong>{money(result.proceeds)}</strong>
        {cost !== null && <> · After postage <strong>{money(result.afterShipping)}</strong></>}</p>;
    })}
    <small>Before other business expenses. Actual fees vary by payment method and shared basket. Tracking is required from £30 per seller. No live sales during early access.</small>
  </aside>;
}
