-- Operator only, after the private pilot changes. Returns no seller text,
-- emails, addresses, object keys or customer records. Keep case IDs private.
begin read only;
set local statement_timeout = '10s';
select c.id as case_id, c.requested_at, c.closed_at, c.erase_due_at, c.review_on,
       c.retention_reason, c.minimized_at, c.auth_removed_at,
       c.erase_due_at <= (now() at time zone 'UTC') and c.auth_removed_at is null as erasure_due,
       c.review_on <= current_date as retention_review_due,
       exists(select from private.pilot_invitations i where i.user_id=c.subject
              and i.revoked_at is null and i.expires_at>now()) as has_unrevoked_invite,
       exists(select from public.lister_progress p where p.user_id=c.subject
              and p.shop_draft is not null) as has_shop_draft,
       (select count(*) from public.product_working_drafts d where d.user_id=c.subject) as product_drafts,
       (select count(*) from public.products p where p.lister_user_id=c.subject) as products,
       (select count(*) from storage.objects o where o.owner_id=c.subject::text
          or split_part(o.name,'/',1)=c.subject::text) as files_to_review
from private.closure_requests c
where c.auth_removed_at is null or c.review_on is not null
order by c.review_on nulls last, c.erase_due_at nulls last, c.requested_at;
select count(*) as expired_or_revoked_with_drafts
from private.pilot_invitations i
where (i.expires_at <= now() or i.revoked_at is not null)
  and (exists(select from public.lister_progress p where p.user_id=i.user_id and p.shop_draft is not null)
    or exists(select from public.product_working_drafts d where d.user_id=i.user_id));
-- After pilot-registration.sql. No link secrets or email addresses.
select purpose,
 count(*) filter(where claimed_at is null and expires_at<=now() and recipient is not null) as expired_to_minimize,
 count(*) filter(where claimed_at is not null and completed_at is null) as reconcile_before_cleanup,
 count(*) filter(where completed_at is not null or revoked_at is not null) as review_for_removal
from private.pilot_links group by purpose;
select count(*) as locked_after_reset from private.pilot_invitations where sessions_after='infinity';
rollback;
