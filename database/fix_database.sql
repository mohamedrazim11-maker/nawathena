-- Nawathena database fix. Run the WHOLE file once in Supabase > SQL Editor.
-- It runs as one transaction: if any statement fails, nothing is changed.
begin;

-- 1. Remove the old sign-up trigger and old policies (current policies are recreated below)
drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_updated on auth.users;

do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in ('profiles','properties','property_images',
      'subscriptions','inquiries','property_reports','favourites','landmarks',
      'contact_interactions','contact_messages')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

drop trigger if exists trg_protect_profile_fields on public.profiles;

-- 2. Upgrade the old profiles table
alter table public.profiles
  add column if not exists auth_user_id uuid,
  alter column role drop default,
  alter column role type text using role::text;

update public.profiles set role =
  case when lower(role) like '%admin%' then 'admin'
       when lower(role) like '%owner%' then 'owner'
       else 'customer' end;

-- Earlier failed owner sign-ups were saved as customers: restore the chosen role
update public.profiles p set role = 'owner'
from auth.users u
where u.id = p.id and p.role = 'customer' and u.raw_user_meta_data->>'role' = 'owner';

update public.profiles p set
  auth_user_id = coalesce(p.auth_user_id, p.id),
  email = lower(btrim(coalesce(nullif(p.email, ''), u.email))),
  full_name = coalesce(nullif(p.full_name, ''), split_part(u.email, '@', 1))
from auth.users u
where u.id = p.id;

alter table public.profiles
  alter column role set default 'customer',
  alter column auth_user_id set not null,
  alter column email set not null,
  alter column id set default gen_random_uuid(),
  drop constraint if exists profiles_id_fkey,
  drop constraint if exists profiles_email_key,
  drop constraint if exists profiles_role_check,
  drop constraint if exists profiles_auth_user_id_fkey;

alter table public.profiles
  add constraint profiles_role_check check (role in ('customer','owner','admin')),
  add constraint profiles_auth_user_id_fkey
    foreign key (auth_user_id) references auth.users(id) on delete cascade;

-- 3. Add newer columns if these tables already exist
alter table if exists public.properties
  add column if not exists rental_basis text not null default 'per_person',
  add column if not exists member_count integer,
  add column if not exists availability_status text not null default 'available',
  add column if not exists contact_methods text[] not null default '{call}';
alter table if exists public.inquiries
  add column if not exists contact_method text;
alter table if exists public.inquiries
  alter column sender_phone drop not null;

-- 4. Your schema.sql
create extension if not exists postgis;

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
  if length(cleaned) = 10 and left(cleaned, 1) = '0' then
    cleaned := '94' || substr(cleaned, 2);
  end if;
  return cleaned;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  secondary_phone text,
  whatsapp_phone text,
  role text not null default 'customer' check (role in ('customer', 'owner', 'admin')),
  is_active boolean not null default true,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_email_role_unique
  on public.profiles (lower(btrim(email)), role);

create unique index if not exists profiles_phone_role_unique
  on public.profiles (public.normalize_phone_key(phone), role)
  where phone is not null and btrim(phone) <> '';

create unique index if not exists profiles_auth_user_role_unique
  on public.profiles (auth_user_id, role);

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  accommodation_type text not null,
  monthly_rent numeric(12, 2) not null,
  security_deposit numeric(12, 2),
  district text not null,
  town text not null,
  address text not null,
  location geography(Point, 4326) not null,
  latitude numeric(10, 6) not null default 0,
  longitude numeric(10, 6) not null default 0,
  facilities text[] not null default '{}',
  max_occupants integer,
  rental_basis text not null default 'per_person',
  member_count integer,
  availability_status text not null default 'available',
  contact_methods text[] not null default '{call}',
  is_available boolean not null default true,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint properties_accommodation_type_check check (accommodation_type in (
    'student_boarding', 'working_boarding', 'private_room', 'shared_room',
    'annex', 'apartment', 'house', 'hostel', 'guest_house', 'short_term'
  )),
  constraint properties_rental_basis_check check (rental_basis in ('per_person', 'per_members')),
  constraint properties_availability_status_check check (availability_status in ('available', 'pre_booked', 'not_available')),
  constraint properties_status_check check (status in ('pending', 'approved', 'rejected', 'archived'))
);

create table if not exists public.property_images (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  image_url text not null,
  public_id text,
  is_primary boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  plan_type text not null default 'free_trial',
  status text not null default 'active',
  amount_lkr numeric(12, 2) not null default 0,
  payment_provider text,
  payment_reference text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_plan_type_check check (plan_type in ('free_trial', 'standard', 'featured', 'premium')),
  constraint subscriptions_status_check check (status in ('active', 'expired', 'cancelled', 'pending_payment'))
);

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_name text not null,
  sender_email text,
  sender_phone text,
  message text not null,
  contact_method text,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inquiries_contact_method_check check (contact_method in ('call', 'whatsapp')),
  constraint inquiries_status_check check (status in ('new', 'read', 'replied', 'archived'))
);

create table if not exists public.property_reports (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  reporter_id uuid references public.profiles(id) on delete set null,
  reason text not null,
  details text,
  status text not null default 'open',
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_reports_status_check check (status in ('open', 'reviewed', 'resolved', 'dismissed'))
);

create table if not exists public.favourites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, property_id)
);

create table if not exists public.landmarks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  district text not null,
  town text,
  latitude numeric(10, 6) not null,
  longitude numeric(10, 6) not null,
  location geography(Point, 4326) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint landmarks_category_check check (category in (
    'university', 'school', 'hospital', 'workplace', 'railway_station',
    'bus_terminal', 'transport_hub', 'other'
  ))
);

create table if not exists public.contact_interactions (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  visitor_name text,
  visitor_email text,
  visitor_phone text,
  contact_method text,
  message text,
  created_at timestamptz not null default now()
);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  sender_name text not null,
  sender_email text not null,
  subject text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  created_at timestamptz not null default now()
);

create or replace function public.set_property_location()
returns trigger
language plpgsql
as $$
begin
  new.location := st_setsrid(st_makepoint(new.longitude, new.latitude), 4326)::geography;
  return new;
end;
$$;

drop trigger if exists trg_properties_location on public.properties;
create trigger trg_properties_location
before insert or update of latitude, longitude on public.properties
for each row execute function public.set_property_location();

drop trigger if exists trg_landmarks_location on public.landmarks;
create trigger trg_landmarks_location
before insert or update of latitude, longitude on public.landmarks
for each row execute function public.set_property_location();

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

drop trigger if exists trg_protect_profile_fields on public.profiles;
create trigger trg_protect_profile_fields
before update on public.profiles
for each row execute function public.protect_profile_fields();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.profiles
    where auth_user_id = auth.uid() and role = 'admin' and is_active = true
  );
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

drop trigger if exists trg_protect_property_status on public.properties;
create trigger trg_protect_property_status
before update on public.properties
for each row execute function public.protect_property_status();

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

drop trigger if exists trg_protect_inquiry_status on public.inquiries;
create trigger trg_protect_inquiry_status
before update on public.inquiries
for each row execute function public.protect_inquiry_status();

alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.property_images enable row level security;
alter table public.subscriptions enable row level security;
alter table public.inquiries enable row level security;
alter table public.property_reports enable row level security;
alter table public.favourites enable row level security;
alter table public.landmarks enable row level security;
alter table public.contact_interactions enable row level security;
alter table public.contact_messages enable row level security;

create or replace function public.get_property_owner_summaries(p_owner_ids uuid[])
returns table (
  id uuid,
  full_name text,
  has_mobile_number boolean,
  has_secondary_number boolean,
  has_whatsapp_number boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.full_name,
    (p.phone is not null and btrim(p.phone) <> '') as has_mobile_number,
    (p.secondary_phone is not null and btrim(p.secondary_phone) <> '') as has_secondary_number,
    (p.whatsapp_phone is not null and btrim(p.whatsapp_phone) <> '') as has_whatsapp_number
  from public.profiles p
  where p.id = any(p_owner_ids)
    and exists (
      select 1 from public.properties prop
      where prop.owner_id = p.id
        and (
          prop.status = 'approved'
          or public.owns_profile(prop.owner_id)
          or public.is_admin()
        )
    );
$$;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
for select
using (
  auth_user_id = auth.uid()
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
  status = 'approved'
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
      and (p.status = 'approved' or public.owns_profile(p.owner_id) or public.is_admin())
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
  (public.owns_profile(owner_id) and status in ('active', 'pending_payment'))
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

drop policy if exists property_reports_update on public.property_reports;
create policy property_reports_update on public.property_reports
for update
using (public.is_admin())
with check (public.is_admin());

drop policy if exists favourites_select on public.favourites;
create policy favourites_select on public.favourites
for select using (public.owns_profile(user_id));

drop policy if exists favourites_insert on public.favourites;
create policy favourites_insert on public.favourites
for insert with check (public.owns_profile(user_id));

drop policy if exists favourites_delete on public.favourites;
create policy favourites_delete on public.favourites
for delete using (public.owns_profile(user_id));

drop policy if exists landmarks_select on public.landmarks;
create policy landmarks_select on public.landmarks
for select using (true);

drop policy if exists landmarks_write on public.landmarks;
create policy landmarks_write on public.landmarks
for all
using (public.is_admin())
with check (public.is_admin());

drop policy if exists contact_interactions_select on public.contact_interactions;
create policy contact_interactions_select on public.contact_interactions
for select
using (public.owns_profile(owner_id) or public.is_admin());

drop policy if exists contact_interactions_insert on public.contact_interactions;
create policy contact_interactions_insert on public.contact_interactions
for insert
with check (public.owns_profile(owner_id) or public.is_admin());

drop policy if exists contact_messages_insert on public.contact_messages;
create policy contact_messages_insert on public.contact_messages
for insert
with check (true);

drop policy if exists contact_messages_select on public.contact_messages;
create policy contact_messages_select on public.contact_messages
for select
using (public.is_admin());

drop policy if exists contact_messages_update on public.contact_messages;
create policy contact_messages_update on public.contact_messages
for update
using (public.is_admin())
with check (public.is_admin());

grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;

grant select on public.properties, public.property_images, public.landmarks to anon;
grant insert on public.contact_messages to anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.properties, public.property_images, public.favourites to authenticated;
grant select, insert, update on public.subscriptions, public.inquiries, public.property_reports to authenticated;
grant select, insert on public.contact_interactions to authenticated;
grant select, insert, update, delete on public.landmarks to authenticated;
grant select, insert, update on public.contact_messages to authenticated;

grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on function public.normalize_phone_key(text) to anon, authenticated;
grant execute on function public.owns_profile(uuid) to authenticated;
grant execute on function public.get_property_owner_summaries(uuid[]) to anon, authenticated;
revoke execute on function public.check_registration_conflicts(text, text, text) from public, anon;
grant execute on function public.check_registration_conflicts(text, text, text) to service_role;
grant execute on function public.check_phone_conflict_in_role(text, text, uuid) to authenticated;

-- 5. Public property search also reads subscriptions. Row Level Security still
--    hides every subscription row from visitors who are not logged in.
grant select on public.subscriptions to anon;

notify pgrst, 'reload schema';
commit;