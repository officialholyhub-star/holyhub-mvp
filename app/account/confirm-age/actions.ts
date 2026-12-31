"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/require-user";
import { isAdultConfirmed } from "@/lib/auth/age-assurance";
import { createAdminClient } from "@/lib/supabase/admin";

export async function confirmAge(formData: FormData) {
  const basket = formData.get("next") === "/basket";
  const retry = basket ? "&next=/basket" : "";
  const { user } = await requireUser({ allowUnconfirmed: true, returnToBasket: basket });
  if (formData.get("age_18_plus_confirmed") !== "on") {
    redirect("/account/confirm-age?error=Confirm%20you%20are%20aged%2018%20or%20over." + retry);
  }
  // Only the authenticated identity can be confirmed. Never accept a posted ID,
  // timestamp or metadata claim. Preserve the original declaration on retries.
  const { data, error } = await createAdminClient().from("profiles")
    .update({ age_18_plus_confirmed_at: new Date().toISOString() })
    .eq("id", user.id).eq("account_status", "active")
    .is("age_18_plus_confirmed_at", null).select("id");
  if (error || !data?.length) {
    const { supabase } = await requireUser({ allowUnconfirmed: true, returnToBasket: basket });
    if (!await isAdultConfirmed(supabase, user.id)) {
      redirect("/account/confirm-age?error=We%20could%20not%20save%20your%20confirmation.%20Please%20try%20again." + retry);
    }
  }
  revalidatePath("/", "layout");
  redirect(basket ? "/basket" : "/account");
}
