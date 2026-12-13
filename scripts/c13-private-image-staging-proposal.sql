-- C13 STAGING PROPOSAL ONLY. NOT APPLIED.
-- First review and generate an official Supabase CLI numbered migration.
-- Keep the existing public buckets and their currently saved objects untouched.
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES
('product-images-private','product-images-private',false,5242880,ARRAY['image/jpeg','image/png','image/webp','image/avif']),
('lister-logos-private','lister-logos-private',false,5242880,ARRAY['image/jpeg','image/png','image/webp','image/avif'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "c13_private_images_insert_owner" ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
 bucket_id IN ('product-images-private','lister-logos-private')
 AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
 AND (SELECT private.has_role('lister'::public.app_role))
 AND (SELECT private.c13_adult_confirmed())
);
CREATE POLICY "c13_private_images_delete_owner" ON storage.objects
FOR DELETE TO authenticated USING (
 bucket_id IN ('product-images-private','lister-logos-private')
 AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
 AND (SELECT private.has_role('lister'::public.app_role))
 AND (SELECT private.c13_adult_confirmed())
);
CREATE POLICY "c13_private_images_read_owner_admin" ON storage.objects
FOR SELECT TO authenticated USING (
 bucket_id IN ('product-images-private','lister-logos-private')
 AND (
  ((storage.foldername(name))[1] = (SELECT auth.uid())::text
   AND (SELECT private.has_role('lister'::public.app_role))
   AND (SELECT private.c13_adult_confirmed()))
  OR (SELECT private.has_role('admin'::public.app_role))
 )
);
-- Public access only when the product is approved/published and visible through
-- public.products RLS (seller identity, dispatch and accepted terms gates).
CREATE POLICY "c13_private_approved_products_read" ON storage.objects
FOR SELECT TO anon, authenticated USING (
 bucket_id = 'product-images-private'
 AND EXISTS (
  SELECT 1 FROM public.products p
  WHERE p.is_published = true
   AND p.review_status = 'approved'::public.product_review_status
   AND (
    p.image_url = '/api/private-images/product-images-private/' || storage.objects.name
    OR EXISTS (SELECT 1 FROM public.product_images pi
               WHERE pi.product_id = p.id
                AND pi.image_url = '/api/private-images/product-images-private/' || storage.objects.name)
   )
 )
);

CREATE OR REPLACE FUNCTION private.replace_product_gallery(p_product_id uuid, p_images text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  product_row public.products;
  previous_images text[];
begin
  if not (select private.c13_adult_confirmed()) then
    raise exception 'Adult confirmation is required.' using errcode = '42501';
  end if;
  if auth.uid() is null or not (select private.has_role('lister')) then
    raise exception 'Lister access is required.';
  end if;
  select * into product_row from public.products
  where id = p_product_id and lister_user_id = auth.uid() for update;
  if not found then raise exception 'Product not found.'; end if;
  select coalesce(array_agg(image_url order by sort_order),
    case when product_row.image_url is null then array[]::text[] else array[product_row.image_url] end)
  into previous_images from public.product_images where product_id = p_product_id;
  if p_images is null or cardinality(p_images) > 5
    or cardinality(p_images) <> (select count(distinct url) from unnest(p_images) url)
    or exists (select 1 from unnest(p_images) url where url is null or char_length(url) not between 1 and 500
      or (not (url = any(previous_images)) and (url !~ (
        '^https?://[^/]+/storage/v1/object/public/product-images/' || auth.uid()::text || '/[A-Za-z0-9_.-]+))
    or (product_row.is_published and cardinality(p_images) = 0) then
    raise exception 'Choose up to five owned images; submission requires an image.';
  end if;
  if previous_images is distinct from p_images then
    -- Capture the old gallery before replacing rows, including changes beyond
    -- the cover. The existing trigger retains the first approved snapshot.
    update public.products set image_url = p_images[1], gallery_revision = gallery_revision + 1,
      updated_at = now() where id = p_product_id;
  end if;
  delete from public.product_images where product_id = p_product_id;
  insert into public.product_images(product_id, image_url, sort_order)
  select p_product_id, url, ordinal - 1 from unnest(p_images) with ordinality as images(url, ordinal);
end;
$function$
)
        AND url !~ (
        '^/api/private-images/product-images-private/' || auth.uid()::text || '/[A-Za-z0-9_.-]+))
    or (product_row.is_published and cardinality(p_images) = 0) then
    raise exception 'Choose up to five owned images; submission requires an image.';
  end if;
  if previous_images is distinct from p_images then
    -- Capture the old gallery before replacing rows, including changes beyond
    -- the cover. The existing trigger retains the first approved snapshot.
    update public.products set image_url = p_images[1], gallery_revision = gallery_revision + 1,
      updated_at = now() where id = p_product_id;
  end if;
  delete from public.product_images where product_id = p_product_id;
  insert into public.product_images(product_id, image_url, sort_order)
  select p_product_id, url, ordinal - 1 from unnest(p_images) with ordinality as images(url, ordinal);
end;
$function$
))))
    or (product_row.is_published and cardinality(p_images) = 0) then
    raise exception 'Choose up to five owned images; submission requires an image.';
  end if;
  if previous_images is distinct from p_images then
    -- Capture the old gallery before replacing rows, including changes beyond
    -- the cover. The existing trigger retains the first approved snapshot.
    update public.products set image_url = p_images[1], gallery_revision = gallery_revision + 1,
      updated_at = now() where id = p_product_id;
  end if;
  delete from public.product_images where product_id = p_product_id;
  insert into public.product_images(product_id, image_url, sort_order)
  select p_product_id, url, ordinal - 1 from unnest(p_images) with ordinality as images(url, ordinal);
end;
$function$
;
