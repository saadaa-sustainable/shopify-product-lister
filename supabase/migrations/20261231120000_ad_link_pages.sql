-- Ad links: the collection pages the team added as tabs (owner, 31 Dec 2026: "Add a page").
-- Only the handle and who added it are stored. The categories, rows and what a link opens come from the live page every time.
-- Removing a tab sets removed_at, so the row stays as history and links already made keep working (they live in Shopify).
-- Server-only table: the Lister reads and writes it with the service role, like every other table here.
begin;

create table if not exists public.ad_link_pages (
  handle      text        primary key,              -- the collection handle, also the page part of its short links
  title       text        not null,                 -- the collection's title when it was added
  added_by    text,                                 -- the signed-in person's email
  added_at    timestamptz not null default now(),
  removed_at  timestamptz,                          -- null = a live tab
  removed_by  text
);
create index if not exists ad_link_pages_live_idx on public.ad_link_pages (added_at) where removed_at is null;

alter table public.ad_link_pages enable row level security;
revoke all on public.ad_link_pages from anon, authenticated;

commit;
