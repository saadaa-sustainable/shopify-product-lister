-- Performance role (web/lib/auth.ts): opens Ad links and nothing else.
-- Run once before anyone gets the role; running it again does nothing. Sign-in reads the team sheet, so without
-- this only the members mirror in this database misses the change.
-- A new enum value cannot be used in the transaction that adds it: keep any insert/update that uses it out of this file.
alter type public.member_role add value if not exists 'performance';
