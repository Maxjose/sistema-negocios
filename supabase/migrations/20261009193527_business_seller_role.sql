-- Commit the enum extension before using the new value in later migrations.
alter type public.user_role add value if not exists 'seller';
