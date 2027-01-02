-- Operator review only. Stop requests externally and drain Auth work first.
-- Contain registration without reverting access checks or erasing seller data.
begin;
set local lock_timeout='5s';
update private.pilot_gate set enabled=false;
revoke execute on function public.claim_pilot_link(text,text,text),public.finish_pilot_link(text,uuid) from service_role;
update private.pilot_links set revoked_at=now(), recipient=null where completed_at is null and revoked_at is null;
select count(*) as incomplete_auth_changes_to_reconcile from private.pilot_links
 where claimed_at is not null and completed_at is null;
select count(*) as locked_members from private.pilot_invitations where sessions_after='infinity';
notify pgrst,'reload schema';
commit;
