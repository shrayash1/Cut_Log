-- Diary rows: one table with the same shape as the phone's local store, so sync is one code path.
create sequence public.diary_rev;
create table public.diary_rows (
  user_id    uuid   not null references auth.users (id) on delete cascade,
  collection text   not null check (collection in ('entry', 'meal', 'weight', 'day', 'profile', 'water', 'watergoal', 'notify', 'habits', 'nudge', 'body')),
  id         text   not null check (length(id) between 1 and 120),
  data       jsonb  not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000),
  updated_at bigint not null,            -- client clock, ms; decides which edit is newer
  deleted    boolean not null default false,
  rev        bigint not null,            -- server order; the sync cursor
  primary key (user_id, collection, id)
);
create index diary_rows_pull on public.diary_rows (user_id, rev);
alter table public.diary_rows enable row level security;
create policy "read own rows" on public.diary_rows for select to authenticated using (user_id = (select auth.uid()));
-- No write policies: writes go through push_rows, which enforces newest-wins.
revoke all on public.diary_rows from anon, authenticated;
grant select on public.diary_rows to authenticated;

create function public.push_rows(rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n integer; horizon bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint + 300000;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'send an array of at most 500 rows'; end if;
  -- one writer per user, so revs commit in order and a reader's cursor can't skip a row
  perform pg_advisory_xact_lock(hashtextextended(me::text, 1));
  if (select count(*) from public.diary_rows where user_id = me) > 200000 then raise exception 'storage limit reached'; end if;
  insert into public.diary_rows as d (user_id, collection, id, data, updated_at, deleted, rev)
  select distinct on (r->>'collection', r->>'id')
    me, r->>'collection', r->>'id', r->'data', least((r->>'updatedAt')::bigint, horizon), (r->>'deleted') in ('1', 'true'), nextval('public.diary_rev')
  from jsonb_array_elements(rows) r
  order by r->>'collection', r->>'id', (r->>'updatedAt')::bigint desc
  on conflict (user_id, collection, id) do update
    set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, rev = excluded.rev
    where excluded.updated_at > d.updated_at;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.push_rows(jsonb) from public, anon;
grant execute on function public.push_rows(jsonb) to authenticated;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- AI and food-lookup usage: limits, spend and errors. Only the Edge Functions (service role) can touch it.
create table public.api_calls (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users (id) on delete set null,
  ip_hash    text,
  kind       text not null check (kind in ('scan', 'coach', 'body', 'food')),
  status     text not null default 'pending' check (status in ('pending', 'ok', 'error')),
  provider   text, model text, error text,
  tokens_in  integer not null default 0,
  tokens_out integer not null default 0,
  cost_usd   numeric(12, 6) not null default 0,
  created_at timestamptz not null default now()
);
create index api_calls_user on public.api_calls (user_id, kind, created_at);
create index api_calls_ip on public.api_calls (ip_hash, kind, created_at);
create index api_calls_time on public.api_calls (created_at);
alter table public.api_calls enable row level security;
revoke all on public.api_calls from anon, authenticated;

-- Checks every limit and books the call in one step, so parallel requests can't slip past.
-- Failed calls still count towards the per-minute limits but not the daily allowance.
create function public.reserve_call(p_user uuid, p_ip text, p_kind text, p_per_minute int, p_per_day int, p_ip_per_day int, p_budget_usd numeric)
returns table (call_id bigint, refused text, remaining int)
language plpgsql security definer set search_path = '' as $$
declare used int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('api_calls', 2));
  if (select count(*) from public.api_calls where user_id = p_user and kind = p_kind and created_at > now() - interval '1 minute') >= p_per_minute then
    return query select null::bigint, 'slow_down', 0; return; end if;
  select count(*) into used from public.api_calls where user_id = p_user and kind = p_kind and status <> 'error' and created_at >= date_trunc('day', now());
  if used >= p_per_day then return query select null::bigint, 'daily_limit', 0; return; end if;
  if p_ip is not null and (select count(*) from public.api_calls where ip_hash = p_ip and kind = p_kind and status <> 'error' and created_at >= date_trunc('day', now())) >= p_ip_per_day then
    return query select null::bigint, 'daily_limit', 0; return; end if;
  if p_kind <> 'food' and (select coalesce(sum(cost_usd), 0) from public.api_calls where created_at >= date_trunc('month', now())) >= p_budget_usd then
    return query select null::bigint, 'budget', 0; return; end if;
  insert into public.api_calls (user_id, ip_hash, kind) values (p_user, p_ip, p_kind) returning id into new_id;
  return query select new_id, null::text, p_per_day - used - 1;
end $$;
revoke all on function public.reserve_call(uuid, text, text, int, int, int, numeric) from public, anon, authenticated;
grant execute on function public.reserve_call(uuid, text, text, int, int, int, numeric) to service_role;
grant select, update on public.api_calls to service_role;

create view public.api_daily_cost with (security_invoker = true) as
  select created_at::date as day, kind, provider, model, count(*) as calls, count(*) filter (where status = 'error') as errors,
         sum(tokens_in) as tokens_in, sum(tokens_out) as tokens_out, sum(cost_usd) as cost_usd
  from public.api_calls group by 1, 2, 3, 4;
revoke all on public.api_daily_cost from anon, authenticated;

create table public.food_cache (key text primary key, value jsonb not null, created_at timestamptz not null default now());
alter table public.food_cache enable row level security;
revoke all on public.food_cache from anon, authenticated;
grant select, insert, update, delete on public.food_cache to service_role;
