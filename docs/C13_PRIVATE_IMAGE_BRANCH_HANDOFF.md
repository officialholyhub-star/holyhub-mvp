# C13 — private-image preparation (NOT DEPLOYED)

**Active human:** Alea. **Base:** `97fc8d36df8470e07e86e8c03edb89364768074e` (`alea/ui-cleanup-a220-20261120`). **Working branch:** `alea/c13-private-image-prep-20261213`.

## Intended changes
- New private `product-images-private` and `lister-logos-private` buckets with adult-confirmed owner and MFA admin access.
- Public retrieval only when an associated product is already approved, published and visible under `public.products` RLS. Logos remain owner/admin only while the private storefront stage continues.
- Stable relative `/api/private-images/<bucket>/<seller-uuid>/<filename>` references (not expiring signed URLs) in product/storefront records.
- Browser and bulk uploads route new images into private buckets; legacy public references remain supported.
- Image GET route uses session Supabase client and Storage RLS, never service_role.

## Deployment gates (separate approval required)
1. Review precise GitHub diff and staging schema, and confirm currently deployed Netlify branch.
2. Convert SQL draft into a versioned Supabase CLI migration. No direct execution of draft.
3. Separately authorise staging SQL; test anon/customer/owner/other lister/admin/age-unconfirmed storage RLS.
4. Separately authorise private-site deployment and test uploads, previews, admin review, CSV, image edits/deletes, signed-out access, and approved-only public assets.
5. Existing public buckets and 23 existing objects remain unchanged. Plan any historic URL/image migration separately with backups; current legacy URLs remain exposed.

**Stop on:** divergent deployed branch, changed SQL helpers, failed access tests, unexpected file changes, security regression or mismatched image reference. No seller-invitation clearance implied.
