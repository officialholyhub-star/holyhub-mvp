"use server";

import { PRIVATE_PILOT } from "@/lib/private-pilot";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/require-user";
import { parsePrice, parseStockQuantity, isValidHttpUrl } from "@/lib/product-validation";
import { orderedProductImages, ownedProductImagePath, validProductImages } from "@/lib/product-images";
import { isAllowedProductCategory } from "@/lib/product-categories";
import { APPAREL_SIZES, hasAvailableApparelStock, hasValidApparelStock } from "@/lib/product-variants";

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function messageUrl(path: string, kind: "error" | "message", message: string) {
  return `${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(message)}`;
}

export type StorefrontFormState = { error: string };

function variantValues(formData: FormData, categoryType: string, isPublished: boolean) {
  if (categoryType !== "Apparel") return { sizes: [], stockQuantities: [] };
  const stockQuantities = APPAREL_SIZES.map((size) => parseStockQuantity(clean(formData.get(`variant_${size}`))));
  return stockQuantities.some((quantity) => quantity === null)
    || !hasValidApparelStock(stockQuantities as number[])
    || (isPublished && !hasAvailableApparelStock(stockQuantities as number[]))
    ? null
    : { sizes: [...APPAREL_SIZES], stockQuantities: stockQuantities as number[] };
}

function productValues(formData: FormData, userId: string, existingImages: readonly string[] = [], existingCategory?: string) {
  const name = clean(formData.get("name"));
  const description = clean(formData.get("description"));
  const categoryType = clean(formData.get("category_type"));
  const priceValue = clean(formData.get("price"));
  const imageUrl = clean(formData.get("image_url"));
  const stockQuantityValue = clean(formData.get("stock_quantity"));
  const price = parsePrice(priceValue);
  const stockQuantity = parseStockQuantity(stockQuantityValue);
  const sizeGuideUrl = clean(formData.get("size_guide_url"));
  const isPublished = !PRIVATE_PILOT && formData.get("publication_action") === "publish";

  const imageIsAllowed = !imageUrl || existingImages.includes(imageUrl) || ownedProductImagePath(imageUrl, userId) !== null;
  if (!name || name.length > 150 || !description || description.length > 1000 || !isAllowedProductCategory(categoryType, existingCategory) || price === null || stockQuantity === null || imageUrl.length > 500 || sizeGuideUrl.length > 500 || !isValidHttpUrl(sizeGuideUrl) || !imageIsAllowed) {
    return null;
  }

  return { name, description, category_type: categoryType, price, currency: "GBP", image_url: imageUrl || null, size_guide_url: sizeGuideUrl || null, stock_quantity: stockQuantity, is_published: isPublished };
}

function productFieldError(formData: FormData) {
  if (!clean(formData.get("name")) || clean(formData.get("name")).length > 150) return "Enter a product name of up to 150 characters.";
  if (!clean(formData.get("description")) || clean(formData.get("description")).length > 1000) return "Enter a description of up to 1,000 characters.";
  if (parsePrice(clean(formData.get("price"))) === null) return "Enter a valid price in pounds, with up to two decimal places.";
  if (parseStockQuantity(clean(formData.get("stock_quantity"))) === null) return "Enter stock as a whole number of zero or more.";
  if (clean(formData.get("category_type")) === "Apparel" && APPAREL_SIZES.some(size => parseStockQuantity(clean(formData.get(`variant_${size}`))) === null)) return "Enter stock for every size as a whole number of zero or more.";
  if (!isValidHttpUrl(clean(formData.get("size_guide_url")))) return "Enter a valid size guide link, or leave it blank.";
  return null;
}

function submittedImages(formData: FormData) {
  const images = formData.getAll("image_urls").filter((value): value is string => typeof value === "string").map(value => value.trim());
  return formData.get("gallery_present") === "1" ? images : clean(formData.get("image_url")) ? [clean(formData.get("image_url"))] : [];
}

export async function syncProduct(formData: FormData) {
  const { supabase, user } = await requireRole("lister");
  const workingId = clean(formData.get("working_id"));
  const revision = Number(formData.get("working_version"));
  const images = submittedImages(formData);
  if (!validProductImages(images, user.id) || images.some(url => !url.startsWith("/api/private-images/product-images-private/"))) {
    return null;
  }
  const keys = ["draft_step", "name", "description", "category_type", "price", "stock_quantity", "size_guide_url", ...APPAREL_SIZES.map(size => `variant_${size}`)];
  const fields = Object.fromEntries(keys.map(key => [key, clean(formData.get(key))]));
  const drafts = supabase.from("product_working_drafts");
  const write = workingId
    ? drafts.update({ fields, images }).eq("user_id", user.id).eq("id", workingId).eq("revision", revision)
    : drafts.insert({ user_id: user.id, fields, images });
  const result = await write.select("id, revision").single();
  return result.error ? null : result.data;
}

export async function createProduct(formData: FormData) {
  const { supabase, user } = await requireRole("lister");
  const workingId = clean(formData.get("working_id"));
  const revision = Number(formData.get("working_version"));
  const newProductPath = workingId ? `/lister/products/new?draft=${encodeURIComponent(workingId)}` : formData.get("onboarding") === "1" ? "/lister/products/new?onboarding=1" : "/lister/products/new";
  const images = submittedImages(formData);
  if (formData.get("publication_action") === "incomplete") {
    if (!await syncProduct(formData)) redirect(messageUrl(newProductPath, "error", "Draft could not be saved. Check private uploads and changes on another device."));
    revalidatePath("/lister/products");
    redirect(`/lister/products?message=Incomplete%20draft%20saved.&saved=${encodeURIComponent(workingId || "new")}`);
  }
  if (PRIVATE_PILOT && formData.get("publication_action") === "publish") redirect("/lister/products?error=Private%20drafts%20only");
  if (formData.get("publication_action") === "publish" && !images.length) {
    redirect(messageUrl(newProductPath, "error", "Add at least one product image before submitting this product for review."));
  }
  formData.set("image_url", images[0] ?? "");
  const fieldError = productFieldError(formData);
  if (fieldError) redirect(messageUrl(newProductPath, "error", fieldError));
  const values = productValues(formData, user.id);
  const variants = variantValues(formData, values?.category_type ?? "", values?.is_published ?? false);
  if (!values || !variants || !validProductImages(images, user.id)) redirect(messageUrl(newProductPath, "error", "Complete the product fields, images and size stock with valid values."));
  const { error } = await supabase.rpc(workingId ? "finish_working_draft" : "save_product_with_images", {
    ...(workingId ? { p_id: workingId, p_revision: revision } : { p_product_id: null }), p_values: values, p_images: images,
    p_sizes: variants.sizes, p_stock_quantities: variants.stockQuantities,
  });
  if (error) redirect(messageUrl(newProductPath, "error", "We couldn't save your product. Your previous images have not been removed."));
  revalidatePath("/lister/products");
  revalidatePath("/marketplace");
  revalidatePath("/");
  revalidatePath(`/lister/storefront/${user.id}`);
  if (formData.get("onboarding") === "1" && values.is_published) redirect("/lister/onboarding/success?saved=new");
  redirect(`/lister/products?message=Product%20created.&saved=${encodeURIComponent(workingId || "new")}`);
}

export async function updateProduct(formData: FormData) {
  const productId = clean(formData.get("product_id"));
  const { supabase, user } = await requireRole("lister");
  if (!productId) redirect(messageUrl("/lister/products", "error", "Complete the product fields with valid values."));
  const { data: existingProduct, error: lookupError } = await supabase.from("products")
    .select("image_url, category_type, product_images(image_url, sort_order)").eq("id", productId).eq("lister_user_id", user.id).maybeSingle();
  if (lookupError || !existingProduct) redirect(messageUrl("/lister/products", "error", "We couldn't update that product."));
  // Archive only changes visibility: unsaved form edits and stock cannot overwrite the listing.
  if (formData.get("publication_action") === "archive") {
    const { data: archived, error } = await supabase.from("products")
      .update({ is_published: false, updated_at: new Date().toISOString() })
      .eq("id", productId).eq("lister_user_id", user.id).select("id").maybeSingle();
    if (error || !archived) redirect(messageUrl(`/lister/products/${productId}/edit`, "error", "We couldn't archive that product."));
    for (const path of ["/lister/products", `/products/${productId}`, "/marketplace", "/account/favourites", "/", `/lister/storefront/${user.id}`]) revalidatePath(path);
    redirect("/lister/products?message=Product%20archived.%20It%20is%20hidden%20and%20saved%20as%20a%20draft.");
  }
  const images = submittedImages(formData);
  const existingImages = orderedProductImages(existingProduct.product_images, existingProduct.image_url);
  if (PRIVATE_PILOT && formData.get("publication_action") === "publish") redirect("/lister/products?error=Private%20drafts%20only");
  if (formData.get("publication_action") === "publish" && !images.length) {
    redirect(messageUrl(`/lister/products/${productId}/edit`, "error", "Add at least one product image before submitting this product for review."));
  }
  formData.set("image_url", images[0] ?? "");
  const fieldError = productFieldError(formData);
  if (fieldError) redirect(messageUrl(`/lister/products/${productId}/edit`, "error", fieldError));
  const values = productValues(formData, user.id, existingImages, existingProduct.category_type);
  const variants = variantValues(formData, values?.category_type ?? "", values?.is_published ?? false);
  if (!values || !variants || !validProductImages(images, user.id, existingImages)) redirect(messageUrl(`/lister/products/${productId}/edit`, "error", "Complete the product fields, images and size stock with valid values."));
  const { error } = await supabase.rpc("save_product_with_images", {
    p_product_id: productId, p_values: values, p_images: images,
    p_sizes: variants.sizes, p_stock_quantities: variants.stockQuantities,
  });
  if (error) redirect(messageUrl(`/lister/products/${productId}/edit`, "error", "We couldn't save your product. Your previous images have not been removed."));
  // Persisted files are retained: review snapshots and other listings may still
  // reference them. Only unsaved uploads are discarded in the uploader.
  revalidatePath("/lister/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath("/marketplace");
  revalidatePath("/account/favourites");
  revalidatePath("/");
  revalidatePath(`/lister/storefront/${user.id}`);
  redirect(`/lister/products?message=Product%20updated.&saved=${encodeURIComponent(productId)}`);
}

export async function deleteProduct(formData: FormData) {
  const productId = clean(formData.get("product_id"));
  const { supabase, user } = await requireRole("lister");
  if (!productId) redirect(messageUrl("/lister/products", "error", "That product could not be found."));
  const { error } = await supabase.from("products").delete().eq("id", productId).eq("lister_user_id", user.id);
  if (error) redirect(messageUrl("/lister/products", "error", "We couldn't delete that product."));
  revalidatePath("/lister/products");
  revalidatePath("/marketplace");
  redirect("/lister/products?message=Product%20deleted.");
}