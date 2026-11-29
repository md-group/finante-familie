begin;

create or replace function public.reset_app_state(reset_state jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_version bigint;
begin
  if reset_state is null or jsonb_typeof(reset_state) <> 'object' then
    raise exception 'invalid_reset_state' using errcode = '22023';
  end if;

  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  delete from public.transactions;

  update public.app_state
  set data = reset_state,
      version = version + 1,
      updated_at = now()
  where id = 'state'
  returning version into next_version;

  if not found then
    insert into public.app_state (id, data, version, updated_at)
    values ('state', reset_state, 1, now())
    returning version into next_version;
  end if;

  return next_version;
end;
$$;

revoke all on function public.reset_app_state(jsonb) from public, anon;
grant execute on function public.reset_app_state(jsonb) to authenticated;

commit;
