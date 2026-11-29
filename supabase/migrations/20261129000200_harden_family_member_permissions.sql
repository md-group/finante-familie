begin;

create table if not exists public.family_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);

alter table public.family_members enable row level security;

revoke all on table public.family_members from anon, public, authenticated;
grant select on table public.family_members to authenticated;

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'family_members'
  loop
    execute format('drop policy %I on public.family_members', existing_policy.policyname);
  end loop;
end
$$;

create policy "Users can read own family role"
  on public.family_members
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

commit;
