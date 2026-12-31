// Only non-secret editable fields are saved, in this browser tab, for one day.
export const DRAFT_MAX_AGE = 24 * 60 * 60 * 1000;
let signedOut = false;

// Call on a successful logout before the full-page redirect. A last pagehide
// event or product timer must not resurrect a cleared copy on a shared device.
export function clearTabDrafts() {
  signedOut = true;
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key && /^hh-(account-(email|profile)|application|delivery|legal|order-edits|product-draft|returns|review-(application|product)|shop-draft)-/.test(key)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch { /* Tab storage may be unavailable. */ }
}
export function editableDraft(data: FormData) {
  const values: Record<string, string[]> = {};
  for (const [key, value] of data) {
    if (typeof value !== "string" || /password|token|secret|terms|confirmed|confirmation|^\$ACTION|^next$|^intent$|^expected_status$|^.*_id$|^.*_version$|^publication_action$/.test(key)) continue;
    (values[key] ??= []).push(value);
  }
  return values;
}
export function readDraft(key: string, maxAge = DRAFT_MAX_AGE): Record<string, string[]> | null {
  if (signedOut) return null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    // Upgrade the previous flat shop format once, without retaining form
    // action metadata, credentials or arbitrary fields.
    if (key.startsWith("hh-shop-draft-") && saved && typeof saved === "object" &&
        !("at" in saved) && !("values" in saved) && typeof saved.shop_revision === "string") {
      const fields: Record<string, string[]> = {};
      for (const [field, value] of Object.entries(saved)) {
        if (/^(shop_revision|shop_updated_at|business_name|description|category_type|suggested_category|website_url|instagram_url|delivery_mode|delivery_charge|dispatch_window|dispatch_custom_timeframe|logo_url)$/.test(field)
          && typeof value === "string" && value.length <= 500) fields[field] = [value];
      }
      writeDraft(key, fields);
      return fields;
    }
    // Preserve first-product drafts saved by the previous guided form.
    if (!saved && key.startsWith("hh-product-draft-") && key.endsWith("-new")) {
      const legacy = JSON.parse(sessionStorage.getItem(key.slice(0, -4)) || "null");
      if (legacy && typeof legacy === "object") return Object.fromEntries(Object.entries(legacy)
        .filter(([field, value]) => /^(name|description|category_type|price|stock_quantity|size_guide_url|variant_(XS|S|M|L|XL|XXL)|gallery_present|image_url|image_urls|images)$/.test(field) && (typeof value === "string" || (Array.isArray(value) && value.every(item => typeof item === "string"))))
        .map(([field, value]) => [field, Array.isArray(value) ? value : [value as string]]));
    }
    if (!saved || typeof saved.at !== "number" || !saved.values || typeof saved.values !== "object") return null;
    if (!Number.isFinite(saved.at) || saved.at > Date.now() || Date.now() - saved.at >= maxAge) {
      sessionStorage.removeItem(key);
      return null;
    }
    return Object.fromEntries(Object.entries(saved.values).filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every(value => typeof value === "string")));
  } catch { return null; }
}
export function writeDraft(key: string, values: Record<string, string[]>) {
  if (signedOut) return;
  try {
    // Repeated snapshots of an idle form must not extend its retention time.
    const previous = sessionStorage.getItem(key);
    if (previous) {
      try {
        const last = JSON.parse(previous);
        if (typeof last?.at === "number" && JSON.stringify(last.values) === JSON.stringify(values)) return;
      } catch { /* Replace invalid JSON with this valid draft. */ }
    }
    sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), values }));
  } catch { /* The live form remains usable when storage is unavailable. */ }
}
