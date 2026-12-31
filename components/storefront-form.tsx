"use client";

import Link from "next/link";
import { shopDraft } from "@/lib/shop-setup";
import { readDraft, writeDraft } from "@/lib/form-drafts";
import { isProductCategory, PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { OTHER_APPLICATION_CATEGORY, SUGGESTED_CATEGORY_PREFIX, MAX_SUGGESTED_CATEGORY_LENGTH } from "@/lib/application-categories";
import { DISPATCH_WINDOW_LABELS, dispatchTerms, isLegacyDispatchWindow } from "@/lib/dispatch-timeframe";
import { DraftSync } from "./draft-sync";
import { advanceOnboarding, syncShop } from "@/app/lister/onboarding/actions";
import { useActionState, useState, useEffect, useRef } from "react";
import type { StorefrontFormState } from "@/app/lister/actions";
import { BrandLogoUploader } from "@/components/brand-logo-uploader";
import styles from "./storefront-form.module.css";
import setupStyles from "./lister-onboarding.module.css";

type StorefrontFormProps = {
  action: (state: StorefrontFormState, formData: FormData) => Promise<StorefrontFormState>;
  userId: string;
  onboarding?: boolean;
  revision: number;
  updatedAt: string | null;
  staleDraft?: boolean;
  savedDraft?: Record<string, string>;
  storefront: {
    business_name: string;
    description: string;
    category_type: string;
    website_url: string | null;
    instagram_url: string | null;
    logo_url: string | null;
    delivery_option: string;
    delivery_charge: number | string;
    dispatch_window: string | null;
    dispatch_custom_timeframe: string | null;
  } | null;
};

const initialState: StorefrontFormState = { error: "" };

export function StorefrontForm({ action, userId, storefront, onboarding = false, revision, updatedAt, savedDraft, staleDraft }: StorefrontFormProps) {
  const [state, formAction, isPending] = useActionState(action, initialState);
  const [businessName, setBusinessName] = useState(storefront?.business_name ?? "");
  const [description, setDescription] = useState(storefront?.description ?? "");
  const [categoryType, setCategoryType] = useState(storefront?.category_type ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(storefront?.website_url ?? "");
  const [instagramUrl, setInstagramUrl] = useState(storefront?.instagram_url ?? "");
  const [deliveryMode, setDeliveryMode] = useState(Number(storefront?.delivery_charge ?? 0) > 0 ? "flat" : "free");
  const [deliveryCharge, setDeliveryCharge] = useState(String(storefront?.delivery_charge ?? 0));
  const [dispatchWindow, setDispatchWindow] = useState(storefront?.dispatch_window ?? "");
  const [dispatchCustom, setDispatchCustom] = useState(storefront?.dispatch_custom_timeframe ?? "");

  const formRef = useRef<HTMLFormElement>(null);
  const [suggestion, setSuggestion] = useState(storefront?.category_type?.startsWith(SUGGESTED_CATEGORY_PREFIX) ? storefront.category_type.slice(SUGGESTED_CATEGORY_PREFIX.length) : "");
  const [logo, setLogo] = useState(storefront?.logo_url ?? null);
  const [restored, setRestored] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [older, setOlder] = useState<Record<string,string>[]>([]);
  useEffect(() => {
    const restore = window.setTimeout(() => {
      const review = staleDraft && savedDraft ? [savedDraft] : [];
      let draft = staleDraft ? {} : savedDraft ?? {};
      try {
        const key = `hh-shop-draft-${userId}`;
        const saved = readDraft(key);
        const local = saved && Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, v[0]]));
        if (local && typeof local === "object") {
          const fields = shopDraft(local, userId, storefront?.logo_url);
          if (local.shop_revision === String(revision) && local.shop_updated_at === (updatedAt ?? "")) {
            draft = { ...draft, ...fields };
          } else if (Object.keys(fields).some(key => fields[key] !== draft[key])) review.push(fields);
        }
      } catch { /* Tab storage is optional. */ }
      setOlder(review);
      if (draft.business_name !== undefined) setBusinessName(draft.business_name);
      if (draft.description !== undefined) setDescription(draft.description);
      if (draft.category_type !== undefined) {
        setCategoryType(draft.category_type);
        setSuggestion(draft.category_type.startsWith(SUGGESTED_CATEGORY_PREFIX) ? draft.category_type.slice(SUGGESTED_CATEGORY_PREFIX.length) : "");
      }
      if (draft.suggested_category !== undefined) setSuggestion(draft.suggested_category);
      if (draft.website_url !== undefined) setWebsiteUrl(draft.website_url);
      if (draft.instagram_url !== undefined) setInstagramUrl(draft.instagram_url);
      if (draft.delivery_charge !== undefined) setDeliveryCharge(draft.delivery_charge);
      if (draft.delivery_mode === "flat" || draft.delivery_mode === "free") setDeliveryMode(draft.delivery_mode);
      else if (Number(draft.delivery_charge) > 0) setDeliveryMode("flat");
      if (draft.logo_url !== undefined) setLogo(draft.logo_url || null);
      if (draft.dispatch_window !== undefined) setDispatchWindow(draft.dispatch_window);
      if (draft.dispatch_custom_timeframe !== undefined) setDispatchCustom(draft.dispatch_custom_timeframe);
      setRestored(true);
    }, 0);
    return () => window.clearTimeout(restore);
  }, [userId, savedDraft, staleDraft, revision, updatedAt, storefront?.logo_url]);
  function keepDraft() {
    if (!formRef.current) return;
    const data = new FormData(formRef.current);
    const fields = shopDraft(Object.fromEntries(data), userId, storefront?.logo_url);
    writeDraft(`hh-shop-draft-${userId}`, {
      ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, [value]])),
      shop_revision: [String(data.get("shop_revision") ?? "")],
      shop_updated_at: [String(data.get("shop_updated_at") ?? "")],
    });
  }
  const previewDispatch = dispatchTerms(dispatchWindow, dispatchCustom)
    ?? (dispatchWindow === "working-days" ? "Choose your number of working days"
      : dispatchWindow === "made-to-order" ? "Add your made-to-order timeframe"
      : "Choose a dispatch timeframe");
  const legacyDispatch = isLegacyDispatchWindow(dispatchWindow) ? dispatchWindow : null;
  return (
    <form ref={formRef} className="form" action={formAction} onChange={keepDraft} onSubmit={event => { keepDraft(); if (uploading) event.preventDefault(); }}>
      {older.length > 0 && <details open><summary>Older edits were kept separate. Compare and copy anything you need before editing.</summary>
        {older.map((fields, i) => <dl key={i}>{Object.entries(fields).map(([key,value]) => <div key={key}><dt>{key.replaceAll("_"," ")}</dt><dd>{value}</dd></div>)}</dl>)}
      </details>}
      {restored && !staleDraft ? <DraftSync key={revision} shop initial={{revision}} save={syncShop} paused={uploading || isPending}/> : <input type="hidden" name="shop_revision" value={revision} />}
      <input type="hidden" name="shop_updated_at" value={updatedAt ?? ""} />
      {onboarding && <><input type="hidden" name="onboarding" value="1" /><aside className={setupStyles.preview} aria-label="Live shop preview"><p className="eyebrow">Your shop preview</p><h2>{businessName || "Your shop name"}</h2><p>{description || "A little about your shop"}</p><small>{categoryType === OTHER_APPLICATION_CATEGORY || categoryType.startsWith(SUGGESTED_CATEGORY_PREFIX) ? `Suggested category: ${suggestion || "Your suggestion"}` : categoryType || "Your category"} · Dispatch from: United Kingdom · {previewDispatch}</small></aside></>}
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
      {restored && <BrandLogoUploader userId={userId} initialLogoUrl={logo} onUploadingChange={setUploading} />}
      <div className="field">
        <label htmlFor="business_name">Shop name</label>
        <input id="business_name" name="business_name" value={businessName} onChange={(event) => setBusinessName(event.currentTarget.value)} maxLength={150} required />
      </div>
      <div className="field">
        <label htmlFor="description">Short description</label>
        <textarea id="description" name="description" value={description} onChange={(event) => setDescription(event.currentTarget.value)} maxLength={500} rows={4} required />
      </div>
      <div className="field">
        <label htmlFor="category_type">Category</label>
        <select id="category_type" name="category_type" value={categoryType.startsWith(SUGGESTED_CATEGORY_PREFIX) ? OTHER_APPLICATION_CATEGORY : categoryType} onChange={(event) => setCategoryType(event.currentTarget.value)} required>
          <option value="" disabled>Choose a category</option>
          {categoryType && !isProductCategory(categoryType) && categoryType !== OTHER_APPLICATION_CATEGORY && !categoryType.startsWith(SUGGESTED_CATEGORY_PREFIX) && <option value={categoryType}>{categoryType} (previous category)</option>}
          {PRODUCT_CATEGORIES.map(category => <option key={category}>{category}</option>)}
          <option value={OTHER_APPLICATION_CATEGORY}>Suggest a category</option>
        </select>
        {(categoryType === OTHER_APPLICATION_CATEGORY || categoryType.startsWith(SUGGESTED_CATEGORY_PREFIX)) && <><label htmlFor="suggested_category">Suggested category</label><input id="suggested_category" name="suggested_category" value={suggestion} onChange={event => setSuggestion(event.currentTarget.value)} maxLength={MAX_SUGGESTED_CATEGORY_LENGTH} required /><p className={setupStyles.info}>HolyHub will review your suggestion. It does not create a marketplace category. Choose an existing approved category when listing products.</p></>}
      </div>
      <details open={Boolean(websiteUrl || instagramUrl)}>
        <summary>Website and social links (optional)</summary>
      <div className="field">
        <label htmlFor="website_url">Website <span className="muted-small">(optional)</span></label>
        <input id="website_url" name="website_url" type="url" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.currentTarget.value)} maxLength={500} placeholder="https://example.com" />
      </div>
      <div className="field">
        <label htmlFor="instagram_url">Instagram or social link <span className="muted-small">(optional)</span></label>
        <input id="instagram_url" name="instagram_url" type="url" value={instagramUrl} onChange={(event) => setInstagramUrl(event.currentTarget.value)} maxLength={500} placeholder="https://instagram.com/yourbrand" />
      </div>
      </details>
      <h2>Dispatch & delivery</h2>
      <p>Dispatch from: United Kingdom</p>
      <div className="field">
        <label htmlFor="dispatch_window">How do you want to set your dispatch timeframe?</label>
        <select id="dispatch_window" name="dispatch_window" value={dispatchWindow} onChange={event => { const next = event.currentTarget.value; setDispatchWindow(next); if (next !== "working-days" && next !== "made-to-order") setDispatchCustom(""); else if (next !== dispatchWindow) setDispatchCustom(""); }} required>
          <option value="" disabled>Choose a dispatch timeframe</option>
          {legacyDispatch && <option value={legacyDispatch}>{DISPATCH_WINDOW_LABELS[legacyDispatch]} (current setting)</option>}
          <option value="working-days">Choose my number of working days</option>
          <option value="made-to-order">Made to order / longer dispatch</option>
        </select>
        {dispatchWindow === "working-days" && <>
          <label htmlFor="dispatch_custom_timeframe">Dispatch within how many working days?</label>
          <input id="dispatch_custom_timeframe" name="dispatch_custom_timeframe" type="number" inputMode="numeric" min="1" max="30" step="1" value={dispatchCustom} onChange={event => setDispatchCustom(event.currentTarget.value)} placeholder="e.g. 4" required />
          <p className={styles.help}>Choose 1–30 working days. Customers will see this exact dispatch promise before purchase and it will be saved with their order.</p>
        </>}
        {dispatchWindow === "made-to-order" && <>
          <label htmlFor="dispatch_custom_timeframe">Made-to-order / longer timeframe</label>
          <input id="dispatch_custom_timeframe" name="dispatch_custom_timeframe" value={dispatchCustom} onChange={event => setDispatchCustom(event.currentTarget.value)} maxLength={120} placeholder="e.g. Dispatch within 10–14 working days" required />
          <p className={styles.help}>Enter the specific timeframe customers should expect. It will be shown before purchase and saved with their order.</p>
        </>}
      </div>
      <div className="field">
        <label htmlFor="delivery_mode">Delivery charge</label><select id="delivery_mode" name="delivery_mode" value={deliveryMode} onChange={event => { setDeliveryMode(event.currentTarget.value); if (event.currentTarget.value === "free") setDeliveryCharge("0"); }}><option value="free">Free delivery</option><option value="flat">Set my own price</option></select>
        {deliveryMode === "free" ? <input type="hidden" name="delivery_charge" value="0" /> : <>
        <label htmlFor="delivery_charge">Your price per order (£)</label>
        <input id="delivery_charge" name="delivery_charge" type="number" min="0.01" inputMode="decimal" step="0.01" value={deliveryCharge} onChange={(event) => setDeliveryCharge(event.currentTarget.value)} required />
        <p className={styles.help}>This amount will be charged once per order.</p></>}
      </div>
      <aside className={setupStyles.info}>Not sure what to charge? Consider packaging, parcel size, weight and your chosen delivery service. You can update this later. Faster or tracked services may cost more.</aside>
      <button className="button button-primary" type="submit" disabled={!restored || isPending || uploading}>{uploading ? "Uploading logo…" : isPending ? "Saving shop..." : onboarding ? "Save & continue" : "Save shop"}</button>
      {onboarding && <div className={setupStyles.actions}><button className="button button-quiet" formAction={advanceOnboarding} name="step" value="1" formNoValidate onClick={keepDraft}>Back</button><button className="button button-quiet" formAction={advanceOnboarding} name="later" value="1" disabled={!restored || uploading || isPending} formNoValidate onClick={keepDraft}>Finish later</button><input type="hidden" name="resume_step" value="2" /></div>}
      {!onboarding && <Link className="button button-quiet form-back" href="/account">Back to account</Link>}
    </form>
  );
}
