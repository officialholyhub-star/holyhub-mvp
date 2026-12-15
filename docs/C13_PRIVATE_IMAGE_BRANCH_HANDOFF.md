# C13 — private-image preparation (NOT DEPLOYED)

**Active human:** Alea. **Base:** `97fc8d36df8470e07e86e8c03edb89364768074e` (`alea/ui-cleanup-a220-20261120`). **Working branch:** `alea/c13-private-image-prep-20261213`.

## Current state — verified 15 Dec 2026 (read-only)
- Staging Supabase project `holyhub-stage4-test` (`ueqwzpuiuidihzhtbmvo`) is active. Its migration history **already records** `20261213003430_c13_private_image_staging_20261213`, contrary to this handoff's earlier "not applied" wording.
- Both `product-images-private` and `lister-logos-private` buckets exist with `public = false`. The four intended `c13_private_*` Storage policies are present (owner insert/delete/read and approved-product read).
- No objects were observed in those private buckets. The pre-existing public `product-images` and `lister-logos` buckets still contain **22 + 1 = 23 objects**, and remain public. These legacy URLs are **not private**.
- The SQL source is now represented in `supabase/migrations/20261213003430_c13_private_image_staging_20261213.sql`, copied from the previously reviewed proposal for source-control reconciliation. **Do not run/replay it on staging**. Policy presence was read back; exact runtime function-body parity and complete role-permission behavior still require verification. Existing branch migration history has additional gaps outside this narrow reconciliation.
- No Netlify deployment or customer/seller access clearance has been established. Static code checks cannot substitute for staging role-based tests.

## Intended changes
- Private images in the two new storage buckets, gated by adult-confirmed owner or appropriately verified admin access. **Admin MFA/AAL2 must still be tested; an admin-role policy alone does not prove MFA gating.**
- Public retrieval only for associated approved, published products visible through `public.products` RLS; logos stay private at this stage. Verify storage object listing and download separately.
- Stable relative `/api/private-images/<bucket>/<seller-uuid>/<filename>` references in product/storefront records.
- Browser and bulk image uploads target private buckets; older public image references remain supported.
- Image GET uses session Supabase client and Storage RLS, never service_role.

## Remaining gates (separate approval required)
1. Confirm deployed Netlify branch and reconcile versioned migration with the actual applied SQL/function definition. Never reapply the already-recorded staging migration.
2. Perform controlled staging tests of anon/customer/owner/other lister/admin/age-unconfirmed roles, MFA/AAL2, object listing and downloads, and approved-only public reads.
3. Separately authorise private-site deployment and test uploads, previews, admin review, CSV, image edits/deletes, signed-out access and approved-only public assets.
4. Preserve the original 23 public objects. Any migration/depublication of historic images requires a separate reviewed plan and backups.

**Stop on:** divergent deployed branch, SQL/function mismatch, failed access tests, unexpected file changes, security regression or mismatched image reference. **No seller-invitation or public-launch clearance is implied.**
