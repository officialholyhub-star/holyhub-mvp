"use server";

import { getListerApplication } from "@/lib/lister-applications";
import { OTHER_APPLICATION_CATEGORY } from "@/lib/application-categories";
import { shopVersion } from "@/lib/shop-setup";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/require-user";
import { onboardingCookie } from "@/lib/lister-onboarding";
import { applicationCategoryValue } from "@/lib/application-categories";
import { dispatchValidationError } from "@/lib/dispatch-timeframe";
import { isValidHttpUrl } from "@/lib/product-validation";
import type { StorefrontFormState } from "@/app/lister/actions";

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function parseDeliveryCharge(value: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return null;
  const charge = Number(value);
  return Number.isFinite(charge) && charge >= 0 ? charge : null;
}

export async function saveStorefront(
  _previousState: StorefrontFormState,
  formData: FormData,
): Promise<StorefrontFormState> {
  const businessName = clean(formData.get("business_name"));
  const description = clean(formData.get("description"));
  let categoryType = applicationCategoryValue(
    clean(formData.get("category_type")),
    clean(formData.get("suggested_category")),
  );
  const websiteUrl = clean(formData.get("website_url"));
  const instagramUrl = clean(formData.get("instagram_url"));
  const logoUrl = clean(formData.get("logo_url"));
  const deliveryChargeValue = clean(formData.get("delivery_charge"));
  const deliveryCharge = parseDeliveryCharge(deliveryChargeValue);
  const dispatchWindow = clean(formData.get("dispatch_window"));
  const dispatchCustomTimeframe = clean(formData.get("dispatch_custom_timeframe"));
  const dispatchError = dispatchValidationError(dispatchWindow, dispatchCustomTimeframe);
  const { supabase, user } = await requireRole("lister");

  const rawCategory = clean(formData.get("category_type"));
  if (!categoryType && rawCategory && rawCategory !== OTHER_APPLICATION_CATEGORY) {
    const existing = await supabase.from("lister_storefronts").select("category_type").eq("user_id", user.id).maybeSingle();
    if (existing.error) return { error: "Refresh to check your saved category." };
    let previous = existing.data?.category_type?.trim();
    if (!previous) {
      const { application } = await getListerApplication(supabase, user.id);
      if (application?.status === "approved") previous = application.category_type.trim();
    }
    categoryType = applicationCategoryValue(rawCategory, "", previous);
  }
  if (dispatchError) return { error: dispatchError };
  if (
    !businessName || businessName.length > 150
    || !description || description.length > 500
    || !categoryType || categoryType.length > 100
    || websiteUrl.length > 500 || instagramUrl.length > 500
    || !isValidHttpUrl(websiteUrl) || !isValidHttpUrl(instagramUrl)
    || (formData.get("delivery_mode") === "flat" && !deliveryCharge)
    || deliveryCharge === null || !deliveryChargeValue || logoUrl.length > 500
  ) {
    return { error: "Complete the storefront and delivery settings with valid values." };
  }

  const version = shopVersion(formData);
  if (!version) return { error: "Refresh to load your current shop before saving." };
  const saveResult = await supabase.rpc("save_shop", {
    ...version,
    p_final: true,
    p_onboarding: formData.get("onboarding") === "1",
    p_fields: {
      business_name: businessName, description, category_type: categoryType,
      website_url: websiteUrl, instagram_url: instagramUrl, logo_url: logoUrl,
      delivery_charge: deliveryChargeValue, dispatch_window: dispatchWindow,
      dispatch_custom_timeframe: dispatchCustomTimeframe,
    },
  });
  if (saveResult.error?.code === "40001") {
    return { error: "Your shop changed on another device. Copy your edits before refreshing to compare the saved version." };
  }
  if (saveResult.error || saveResult.data !== version.p_revision + 1) {
    return { error: "We couldn't confirm your shop was saved. Your entered details are still here. Refresh to check the latest settings before trying again." };
  }

  revalidatePath("/lister");
  revalidatePath("/lister/storefront");
  revalidatePath("/marketplace");
  revalidatePath(`/lister/storefront/${user.id}`);
  revalidatePath("/account");
  if (formData.get("onboarding") === "1") {
    (await cookies()).set(onboardingCookie(user.id), "3:later", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 31536000,
    });
    redirect("/lister/onboarding");
  }
  redirect("/account?message=Storefront%20saved.");
}
