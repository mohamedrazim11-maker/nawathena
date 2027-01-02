create table if not exists public.owner_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  read_by uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists idx_owner_notifications_recipient_created
  on public.owner_notifications (recipient_id, created_at desc);

alter table public.owner_notifications enable row level security;

drop policy if exists owner_notifications_select on public.owner_notifications;
create policy owner_notifications_select on public.owner_notifications
for select
using (
  public.is_admin()
  or public.owns_profile(recipient_id)
  or (
    recipient_id is null
    and exists (
      select 1
      from public.profiles p
      where p.auth_user_id = auth.uid()
        and p.role = 'owner'
        and p.is_active
    )
  )
);

drop policy if exists owner_notifications_insert on public.owner_notifications;
create policy owner_notifications_insert on public.owner_notifications
for insert
with check (public.is_admin());

drop policy if exists owner_notifications_update on public.owner_notifications;
create policy owner_notifications_update on public.owner_notifications
for update
using (
  public.is_admin()
  or public.owns_profile(recipient_id)
  or (
    recipient_id is null
    and exists (
      select 1
      from public.profiles p
      where p.auth_user_id = auth.uid()
        and p.role = 'owner'
        and p.is_active
    )
  )
)
with check (
  public.is_admin()
  or public.owns_profile(recipient_id)
  or (
    recipient_id is null
    and exists (
      select 1
      from public.profiles p
      where p.auth_user_id = auth.uid()
        and p.role = 'owner'
        and p.is_active
    )
  )
);

drop policy if exists owner_notifications_delete on public.owner_notifications;
create policy owner_notifications_delete on public.owner_notifications
for delete
using (public.is_admin());

grant select, insert, update, delete on public.owner_notifications to authenticated;
