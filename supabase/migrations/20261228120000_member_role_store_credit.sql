-- Store credit roles (web/lib/auth.ts): wallet = "Store credit", wallet_lead = "Store credit lead".
-- Run once before anyone gets either role; running it again does nothing.
-- A new enum value cannot be used in the transaction that adds it: keep any insert/update that uses
-- these two values out of this file.
alter type public.member_role add value if not exists 'wallet';
alter type public.member_role add value if not exists 'wallet_lead';
