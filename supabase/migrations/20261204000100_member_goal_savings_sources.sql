begin;

create or replace function public.get_member_goal_savings()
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

  if user_role <> 'member' then
    return '[]'::jsonb;
  end if;

  select data into st
  from public.app_state
  where id = 'state';

  if st is null then
    return '[]'::jsonb;
  end if;

  ma := coalesce(
    st->'memberAccess',
    '{"enabled":true,"sections":{"goalsRo":true}}'::jsonb
  );
  sec := coalesce(ma->'sections', '{}'::jsonb);

  if not coalesce((ma->>'enabled')::boolean, true)
     or not coalesce((sec->>'goalsRo')::boolean, true) then
    return '[]'::jsonb;
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', savings.item->'id',
      'name', savings.item->'name',
      'kind', savings.item->'kind',
      'cur', savings.item->'cur',
      'val', savings.item->'val',
      'rate', savings.item->'rate',
      'start', savings.item->'start',
      'mat', savings.item->'mat',
      'qty', savings.item->'qty'
    )), '[]'::jsonb)
    from jsonb_array_elements(coalesce(st->'sav', '[]'::jsonb)) as savings(item)
    where exists (
      select 1
      from jsonb_array_elements(coalesce(st->'goals', '[]'::jsonb)) as goals(item)
      cross join lateral jsonb_array_elements_text(coalesce(goals.item->'src', '[]'::jsonb)) as sources(id)
      where sources.id = 's:' || (savings.item->>'id')
    )
  );
end;
$$;

revoke all on function public.get_member_goal_savings() from public, anon;
grant execute on function public.get_member_goal_savings() to authenticated;

commit;
