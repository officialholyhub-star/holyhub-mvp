export const LISTER_FEE_NOTICE = "Proposed fees under review. Registration and your first 10 distinct approved listings are free. Rejected listings and drafts use no allowance. Each additional approved listing costs £0.50 once. Standard commission is 10% of the product subtotal excluding delivery. Founding listers receive 50% off commission (currently 5% payable) for six months from first availability for paid public orders. Private setup does not start the discount. Sellers pay actual applicable Stripe processing fees separately.";

// Illustrative single-item order only. Never used for settlement.
export function estimatePence(price: number, delivery: number, rate: 5 | 10, postage = 0) {
  const gross = price + delivery;
  const commission = Math.round(price * rate / 100);
  const processing = Math.round(gross * 15 / 1000) + 20;
  const proceeds = gross - commission - processing;
  return { commission, processing, proceeds, afterShipping: proceeds - postage };
}
