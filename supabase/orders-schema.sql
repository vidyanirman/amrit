-- Editnex Order Management System
-- Run in Supabase SQL Editor. All customer/admin data is accessed through Edge Functions.

create extension if not exists pgcrypto;

create table if not exists public.editnex_orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  tracking_token_hash text not null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  service_code text not null,
  service_name text not null,
  amount_paise integer not null check (amount_paise > 0),
  requirements text not null default '',
  status text not null default 'order_placed'
    check (status in ('order_placed','confirmed','processing','work_in_progress','completed','cancelled')),
  payment_method text not null check (payment_method in ('online','manual')),
  payment_status text not null default 'pending'
    check (payment_status in ('pending','awaiting_verification','paid','failed','refunded')),
  payment_reference text,
  gateway_order_id text,
  gateway_payment_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.editnex_order_updates (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.editnex_orders(id) on delete cascade,
  status text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists editnex_orders_created_at_idx on public.editnex_orders(created_at desc);
create index if not exists editnex_orders_status_idx on public.editnex_orders(status);
create index if not exists editnex_order_updates_order_id_idx on public.editnex_order_updates(order_id, created_at);

alter table public.editnex_orders enable row level security;
alter table public.editnex_order_updates enable row level security;

-- No direct browser access. Only trusted Edge Functions using the service role may access these tables.
revoke all on public.editnex_orders from anon, authenticated;
revoke all on public.editnex_order_updates from anon, authenticated;

-- Public catalogue is intentionally static in the frontend and prices are revalidated server-side.
