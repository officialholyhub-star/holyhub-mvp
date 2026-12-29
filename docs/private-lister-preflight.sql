-- Read-only. Only the approved staging project after phase A should pass.
-- Require every value true. This cannot certify access isolation or recovery.
begin read only;
select
 (select string_agg(version,',' order by version)='20260914110602,20260914110619,20260914110723,20260914110746,20260914110804,20260914110822,20260914110836,20260914110858,20260926215728,20260926215733,20260926220418,20260926223035,20260926223135,20260926232216,20260927182909,20261001191931,20261001191943,20261001191955,20261001192004,20261001192014,20261001192025,20261001192033,20261001193007,20261001195729,20261002123924,20261007141642,20261009211224,20261017202221,20261017202301,20261017202315,20261017202338,20261017203353,20261018172124,20261018203559,20261019105706,20261020112737,20261020195527,20261023144733,20261024073605,20261027153357,20261028222500,20261030124710,20261109134822,20261109141457,20261109205436,20261213003430,20261216144515,20261227000100,20261228000100,20261228000200'
  from supabase_migrations.schema_migrations) as exact_phase_a_history,
 to_regprocedure('private.account_active()') is not null
   and to_regprocedure('private.c13_adult_confirmed()') is not null
   and to_regprocedure('private.close_reviewed_account(uuid,text)') is not null as phase_a_helpers,
 exists(select from pg_trigger where tgrelid='public.products'::regclass
   and tgname='products_set_lister_review_status' and tgtype=23 and tgenabled='O'
   and tgfoid=to_regprocedure('private.set_lister_product_review_status()')) as original_guard,
 exists(select from information_schema.columns where table_schema='storage'
   and table_name='objects' and column_name='owner_id' and data_type='text') as storage_owner,
 (select count(*)=2 from storage.buckets where id in ('product-images-private','lister-logos-private') and not public)
   and not exists(select from storage.objects where bucket_id in ('product-images-private','lister-logos-private')) as private_buckets_empty,
 to_regclass('public.lister_returns_addresses') is null
   and to_regclass('private.pilot_uploads') is null
   and to_regprocedure('public.claim_pilot_cleanup(text,text)') is null
   and not exists(select from pg_policies where policyname like 'pilot_%')
   and not exists(select from pg_trigger where tgname like 'pilot_%')
   and not exists(select from pg_proc where pronamespace='private'::regnamespace and proname like 'pilot_%') as no_pilot_collision;
rollback;
