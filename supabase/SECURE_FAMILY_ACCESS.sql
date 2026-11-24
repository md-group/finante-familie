-- Run in the Supabase SQL Editor only after disabling public sign-ups
-- and creating the two family accounts in Authentication > Users.
-- This keeps the existing shared-data model while requiring a signed-in user.
begin;

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('transactions', 'app_state')
  loop
    execute format(
      'drop policy %I on %I.%I',
      existing_policy.policyname,
      existing_policy.schemaname,
      existing_policy.tablename
    );
  end loop;
end
$$;

alter table public.transactions enable row level security;
alter table public.app_state enable row level security;

revoke all on table public.transactions, public.app_state from anon, public;
grant select, insert, update, delete on table public.transactions, public.app_state to authenticated;

create policy "Family members can access transactions"
  on public.transactions
  for all
  to authenticated
  using (true)
  with check (true);

create policy "Family members can access shared app state"
  on public.app_state
  for all
  to authenticated
  using (true)
  with check (true);

commit;
