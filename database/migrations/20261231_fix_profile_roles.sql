begin;

update public.profiles p
set role = case when au.raw_user_meta_data->>'role' = 'owner' then 'owner' else 'customer' end
from auth.users au
where p.id = au.id
  and p.role <> case when au.raw_user_meta_data->>'role' = 'owner' then 'owner' else 'customer' end
  and p.role <> 'admin';

commit;
