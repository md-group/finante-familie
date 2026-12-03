-- Sync family_members roles into auth.users.raw_app_meta_data so the client
-- can read session.user.app_metadata.family_role without an extra DB round-trip.
-- Run in Supabase Dashboard > SQL Editor.

update auth.users u
set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('family_role', fm.role)
from public.family_members fm
where fm.user_id = u.id
  and (u.raw_app_meta_data->>'family_role') is distinct from fm.role;

create or replace function public.sync_family_role_to_auth()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if tg_op = 'DELETE' then
    update auth.users
    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'family_role'
    where id = old.user_id;
    return old;
  end if;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('family_role', new.role)
  where id = new.user_id;
  return new;
end;
$$;

revoke all on function public.sync_family_role_to_auth() from public, anon, authenticated;

drop trigger if exists trg_sync_family_role_to_auth on public.family_members;
create trigger trg_sync_family_role_to_auth
  after insert or update or delete on public.family_members
  for each row
  execute function public.sync_family_role_to_auth();
