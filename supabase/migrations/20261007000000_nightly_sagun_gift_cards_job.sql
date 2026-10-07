-- Lister DB (project shopify-product-lister): job row for the nightly Saadaa Sagun gift card task.
-- job_runs.job_key has a FK to jobs.key, so the nightly's child run 'nightly.sagun_gift_cards'
-- needs this row before its first run is recorded. Idempotent.
insert into jobs (key, title, schedule, enabled)
values ('nightly.sagun_gift_cards', 'Saadaa Sagun gift cards', '30 20 * * *', true)
on conflict (key) do nothing;
