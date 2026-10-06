-- Lister DB (project shopify-product-lister): job row for the nightly Broken Inventory task.
-- job_runs.job_key has a FK to jobs.key, so the nightly's child run 'nightly.broken_inventory'
-- needs this row before its first run is recorded. Idempotent.
insert into jobs (key, title, schedule, enabled)
values ('nightly.broken_inventory', 'Broken Inventory collection', '30 20 * * *', true)
on conflict (key) do nothing;
