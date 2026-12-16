-- Stock price drop clearance report (owner, 16 Dec 2026): one row per live colour of every style code, per build day.
-- Filled by the daily job and the page's Rebuild; read by the Excel export on /stock-price-drop. Keeps 30 days.
begin;

create table if not exists public.stock_price_drop_colours (
  id               bigint generated always as identity primary key,
  run_date         date        not null,              -- IST date of the build; one snapshot per day (a rebuild replaces it)
  built_at         timestamptz not null,
  code             text        not null,              -- product (style) code, e.g. SDCP
  variant_code     text        not null,              -- colour-wise product code from the SKU, e.g. SDCPWH
  product_id       text        not null,
  title            text        not null,
  handle           text        not null,
  colours          integer     not null,              -- live colours in the style
  units            integer     not null,              -- current inventory across sizes
  sizes            integer     not null,
  sizes_in_stock   integer     not null,
  in_stock_rate    integer     not null,              -- % of sizes with stock
  sold_90d         integer     not null,              -- net units sold, last 90 complete IST days
  median_units     numeric     not null,              -- the style's typical colour
  median_sold_90d  numeric     not null,
  cover_days       integer,                           -- days of stock at the 90-day rate; null when nothing sold
  high_stock       boolean     not null,
  full_sizes       boolean     not null,
  low_sales        boolean     not null,
  all_match        boolean     not null,              -- all 3 conditions
  top2             boolean     not null,              -- the 2 matching colours with most units in the style
  action           text        not null,              -- cut | restore | keep | hand-edited | none
  price            integer     not null
);
create index if not exists stock_price_drop_colours_run_idx on public.stock_price_drop_colours (run_date desc, code);

-- server-only table: the Lister reads and writes it with the service role
alter table public.stock_price_drop_colours enable row level security;
revoke all on public.stock_price_drop_colours from anon, authenticated;

commit;
