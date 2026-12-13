// Stable image references. Actual access is checked by Supabase Storage RLS per request.
export const PRIVATE_PRODUCT_BUCKET = "product-images-private" as const;
export const PRIVATE_LOGO_BUCKET = "lister-logos-private" as const;
export type PrivateImageBucket = typeof PRIVATE_PRODUCT_BUCKET | typeof PRIVATE_LOGO_BUCKET;
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const refRe = new RegExp("^/api/private-images/(product-images-private|lister-logos-private)/(" + uuid + ")/([A-Za-z0-9_.-]+)$", "i");
export function privateImageReference(bucket: PrivateImageBucket, ownerId: string, filename: string) {
  if (!new RegExp("^" + uuid + "$", "i").test(ownerId)
    || !/^[A-Za-z0-9_.-]+$/.test(filename) || filename === "." || filename === "..") throw new Error("Invalid image path");
  return "/api/private-images/" + bucket + "/" + ownerId + "/" + filename;
}
export function parsePrivateImageReference(value: string) {
  const match = refRe.exec(value);
  if (!match || match[3] === "." || match[3] === "..") return null;
  const [, bucket, ownerId, filename] = match;
  return { bucket: bucket as PrivateImageBucket, ownerId, filename, path: ownerId + "/" + filename };
}
