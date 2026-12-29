begin;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'auth_user_id'
  ) then
    update public.profiles p
    set role = case when au.raw_user_meta_data->>'role' = 'owner' then 'owner' else 'customer' end
    from auth.users au
    where p.auth_user_id = au.id
      and p.id = au.id
      and p.role <> case when au.raw_user_meta_data->>'role' = 'owner' then 'owner' else 'customer' end
      and p.role <> 'admin';
  else
    update public.profiles p
    set role = case when au.raw_user_meta_data->>'role' = 'owner' then 'owner' else 'customer' end
    from auth.users au
    where p.id = au.id
      and p.role <> case when au.raw_user_meta_data->>'role' = 'owner' then 'owner' else 'customer' end
      and p.role <> 'admin';
  end if;
end $$;

commit;
