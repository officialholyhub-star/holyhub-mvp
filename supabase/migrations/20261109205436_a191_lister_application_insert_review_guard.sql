-- A-191: new browser applications must start without an admin review decision.
-- Requires 002_lister_applications.sql and 007_lister_review_workflow.sql.
-- ANDs with the existing own-user INSERT and C13 c13_adult_insert policies.
-- INSERT only: existing rows, grants and admin moderation UPDATEs are unchanged.
begin;

create policy a191_lister_applications_insert_pending
on public.lister_applications
as restrictive for insert to authenticated
with check (
  status = 'pending'::public.lister_application_status
  and reviewed_at is null
  and rejection_reason is null
);

commit;
