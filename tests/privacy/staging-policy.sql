-- Model the staging-only difference found in the 27 December catalog.
drop policy storefronts_select_public on public.lister_storefronts;
create policy storefronts_select_private_lister_admin on public.lister_storefronts
 for select to authenticated using ((user_id=(select auth.uid()) and (select private.has_role('lister'))
 and (select private.c13_adult_confirmed())) or (select private.has_role('admin')));
