begin;

-- Normalize phone numbers into a comparable key so formats like
-- "+94 77 123 4567", "94771234567", and "0771234567" collide within the same role.
create or replace function public.normalize_phone_key(p_phone text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
begin
  if p_phone is null then
    return null;
  end if;

  cleaned := regexp_replace(btrim(p_phone), '[\s\-()+]+', '', 'g');
  if cleaned = '' then
    return null;
  end if;

  -- Canonicalize 10-digit local Sri Lankan numbers (0XXXXXXXXX -> 94XXXXXXXXX).
  if length(cleaned) = 10 and left(cleaned, 1) = '0' then
    cleaned := '94' || substr(cleaned, 2);
  end if;

  return cleaned;
end;
$$;

-- Allow one auth.users account to hold separate role-scoped profiles (e.g. customer + owner).
alter table public.profiles
  add column if not exists auth_user_id uuid;

update public.profiles
set auth_user_id = id
where auth_user_id is null;

alter table public.profiles
  alter column auth_user_id set not null;

-- Drop the 1:1 FK from profiles.id -> auth.users(id) if it exists.
do $$
declare
  fk_name text;
begin
  for fk_name in
    select tc.constraint_name
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on tc.constraint_name = kcu.constraint_name
     and tc.table_schema = kcu.table_schema
    join information_schema.constraint_column_usage ccu
      on tc.constraint_name = ccu.constraint_name
     and tc.table_schema = ccu.table_schema
    where tc.table_schema = 'public'
      and tc.table_name = 'profiles'
      and tc.constraint_type = 'FOREIGN KEY'
      and kcu.column_name = 'id'
      and ccu.table_name = 'users'
  loop
    execute format('alter table public.profiles drop constraint if exists %I', fk_name);
  end loop;
end $$;

-- Ensure profiles.auth_user_id references auth.users(id) with cascade delete.
do $$
begin
  if not exists (
    select 1
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on tc.constraint_name = kcu.constraint_name
     and tc.table_schema = kcu.table_schema
    where tc.table_schema = 'public'
      and tc.table_name = 'profiles'
      and tc.constraint_type = 'FOREIGN KEY'
      and kcu.column_name = 'auth_user_id'
  ) then
    alter table public.profiles
      add constraint profiles_auth_user_id_fkey
      foreign key (auth_user_id) references auth.users(id) on delete cascade;
  end if;
end $$;

alter table public.profiles
  alter column id set default gen_random_uuid();

-- Drop the old global unique constraint/index on profiles(email) so the same email
-- can exist in both 'customer' and 'owner' roles.
do $$
declare
  con_name text;
  idx_name text;
begin
  for con_name in
    select tc.constraint_name
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on tc.constraint_name = kcu.constraint_name
     and tc.table_schema = kcu.table_schema
    where tc.table_schema = 'public'
      and tc.table_name = 'profiles'
      and tc.constraint_type = 'UNIQUE'
    group by tc.constraint_name
    having count(*) = 1 and min(kcu.column_name) = 'email'
  loop
    execute format('alter table public.profiles drop constraint if exists %I', con_name);
  end loop;

  for idx_name in
    select i.relname
    from pg_index ix
    join pg_class t on t.oid = ix.indrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_class i on i.oid = ix.indexrelid
    join pg_attribute a on a.attrelid = t.oid and a.attnum = any(ix.indkey)
    where n.nspname = 'public'
      and t.relname = 'profiles'
      and ix.indisunique
      and not ix.indisprimary
    group by i.relname
    having count(*) = 1 and min(a.attname) = 'email'
  loop
    execute format('drop index if exists public.%I', idx_name);
  end loop;
end $$;

-- Enforce uniqueness per role:
-- 1) One email per role (case-insensitive)
-- 2) One mobile number per role (normalized; ignores null/blank)
-- 3) One profile per (auth_user_id, role)
create unique index if not exists profiles_email_role_unique
  on public.profiles (lower(btrim(email)), role);

create unique index if not exists profiles_phone_role_unique
  on public.profiles (public.normalize_phone_key(phone), role)
  where phone is not null and btrim(phone) <> '';

create unique index if not exists profiles_auth_user_role_unique
  on public.profiles (auth_user_id, role);

-- Helper to check whether a profile row belongs to the currently authenticated user.
create or replace function public.owns_profile(target_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.profiles
    where id = target_profile_id
      and auth_user_id = auth.uid()
      and is_active = true
  );
$$;

-- Update admin helper to inspect auth_user_id.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.profiles
    where auth_user_id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

-- Boolean-only registration conflict check safe for anonymous callers.
create or replace function public.check_registration_conflicts(
  p_email text,
  p_phone text,
  p_role text
)
returns table (
  email_exists_in_role boolean,
  phone_exists_in_role boolean,
  email_has_other_role boolean
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    exists (
      select 1 from public.profiles
      where lower(btrim(email)) = lower(btrim(coalesce(p_email, '')))
        and role = p_role
    ) as email_exists_in_role,
    case
      when public.normalize_phone_key(p_phone) is null then false
      else exists (
        select 1 from public.profiles
        where public.normalize_phone_key(phone) = public.normalize_phone_key(p_phone)
          and role = p_role
      )
    end as phone_exists_in_role,
    (
      exists (
        select 1 from auth.users
        where lower(btrim(email)) = lower(btrim(coalesce(p_email, '')))
      )
      or exists (
        select 1 from public.profiles
        where lower(btrim(email)) = lower(btrim(coalesce(p_email, '')))
          and role <> p_role
      )
    ) as email_has_other_role;
$$;

grant execute on function public.check_registration_conflicts(text, text, text) to anon, authenticated;

-- Boolean-only phone conflict check for profile updates.
create or replace function public.check_phone_conflict_in_role(
  p_phone text,
  p_role text,
  p_exclude_profile_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.normalize_phone_key(p_phone) is null then false
    else exists (
      select 1 from public.profiles
      where public.normalize_phone_key(phone) = public.normalize_phone_key(p_phone)
        and role = p_role
        and (p_exclude_profile_id is null or id <> p_exclude_profile_id)
    )
  end;
$$;

grant execute on function public.check_phone_conflict_in_role(text, text, uuid) to authenticated;

-- Trigger for new Supabase Auth users: create the initial role-scoped profile.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  requested_role text := coalesce(new.raw_user_meta_data->>'role', 'customer');
  assigned_role text := case when requested_role = 'owner' then 'owner' else 'customer' end;
begin
  insert into public.profiles (
    id, auth_user_id, full_name, email, phone, secondary_phone, whatsapp_phone, role,
    is_active, is_verified
  )
  values (
    new.id,
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    lower(btrim(new.email)),
    nullif(btrim(new.raw_user_meta_data->>'phone'), ''),
    nullif(btrim(new.raw_user_meta_data->>'secondary_phone'), ''),
    nullif(btrim(new.raw_user_meta_data->>'whatsapp_phone'), ''),
    assigned_role,
    true,
    false
  )
  on conflict (auth_user_id, role) do update set
    full_name = excluded.full_name,
    email = excluded.email,
    phone = coalesce(excluded.phone, public.profiles.phone),
    secondary_phone = coalesce(excluded.secondary_phone, public.profiles.secondary_phone),
    whatsapp_phone = coalesce(excluded.whatsapp_phone, public.profiles.whatsapp_phone),
    updated_at = now();

  return new;
end;
$$;

-- Separate trigger when auth.users.email changes so all role profiles stay in sync.
create or replace function public.handle_auth_user_email_updated()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  update public.profiles
  set email = lower(btrim(new.email)),
      updated_at = now()
  where auth_user_id = new.id;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
after update of email on auth.users
for each row execute function public.handle_auth_user_email_updated();

-- Update field protection triggers to inspect auth_user_id.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.email is distinct from old.email
    or new.auth_user_id is distinct from old.auth_user_id
    or new.role is distinct from old.role
    or new.is_active is distinct from old.is_active
    or new.is_verified is distinct from old.is_verified then
    if not exists (
      select 1 from public.profiles
      where auth_user_id = auth.uid() and role = 'admin' and is_active = true
    ) then
      raise exception 'You cannot change your email, role, status, or verification.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.protect_property_status()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.status is distinct from old.status
    or new.owner_id is distinct from old.owner_id then
    if not exists (
      select 1 from public.profiles
      where auth_user_id = auth.uid() and role = 'admin' and is_active = true
    ) then
      raise exception 'Only administrators can change a property status or owner.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.protect_inquiry_status()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.property_id is distinct from old.property_id
    or new.sender_id is distinct from old.sender_id
    or new.sender_name is distinct from old.sender_name
    or new.sender_email is distinct from old.sender_email
    or new.sender_phone is distinct from old.sender_phone
    or new.message is distinct from old.message
    or new.contact_method is distinct from old.contact_method then
    if not exists (
      select 1 from public.profiles
      where auth_user_id = auth.uid() and role = 'admin' and is_active = true
    ) then
      raise exception 'Only administrators can change inquiry details.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- Update RLS policies so multi-role profiles work seamlessly.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
for select
using (
  auth_user_id = auth.uid()
  or exists (
    select 1 from public.properties p
    where p.owner_id = profiles.id and p.status in ('approved', 'pending')
  )
  or public.is_admin()
);

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
for insert
with check (
  auth_user_id = auth.uid()
  and role in ('customer', 'owner')
);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
for update
using (auth_user_id = auth.uid() or public.is_admin())
with check (auth_user_id = auth.uid() or public.is_admin());

drop policy if exists properties_select on public.properties;
create policy properties_select on public.properties
for select
using (
  status in ('approved', 'pending')
  or public.owns_profile(owner_id)
  or public.is_admin()
);

drop policy if exists properties_insert on public.properties;
create policy properties_insert on public.properties
for insert
with check (
  exists (
    select 1 from public.profiles p
    where p.id = owner_id
      and p.auth_user_id = auth.uid()
      and p.role = 'owner'
      and p.is_active = true
  )
);

drop policy if exists properties_update on public.properties;
create policy properties_update on public.properties
for update
using (public.owns_profile(owner_id) or public.is_admin())
with check (public.owns_profile(owner_id) or public.is_admin());

drop policy if exists properties_delete on public.properties;
create policy properties_delete on public.properties
for delete
using (public.owns_profile(owner_id) or public.is_admin());

drop policy if exists property_images_select on public.property_images;
create policy property_images_select on public.property_images
for select
using (
  exists (
    select 1 from public.properties p
    where p.id = property_id
      and (p.status in ('approved', 'pending') or public.owns_profile(p.owner_id) or public.is_admin())
  )
);

drop policy if exists property_images_write on public.property_images;
create policy property_images_write on public.property_images
for insert
with check (
  exists (
    select 1 from public.properties p
    where p.id = property_id and public.owns_profile(p.owner_id)
  ) or public.is_admin()
);

drop policy if exists property_images_update on public.property_images;
create policy property_images_update on public.property_images
for update
using (
  exists (
    select 1 from public.properties p
    where p.id = property_id and (public.owns_profile(p.owner_id) or public.is_admin())
  )
)
with check (
  exists (
    select 1 from public.properties p
    where p.id = property_id and (public.owns_profile(p.owner_id) or public.is_admin())
  )
);

drop policy if exists property_images_delete on public.property_images;
create policy property_images_delete on public.property_images
for delete
using (
  exists (
    select 1 from public.properties p
    where p.id = property_id and (public.owns_profile(p.owner_id) or public.is_admin())
  )
);

drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions
for select
using (public.owns_profile(owner_id) or public.is_admin());

drop policy if exists subscriptions_insert on public.subscriptions;
create policy subscriptions_insert on public.subscriptions
for insert
with check (
  public.owns_profile(owner_id)
  and exists (
    select 1 from public.properties p
    where p.id = property_id and public.owns_profile(p.owner_id)
  )
);

drop policy if exists subscriptions_update on public.subscriptions;
create policy subscriptions_update on public.subscriptions
for update
using (
  (public.owns_profile(owner_id) and status = 'cancelled')
  or public.is_admin()
)
with check (
  (public.owns_profile(owner_id) and status = 'cancelled')
  or public.is_admin()
);

drop policy if exists inquiries_select on public.inquiries;
create policy inquiries_select on public.inquiries
for select
using (
  public.owns_profile(sender_id)
  or exists (
    select 1 from public.properties p
    where p.id = property_id and public.owns_profile(p.owner_id)
  )
  or public.is_admin()
);

drop policy if exists inquiries_insert on public.inquiries;
create policy inquiries_insert on public.inquiries
for insert
with check (public.owns_profile(sender_id));

drop policy if exists inquiries_update on public.inquiries;
create policy inquiries_update on public.inquiries
for update
using (
  exists (
    select 1 from public.properties p
    where p.id = property_id and public.owns_profile(p.owner_id)
  ) or public.is_admin()
)
with check (
  exists (
    select 1 from public.properties p
    where p.id = property_id and public.owns_profile(p.owner_id)
  ) or public.is_admin()
);

drop policy if exists property_reports_select on public.property_reports;
create policy property_reports_select on public.property_reports
for select
using (
  public.owns_profile(reporter_id)
  or exists (
    select 1 from public.properties p
    where p.id = property_id and public.owns_profile(p.owner_id)
  )
  or public.is_admin()
);

drop policy if exists property_reports_insert on public.property_reports;
create policy property_reports_insert on public.property_reports
for insert
with check (public.owns_profile(reporter_id));

drop policy if exists favourites_select on public.favourites;
create policy favourites_select on public.favourites
for select using (public.owns_profile(user_id));

drop policy if exists favourites_insert on public.favourites;
create policy favourites_insert on public.favourites
for insert with check (public.owns_profile(user_id));

drop policy if exists favourites_delete on public.favourites;
create policy favourites_delete on public.favourites
for delete using (public.owns_profile(user_id));

drop policy if exists contact_interactions_insert on public.contact_interactions;
create policy contact_interactions_insert on public.contact_interactions
for insert
with check (public.owns_profile(owner_id) or public.is_admin());

grant execute on function public.normalize_phone_key(text) to anon, authenticated;
grant execute on function public.owns_profile(uuid) to authenticated;

commit;
