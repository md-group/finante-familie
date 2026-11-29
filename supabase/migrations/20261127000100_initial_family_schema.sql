-- Initial schema and access controls. Keep this before the incremental migrations.
begin;

create table if not exists public.transactions (
  id text primary key,
  d text not null,
  t text not null,
  a numeric not null,
  c text not null,
  acc text not null,
  cat text not null,
  n text default '',
  created_at timestamptz default now()
);

create table if not exists public.app_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz default now()
);

-- 1. Family roles table (source of truth for admin vs member)
create table if not exists public.family_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);

alter table public.family_members enable row level security;
revoke all on table public.family_members from anon, public, authenticated;
grant select on table public.family_members to authenticated;

drop policy if exists "Users can read own family role" on public.family_members;
create policy "Users can read own family role"
  on public.family_members
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 2. Track who created each transaction
alter table public.transactions
  add column if not exists created_by uuid default auth.uid();

-- 3. Non-sensitive version table so members get Realtime refresh signals
--    without having direct SELECT access to app_state
create table if not exists public.app_state_version (
  id text primary key,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);

insert into public.app_state_version (id, version)
values ('state', 1)
on conflict (id) do nothing;

alter table public.app_state_version enable row level security;
revoke all on table public.app_state_version from anon, public, authenticated;
grant select on table public.app_state_version to authenticated;

drop policy if exists "Family members can read state version" on public.app_state_version;
create policy "Family members can read state version"
  on public.app_state_version
  for select
  to authenticated
  using (
    exists (
      select 1 from public.family_members fm
      where fm.user_id = (select auth.uid())
    )
  );

create or replace function public.bump_app_state_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.app_state_version (id, version, updated_at)
  values (new.id, 1, now())
  on conflict (id) do update
    set version = public.app_state_version.version + 1,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_bump_app_state_version on public.app_state;
create trigger trg_bump_app_state_version
  after insert or update on public.app_state
  for each row
  execute function public.bump_app_state_version();

-- 3b. Keep a revision on the shared JSON document. Updates must go through
-- patch_app_state(), which merges only changed top-level sections.
alter table public.app_state
  add column if not exists version bigint not null default 0;

-- 4. Role & permission helper functions
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.family_members fm
    where fm.user_id = (select auth.uid())
      and fm.role = 'admin'
  );
$$;

create or replace function public.is_family_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.family_members fm
    where fm.user_id = (select auth.uid())
      and fm.role = 'member'
  );
$$;

create or replace function public.member_has_section(section_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  ma jsonb;
  default_val boolean;
begin
  select data->'memberAccess' into ma
  from public.app_state
  where id = 'state';

  if ma is null then
    return section_key not in ('investments', 'reports');
  end if;

  if coalesce((ma->>'enabled')::boolean, true) = false then
    return false;
  end if;

  default_val := section_key not in ('investments', 'reports');
  return coalesce((ma->'sections'->>section_key)::boolean, default_val);
end;
$$;

create or replace function public.member_can_read_transactions()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_family_member()
    and (
      public.member_has_section('sum')
      or public.member_has_section('accountsRo')
      or public.member_has_section('budgetsRo')
      or public.member_has_section('cat')
      or public.member_has_section('txList')
      or public.member_has_section('reports')
    );
$$;

revoke all on function public.bump_app_state_version() from public, anon, authenticated;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_family_member() from public, anon;
revoke all on function public.member_has_section(text) from public, anon;
revoke all on function public.member_can_read_transactions() from public, anon;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_family_member() to authenticated;
grant execute on function public.member_has_section(text) to authenticated;
grant execute on function public.member_can_read_transactions() to authenticated;

create or replace function public.patch_app_state(changes jsonb, expected_version bigint)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  current_version bigint;
  next_version bigint;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if changes is null or jsonb_typeof(changes) <> 'object' then
    raise exception 'invalid_state_patch' using errcode = '22023';
  end if;

  select version into current_version
  from public.app_state
  where id = 'state'
  for update;

  if not found then
    if expected_version <> 0 then
      raise exception 'app_state_conflict' using errcode = 'P0001';
    end if;
    insert into public.app_state (id, data, version, updated_at)
    values ('state', changes, 1, now())
    returning version into next_version;
    return next_version;
  end if;

  if current_version <> expected_version then
    raise exception 'app_state_conflict' using errcode = 'P0001';
  end if;

  update public.app_state
  set data = coalesce(data, '{}'::jsonb) || changes,
      version = version + 1,
      updated_at = now()
  where id = 'state'
  returning version into next_version;

  return next_version;
end;
$$;

revoke all on function public.patch_app_state(jsonb, bigint) from public, anon;
grant execute on function public.patch_app_state(jsonb, bigint) to authenticated;

-- 5. Filtered RPC for member state (hides private sections at DB level)
create or replace function public.get_member_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := (select auth.uid());
  user_role text;
  st jsonb;
  ma jsonb;
  sec jsonb;
  enabled boolean;
  res jsonb;
  allow_accounts boolean;
  allow_tx_add boolean;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  select role into user_role
  from public.family_members
  where user_id = uid;

  if user_role is null then
    raise exception 'not_a_family_member';
  end if;

  select data into st
  from public.app_state
  where id = 'state';

  if st is null then
    return '{}'::jsonb;
  end if;

  if user_role = 'admin' then
    return st;
  end if;

  ma := coalesce(
    st->'memberAccess',
    '{"enabled":true,"sections":{"sum":true,"txAdd":true,"accountsRo":true,"budgetsRo":true,"goalsRo":true,"rem":true,"cat":true,"txList":true,"investments":false,"reports":false}}'::jsonb
  );
  enabled := coalesce((ma->>'enabled')::boolean, true);

  if not enabled then
    return jsonb_build_object('memberAccess', ma);
  end if;

  sec := coalesce(ma->'sections', '{}'::jsonb);
  allow_accounts := coalesce((sec->>'accountsRo')::boolean, true);
  allow_tx_add := coalesce((sec->>'txAdd')::boolean, true);

  res := jsonb_build_object(
    'memberAccess', ma,
    'fx', coalesce(st->'fx', '{"EUR":0,"USD":0}'::jsonb),
    'fxMeta', coalesce(st->'fxMeta', '{}'::jsonb)
  );

  if allow_accounts then
    res := res || jsonb_build_object(
      'accs', coalesce(st->'accs', '[]'::jsonb),
      'tr', coalesce(st->'tr', '[]'::jsonb)
    );
  elsif allow_tx_add then
    -- Provide account names/currencies for the Add Transaction form without opening balances
    res := res || jsonb_build_object(
      'accs', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', a->'id',
              'name', a->'name',
              'cur', a->'cur',
              'open', 0
            )
          )
          from jsonb_array_elements(coalesce(st->'accs', '[]'::jsonb)) as a
        ),
        '[]'::jsonb
      )
    );
  end if;

  if coalesce((sec->>'budgetsRo')::boolean, true)
     or coalesce((sec->>'sum')::boolean, true) then
    res := res || jsonb_build_object(
      'bud', coalesce(st->'bud', '{}'::jsonb),
      'rec', coalesce(st->'rec', '{}'::jsonb)
    );
  end if;

  if coalesce((sec->>'goalsRo')::boolean, true) then
    res := res || jsonb_build_object('goals', coalesce(st->'goals', '[]'::jsonb));
  end if;

  if coalesce((sec->>'rem')::boolean, true) then
    res := res || jsonb_build_object('rem', coalesce(st->'rem', '[]'::jsonb));
  end if;

  if coalesce((sec->>'investments')::boolean, false) then
    res := res || jsonb_build_object(
      'cry', coalesce(st->'cry', '[]'::jsonb),
      'cryF', coalesce(st->'cryF', '[]'::jsonb),
      'stk', coalesce(st->'stk', '[]'::jsonb),
      'stkF', coalesce(st->'stkF', '[]'::jsonb),
      'px', coalesce(st->'px', '[]'::jsonb),
      'cpx', coalesce(st->'cpx', '[]'::jsonb),
      'eth', coalesce(st->'eth', '{}'::jsonb),
      'taxCry', coalesce(st->'taxCry', '""'::jsonb)
    );
  end if;

  if coalesce((sec->>'reports')::boolean, false) then
    res := res || jsonb_build_object('hist', coalesce(st->'hist', '[]'::jsonb));
  end if;

  return res;
end;
$$;

revoke all on function public.get_member_state() from public, anon;
grant execute on function public.get_member_state() to authenticated;

-- 6. Replace broad policies on transactions and app_state
drop policy if exists "Family members can access transactions" on public.transactions;
drop policy if exists "Family members can access shared app state" on public.app_state;
drop policy if exists "Admin can access app_state" on public.app_state;
drop policy if exists "Admin can access all transactions" on public.transactions;
drop policy if exists "Member can read transactions when allowed" on public.transactions;
drop policy if exists "Member can insert transactions when allowed" on public.transactions;

alter table public.transactions enable row level security;
alter table public.app_state enable row level security;

revoke all on table public.transactions from anon, public, authenticated;
revoke all on table public.app_state from anon, public, authenticated;
grant select, insert, update, delete on table public.transactions to authenticated;
grant select on table public.app_state to authenticated;

-- app_state: admin only (members must use get_member_state() RPC)
create policy "Admin can access app_state"
  on public.app_state
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- transactions: admin full access; member SELECT (when allowed) and INSERT (when txAdd allowed)
create policy "Admin can access all transactions"
  on public.transactions
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Member can read transactions when allowed"
  on public.transactions
  for select
  to authenticated
  using (public.member_can_read_transactions());

create policy "Member can insert transactions when allowed"
  on public.transactions
  for insert
  to authenticated
  with check (
    public.is_family_member()
    and public.member_has_section('txAdd')
    and created_by = (select auth.uid())
  );

do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['transactions', 'app_state', 'app_state_version']
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end
$$;

commit;
