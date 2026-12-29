begin;

-- 1. Allow quick-contact requests even when a customer profile has no phone number yet.
alter table public.inquiries
  alter column sender_phone drop not null;

-- 2. Contact form messages table so /contact submissions persist cleanly.
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  sender_name text not null,
  sender_email text not null,
  subject text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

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

-- 3. Non-PII owner summary RPC so public property listings never expose email/phone/auth_user_id.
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

grant execute on function public.get_property_owner_summaries(uuid[]) to anon, authenticated;

-- 4. Lock down PII: remove public SELECT access to other owners' full profiles rows.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
for select
using (
  auth_user_id = auth.uid()
  or public.is_admin()
);

-- 5. Hide pending properties and their images from public callers.
drop policy if exists properties_select on public.properties;
create policy properties_select on public.properties
for select
using (
  status = 'approved'
  or public.owns_profile(owner_id)
  or public.is_admin()
);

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

-- 6. Fix subscriptions_update so owners can cancel their active or pending_payment subscriptions.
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

-- 7. Allow owners and admins to read contact_interactions.
drop policy if exists contact_interactions_select on public.contact_interactions;
create policy contact_interactions_select on public.contact_interactions
for select
using (public.owns_profile(owner_id) or public.is_admin());

-- 8. Revoke anonymous access to registration conflict check RPC to prevent enumeration.
revoke execute on function public.check_registration_conflicts(text, text, text) from public, anon;
grant execute on function public.check_registration_conflicts(text, text, text) to service_role;

-- 9. Tighten PostgREST table grants to least privilege (RLS still enforces row-level rules).
revoke all on all tables in schema public from anon, authenticated;

grant select on public.properties, public.property_images, public.landmarks to anon;
grant insert on public.contact_messages to anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.properties, public.property_images, public.favourites to authenticated;
grant select, insert, update on public.subscriptions, public.inquiries, public.property_reports to authenticated;
grant select, insert on public.contact_interactions to authenticated;
grant select, insert, update, delete on public.landmarks to authenticated;
grant select, insert, update on public.contact_messages to authenticated;

commit;
