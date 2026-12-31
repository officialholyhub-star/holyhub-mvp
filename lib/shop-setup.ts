import { dispatchValidationError } from "./dispatch-timeframe";
import type { ListerApplication } from "./lister-applications";

export const SHOP_FIELDS = "updated_at, business_name, description, category_type, website_url, instagram_url, logo_url, delivery_option, delivery_charge, dispatch_window, dispatch_custom_timeframe";
type Shop = {
  business_name: string; description: string; category_type: string;
  website_url: string | null; instagram_url: string | null; logo_url: string | null;
  delivery_option: string; delivery_charge: number | string;
  dispatch_window: string | null; dispatch_custom_timeframe: string | null;
};

export function shopRequirements(shop: Partial<Shop> | null) {
  const missing = [];
  if (!shop?.business_name?.trim()) missing.push("shop name");
  if (!shop?.description?.trim()) missing.push("description");
  if (!shop?.category_type?.trim()) missing.push("category");
  if (dispatchValidationError(shop?.dispatch_window ?? "", shop?.dispatch_custom_timeframe ?? "")) missing.push("dispatch timeframe");
  const charge = Number(shop?.delivery_charge);
  if (shop?.delivery_charge == null || !String(shop.delivery_charge).trim() || !Number.isFinite(charge)
    || !(shop.delivery_option === "free" && charge === 0 || shop.delivery_option === "flat" && charge > 0)) missing.push("delivery charge");
  return missing;
}

export function shopDefaults(shop: Shop | null, application?: ListerApplication | null): Shop | null {
  if (application?.status !== "approved") return shop;
  const link = application.website_or_social?.trim() ?? "";
  const url = /^https?:\/\//i.test(link) ? link : null;
  const social = /^https?:\/\/(www\.)?instagram\.com\//i.test(link);
  return {
    business_name: shop?.business_name?.trim() ? shop.business_name : application.business_name,
    description: shop?.description?.trim() ? shop.description : application.description,
    category_type: shop?.category_type?.trim() ? shop.category_type : application.category_type,
    website_url: shop ? shop.website_url : social ? null : url,
    instagram_url: shop ? shop.instagram_url : social ? url : null,
    logo_url: shop?.logo_url ?? null,
    delivery_option: shop?.delivery_option ?? "free",
    delivery_charge: shop?.delivery_charge ?? 0,
    dispatch_window: shop?.dispatch_window ?? null,
    dispatch_custom_timeframe: shop?.dispatch_custom_timeframe ?? null,
  };
}

const draftKeys = ["business_name", "description", "category_type", "suggested_category", "website_url",
  "instagram_url", "delivery_mode", "delivery_charge", "dispatch_window", "dispatch_custom_timeframe", "logo_url"];

export function shopDraft(input: Record<string, unknown>, userId: string, savedLogo?: string | null) {
  const fields: Record<string, string> = {};
  for (const key of draftKeys) {
    const value = input[key];
    if (typeof value === "string" && value.length <= 500) fields[key] = value;
  }
  const logo = fields.logo_url;
  if (logo && logo !== savedLogo && !(logo.startsWith(`/api/private-images/lister-logos-private/${userId}/`)
    && /^tmp-[a-zA-Z0-9_-]+\.(jpg|png|webp|avif)$/.test(logo.split("/").at(-1)!) && logo.split("/").length === 6)) {
    delete fields.logo_url;
  }
  return fields;
}

export function shopVersion(form: FormData) {
  const revision = form.get("shop_revision");
  const stamp = form.get("shop_updated_at");
  if (typeof revision !== "string" || !/^[0-9]{1,10}$/.test(revision) || typeof stamp !== "string") return null;
  // Keep PostgreSQL's full timestamp precision. Parsing through Date loses microseconds.
  return { p_revision: Number(revision), p_updated_at: stamp || null };
}
