-- Lister DB (project shopify-product-lister): job row for the nightly Dhanteras page snapshots task.
-- startRun registers an unknown key with its key as title; this gives it its name before the first run.
-- Idempotent.
insert into jobs (key, title, schedule, enabled)
values ('nightly.dhv2_snapshots', 'Dhanteras page snapshots', '30 20 * * *', true)
on conflict (key) do nothing;
