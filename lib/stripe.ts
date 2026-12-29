import { PRIVATE_PILOT } from "@/lib/private-pilot";
import Stripe from "stripe";

let stripeClient: Stripe | undefined;

export function getStripe() {
  if (PRIVATE_PILOT) throw new Error("Payments disabled");
  if (!stripeClient) {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new Error("STRIPE_SECRET_KEY is not configured.");
    if (!/^(sk|rk)_test_/.test(secretKey)) throw new Error("HolyHub requires a Stripe test key for this release.");
    stripeClient = new Stripe(secretKey);
  }
  return stripeClient;
}
