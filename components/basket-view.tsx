"use client";

import { basketItemIssue, basketReviewLabel, reviewBasketItem, type BasketProduct } from "@/lib/basket-availability";
import { createClient } from "@/lib/supabase/client";
import { decodeDisplayText } from "@/lib/display-text";
import { withProductCover } from "@/lib/product-images";
import { BasketSellerDetails } from "@/components/basket-seller-details";
import Image from "next/image";
import { unstable_rethrow } from "next/navigation";
import Link from "next/link";
import { startCheckout } from "@/app/checkout/actions";
import { BASKET_STORAGE_KEY, MAX_BASKET_QUANTITY, type BasketItem } from "@/lib/basket";
import { variantLineKey } from "@/lib/product-variants";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { deliveryPostcode, NI_DELIVERY_MESSAGE } from "@/lib/delivery-territory";
import { readDraft, writeDraft } from "@/lib/form-drafts";

type BasketViewProps = {
  error?: string;
  access: "paused" | "guest" | "confirm" | "unavailable" | "delivery";
  owner?: string;
  name?: string;
};
const deliveryFields = ["delivery_recipient_name", "delivery_address_line1", "delivery_address_line2", "delivery_city", "delivery_postcode"];

async function loadAvailability(ids: string[]) {
  return createClient().from("products")
    .select("id, name, price, currency, stock_quantity, category_type, product_variants(id, size, stock_quantity), lister_storefronts(delivery_option, delivery_charge, delivery_country)")
    .in("id", ids).eq("is_published", true).eq("review_status", "approved");
}

function readBasket() {
  if (typeof window === "undefined") return "[]";
  try { return window.localStorage.getItem(BASKET_STORAGE_KEY) ?? "[]"; } catch { return "storage-unavailable"; }
}

function subscribeToBasket(callback: () => void) {
  window.addEventListener("holyhub-basket-updated", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("holyhub-basket-updated", callback);
    window.removeEventListener("storage", callback);
  };
}

function parseStoredBasket(value: string) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed as BasketItem[] : [];
  } catch {
    return [];
  }
}

export function BasketView({ error, access, owner, name }: BasketViewProps) {
  const storedBasket = useSyncExternalStore(subscribeToBasket, readBasket, () => "[]");
  const items = useMemo(() => parseStoredBasket(storedBasket), [storedBasket]);
  const [availableProducts, setAvailableProducts] = useState<BasketProduct[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string>();
  const draftKey = owner && access === "delivery" ? `hh-delivery-${owner}` : null;
  const [address, setAddress] = useState<Record<string, string>>({ delivery_recipient_name: name ?? "" });
  const postcode = address.delivery_postcode ?? "";
  useEffect(() => {
    if (!draftKey) return;
    const saved = readDraft(draftKey, 30 * 60 * 1000);
    if (!saved) return;
    const timer = window.setTimeout(() => {
      setAddress(Object.fromEntries(deliveryFields.map(key => [key, saved[key]?.[0] ?? ""])));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftKey]);
  function rememberDelivery(form: FormData) {
    if (!draftKey) return;
    const fields = deliveryFields.map(key => [key, String(form.get(key) ?? "")] as const);
    setAddress(Object.fromEntries(fields));
    writeDraft(draftKey, Object.fromEntries(fields.map(([key, value]) => [key, [value]])));
  }
  const niPostcode = deliveryPostcode(postcode);
  const isNorthernIreland = niPostcode.territory === "ni";
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [sellerDetailsReady, setSellerDetailsReady] = useState<Record<string, boolean>>({});
  const firstWarning = useRef<HTMLElement | null>(null);
  const issues = useMemo(() => new Map(items.map(item => [variantLineKey(item.id, item.variantId), availableProducts ? basketItemIssue(item, availableProducts) : null])), [items, availableProducts]);
  const [covers, setCovers] = useState<Record<string, string | null>>({});
  const productIds = [...new Set(items.map(item => item.id))].sort().join(",");
  useEffect(() => {
    if (!productIds) return;
    let cancelled = false;
    void Promise.resolve(createClient().from("products").select("id, image_url, product_images(image_url, sort_order)")
      .in("id", productIds.split(",")).eq("is_published", true).eq("review_status", "approved"))
      .then(({ data, error }) => { if (!cancelled && !error && data) setCovers(Object.fromEntries(data.map(product => [product.id, withProductCover(product).image_url]))); }).catch(() => { /* Availability is checked separately before checkout. */ });
    return () => { cancelled = true; };
  }, [productIds]);
  useEffect(() => {
    if (!productIds) return;
    let cancelled = false;
    void loadAvailability(productIds.split(",")).then(({ data, error: loadError }) => {
      if (!cancelled && !loadError && data) setAvailableProducts(data);
      else if (!cancelled) setCheckoutError("Availability could not be checked. Try checkout to check again before payment.");
    }).catch(() => { if (!cancelled) setCheckoutError("Availability could not be checked. Try checkout to check again before payment."); });
    return () => { cancelled = true; };
  }, [productIds, error]);
  useEffect(() => {
    if (error && [...issues.values()].some(Boolean)) firstWarning.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error, issues]);
  function currentCover(item: BasketItem) { return Object.hasOwn(covers, item.id) ? covers[item.id] : item.imageUrl; }

  const groupedItems = useMemo(() => {
    const groups = new Map<string, { listerId: string; listerName: string; deliveryOption: "free" | "flat"; deliveryCharge: number; items: BasketItem[] }>();
    for (const item of items) {
      const group = groups.get(item.listerId) ?? {
        listerId: item.listerId,
        listerName: item.listerName,
        deliveryOption: item.deliveryOption,
        deliveryCharge: item.deliveryCharge,
        items: [] as BasketItem[],
      };
      group.items.push(item);
      group.deliveryOption = group.items.some((entry) => entry.deliveryOption === "flat") ? "flat" : item.deliveryOption;
      group.deliveryCharge = Math.max(group.deliveryCharge, item.deliveryCharge);
      groups.set(item.listerId, group);
    }
    return Array.from(groups.values());
  }, [items]);

  const handleSellerDetailStatus = useCallback((sellerId: string, ready: boolean) => {
    setSellerDetailsReady(current => current[sellerId] === ready ? current : { ...current, [sellerId]: ready });
  }, []);
  const allSellerDetailsReady = groupedItems.length > 0 && groupedItems.every(group => sellerDetailsReady[group.listerId] === true);

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.price * item.quantity, 0), [items]);
  const deliveryTotal = useMemo(
    () => groupedItems.reduce((sum, group) => sum + (group.deliveryOption === "flat" ? group.deliveryCharge : 0), 0),
    [groupedItems],
  );
  const total = subtotal + deliveryTotal;
  const basketPayload = JSON.stringify(items);

  function saveItems(nextItems: BasketItem[]) {
    try {
    setCheckoutError(undefined);
    window.localStorage.setItem(BASKET_STORAGE_KEY, JSON.stringify(nextItems));
    window.dispatchEvent(new Event("holyhub-basket-updated"));
    } catch { setCheckoutError("We couldn’t update your basket. Allow browser storage, then try again."); }
  }

  function lineKey(item: BasketItem) {
    return variantLineKey(item.id, item.variantId);
  }

  function changeQuantity(item: BasketItem, quantity: number) {
    const key = lineKey(item);
    const maximum = typeof item.stockQuantity === "number" ? Math.min(MAX_BASKET_QUANTITY, item.stockQuantity) : MAX_BASKET_QUANTITY;
    saveItems(items.map((entry) => lineKey(entry) === key ? { ...entry, quantity: Math.max(1, Math.min(maximum, quantity)) } : entry));
  }

  function remove(item: BasketItem) {
    const key = lineKey(item);
    saveItems(items.filter((entry) => lineKey(entry) !== key));
  }

  function review(item: BasketItem) {
    const product = availableProducts?.find(product => product.id === item.id);
    const updated = product ? reviewBasketItem(item, product) : null;
    if (updated) saveItems(items.map(entry => lineKey(entry) === lineKey(item) ? updated : entry));
  }

  function changeDelivery(event: React.ChangeEvent<HTMLInputElement>) {
    if (event.currentTarget.form) rememberDelivery(new FormData(event.currentTarget.form));
  }

  async function checkout(formData: FormData) {
    rememberDelivery(formData);
    if (isNorthernIreland) { setCheckoutError(NI_DELIVERY_MESSAGE); return; }
    if (!allSellerDetailsReady) {
      setCheckoutError("Seller details must be verified before checkout.");
      return;
    }
    setChecking(true);
    setCheckoutError(undefined);
    try {
      const result = await loadAvailability(productIds.split(","));
      if (result.error || !result.data) { setCheckoutError("We couldn't check your basket. Please try again."); return; }
      setAvailableProducts(result.data);
      if (items.some(item => basketItemIssue(item, result.data))) {
        setCheckoutError("Please review the highlighted items before checkout.");
        window.requestAnimationFrame(() => firstWarning.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
        return;
      }
    } catch { setCheckoutError("We couldn't check your basket. Please try again."); return; }
    finally { setChecking(false); }
    setChecking(true);
    try { await startCheckout(formData); }
    catch (error) { unstable_rethrow(error); setCheckoutError("We couldn’t open checkout. Your basket is still here. Check My orders before trying again if you already entered payment details."); }
    finally { setChecking(false); }
  }

  const firstIssueKey = items.find(item => issues.get(lineKey(item)));
  return (
    <section>
      <Link className="text-link" href="/marketplace">Continue shopping</Link>
      <h1 className="page-title">Basket</h1>
      {storedBasket === "storage-unavailable" && <p role="alert" className="notice notice-error">Your basket could not be opened. Allow browser storage and refresh, or contact HolyHub.</p>}
      {error && <p className="notice notice-error">{error}</p>}
      {checkoutError && <p role="alert" className="notice notice-error">{checkoutError}</p>}
      {items.length === 0 ? (
        <div className="card empty-state"><p>Your basket is empty.</p><Link className="button button-primary" href="/marketplace">Browse marketplace</Link></div>
      ) : (
        <div className="basket-layout">
          <div className="basket-items">
            {groupedItems.map((group, groupIndex) => (
              <div className="basket-lister-group" key={group.listerId || `lister-group-${groupIndex}`}>
                <div className="basket-lister-header">
                  <div>
                    <p className="eyebrow">Sold by</p>
                    <h2>{group.listerName}</h2>
                  </div>
                  <strong>{group.deliveryOption === "flat" ? `Delivery £${group.deliveryCharge.toFixed(2)}` : "Delivery free"}</strong>
                </div>
                <BasketSellerDetails sellerId={group.listerId} onStatusChange={handleSellerDetailStatus} />
                {group.items.map((item, itemIndex) => (
                  <article ref={firstIssueKey && lineKey(firstIssueKey) === lineKey(item) ? firstWarning : undefined} className={`basket-row${issues.get(lineKey(item)) ? " basket-row-warning" : ""}`} key={lineKey(item) || `${group.listerId || "lister"}-item-${itemIndex}`}>
                    <div className="basket-row-main">
                      {currentCover(item) ? <Image src={currentCover(item)!} alt="" width={300} height={300} unoptimized /> : <div className="product-placeholder" aria-hidden="true">HolyHub</div>}
                      <div><p className="eyebrow">{item.listerName}</p><h2>{decodeDisplayText(item.name)}</h2>{item.variantSize && <p>Size: {item.variantSize}</p>}<p>£{item.price.toFixed(2)} each</p></div>
                    </div>
                    {issues.get(lineKey(item)) && <div className="basket-item-warning" role="alert"><p>{decodeDisplayText(issues.get(lineKey(item))!)}</p><Link href={`/products/${item.id}`}>Review product</Link>{availableProducts?.some(product => product.id === item.id && reviewBasketItem(item, product)) && <button className="button button-secondary" type="button" onClick={() => review(item)}>{basketReviewLabel(item, availableProducts!.find(product => product.id === item.id)!)}</button>}</div>}
                    <div className="basket-row-actions">
                      <label className="quantity-control">Qty <input type="number" min="1" max={typeof item.stockQuantity === "number" ? Math.min(MAX_BASKET_QUANTITY, item.stockQuantity) : MAX_BASKET_QUANTITY} value={item.quantity} onChange={(event) => changeQuantity(item, Number(event.target.value))} /></label>
                      <strong>£{(item.price * item.quantity).toFixed(2)}</strong>
                      <button className="button button-quiet" type="button" onClick={() => remove(item)}>Remove from basket</button>
                    </div>
                  </article>
                ))}
              </div>
            ))}
          </div>
          <aside className="card basket-summary">
            <h2>Order summary</h2>
            <div className="meta-row"><span className="meta-label">Subtotal</span><strong>£{subtotal.toFixed(2)}</strong></div>
            <div className="meta-row"><span className="meta-label">Delivery</span><strong>{deliveryTotal > 0 ? `£${deliveryTotal.toFixed(2)}` : "Free"}</strong></div>
            <div className="meta-row"><span className="meta-label">Total</span><strong>£{total.toFixed(2)}</strong></div>
            {access === "paused" ? <p role="status">Checkout is paused during the private pilot.</p>
              : access === "unavailable" ? <p role="alert">We couldn’t verify your account. Refresh before continuing.</p>
              : access === "guest" ? <div className="form">
                <p>Your basket will be here when you return on this browser.</p>
                <Link className="button button-primary" href="/auth/login?next=/basket">Sign in to continue</Link>
                <Link className="button button-secondary" href="/auth/signup?next=/basket">Create an account</Link>
              </div>
              : access === "confirm" ? <Link className="button button-primary" href="/account/confirm-age?next=/basket">Confirm your age to continue</Link>
              : <>
            <form action={checkout}>
              <input type="hidden" name="basket" value={basketPayload} />
              <fieldset className="form">
                <legend>Delivery address</legend>
                <p>United Kingdom · England, Scotland and Wales only.</p>
                <label>Recipient name<input name="delivery_recipient_name" value={address.delivery_recipient_name ?? ""} onChange={changeDelivery} autoComplete="shipping name" required maxLength={200} /></label>
                <label>Address line 1<input name="delivery_address_line1" value={address.delivery_address_line1 ?? ""} onChange={changeDelivery} autoComplete="shipping address-line1" required maxLength={200} /></label>
                <label>Address line 2 (optional)<input name="delivery_address_line2" value={address.delivery_address_line2 ?? ""} onChange={changeDelivery} autoComplete="shipping address-line2" maxLength={200} /></label>
                <label>Town/city<input name="delivery_city" value={address.delivery_city ?? ""} onChange={changeDelivery} autoComplete="shipping address-level2" required maxLength={200} /></label>
                <label>Postcode<input name="delivery_postcode" autoComplete="shipping postal-code" required maxLength={12} value={postcode} autoCapitalize="characters" onChange={changeDelivery} /></label>
                <input type="hidden" name="delivery_country" value="GB" />
                <small>This tab can restore delivery details for 30 minutes after your last edit.</small>
              </fieldset>
              {isNorthernIreland && <div className="notice" role="status">
                <p>{NI_DELIVERY_MESSAGE}</p><p>HolyHub is launching delivery to England, Scotland and Wales first.</p>
                <Link className="button button-secondary" href={`/shipping/northern-ireland?area=${encodeURIComponent(niPostcode.outward!)}`}>Request Northern Ireland shipping</Link>
              </div>}
              <label className="terms-consent">
                <input type="checkbox" name="accept_terms" checked={termsAccepted} onChange={event => setTermsAccepted(event.target.checked)} required />
                <span>I agree to the <Link href="/terms">Customer Terms</Link>, <Link href="/shipping">Shipping Policy</Link> and <Link href="/returns">Returns Policy</Link>.</span>
              </label>
              <button className="button button-primary checkout-button" type="submit" disabled={checking || !allSellerDetailsReady || isNorthernIreland}>{checking ? "Checking basket…" : !allSellerDetailsReady ? "Checking seller details…" : "Proceed to secure checkout"}</button>
            </form>
            {!isNorthernIreland && <p><Link href="/shipping/northern-ireland">Request Northern Ireland shipping</Link></p>}
            <p className="muted-small">Prices are rechecked securely before payment.</p>
              </>}
          </aside>
        </div>
      )}
    </section>
  );
}
