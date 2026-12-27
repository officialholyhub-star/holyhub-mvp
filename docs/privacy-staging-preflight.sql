-- Read-only. Staging project ueqwzpuiuidihzhtbmvo. Any false result stops rollout.
begin read only;
with checks as (with items as (
 select 'col:'||table_name||'.'||column_name k,udt_name||is_nullable v from information_schema.columns where table_schema='public'
 union all select 'policy:'||tablename||'.'||policyname,concat(cmd,roles,permissive,qual,with_check) from pg_policies where schemaname in ('public','storage')
 union all select 'fn:'||oid::regprocedure::text,concat(prosecdef,prosrc) from pg_proc where pronamespace in ('private'::regnamespace,'public'::regnamespace) and prokind='f'
 union all select 'trigger:'||tgrelid::regclass||'.'||tgname,pg_get_triggerdef(oid) from pg_trigger where not tgisinternal and tgrelid in(select oid from pg_class where relnamespace='public'::regnamespace)
) select k,md5(regexp_replace(v,'[[:space:]]','','g')) d from items order by 1)
select count(*)=387 and md5(string_agg(k||'='||d,',' order by k collate "C"))='da1ae8a12d7f005c53655e68a16810c8' as baseline_matches from checks;
select string_agg(version,',' order by version)='20260914110602,20260914110619,20260914110723,20260914110746,20260914110804,20260914110822,20260914110836,20260914110858,20260926215728,20260926215733,20260926220418,20260926223035,20260926223135,20260926232216,20260927182909,20261001191931,20261001191943,20261001191955,20261001192004,20261001192014,20261001192025,20261001192033,20261001193007,20261001195729,20261002123924,20261007141642,20261009211224,20261017202221,20261017202301,20261017202315,20261017202338,20261017203353,20261018172124,20261018203559,20261027153357,20261028222500,20261030124710,20261109134822,20261109141457,20261109205436,20261213003430' as history_matches
from supabase_migrations.schema_migrations;
select count(*)=4 and bool_and(b.public=expected.visible and expected.files=(select count(*) from storage.objects o where o.bucket_id=b.id)) as buckets_match
from (values ('product-images',true,22),('lister-logos',true,1),('product-images-private',false,0),('lister-logos-private',false,0)) expected(bucket,visible,files)
join storage.buckets b on b.id=expected.bucket;
rollback;
