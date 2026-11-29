-- After creating the Auth users, replace the example UUIDs with their user IDs.
-- Keep this environment-specific role assignment out of schema migrations.
insert into public.family_members (user_id, role)
values
  ('<ADMIN_AUTH_USER_UUID>'::uuid, 'admin'),
  ('<MEMBER_AUTH_USER_UUID>'::uuid, 'member')
on conflict (user_id) do update set role = excluded.role;
