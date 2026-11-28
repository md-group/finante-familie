-- Apply after SECURE_FAMILY_ACCESS.sql. This migration makes each app_state
-- write conditional on a revision and merges only the sections that changed.
begin;

alter table public.app_state
  add column if not exists version bigint not null default 0;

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

revoke insert, update, delete on table public.app_state from authenticated;
grant select on table public.app_state to authenticated;

commit;
