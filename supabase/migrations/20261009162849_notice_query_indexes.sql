begin;
create index business_notices_created_by_idx on public.business_notices(created_by);
create index notice_receipts_confirmed_by_idx on public.notice_receipts(confirmed_by);
commit;
