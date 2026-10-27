-- Lister DB: job row for the nightly customer count task (shop custom.customer_count). Idempotent.
insert into jobs (key, title, schedule, enabled)
values ('nightly.customer_count', 'Customer count', '30 20 * * *', true)
on conflict (key) do nothing;
