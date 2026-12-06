begin;
create table if not exists public.clinic_rooms (
 id integer primary key check(id>0), name text not null,
 stage text not null default 'available' check(stage in ('available','intake','ready','provider','checkout','cleaning')),
 appointment_id uuid unique references public.appointments(id),
 updated_at timestamptz not null default now(), updated_by uuid references auth.users(id),
 check ((stage in ('available','cleaning') and appointment_id is null) or (stage in ('intake','ready','provider','checkout') and appointment_id is not null))
);
insert into public.clinic_rooms(id,name) select n,'Room '||n from generate_series(1,6) n on conflict(id) do nothing;
alter table public.clinic_rooms enable row level security;
create or replace function public.guard_clinic_room() returns trigger language plpgsql set search_path=public as $$
begin
 if new.appointment_id is not null and not exists(select 1 from public.appointments where id=new.appointment_id and visit_mode='office' and status in ('scheduled','checked_in','in_progress')) then
 raise exception 'Assign an active office appointment to this room.';
 end if;
 new.updated_at=clock_timestamp();new.updated_by=auth.uid();return new;
end; $$;
drop trigger if exists guard_clinic_room on public.clinic_rooms;
create trigger guard_clinic_room before update on public.clinic_rooms for each row execute function public.guard_clinic_room();
drop policy if exists "Staff read clinic rooms" on public.clinic_rooms;
create policy "Staff read clinic rooms" on public.clinic_rooms for select to authenticated using(exists(select 1 from public.profiles where id=auth.uid() and role in ('owner','admin','provider','nurse_ma','front_desk')));
drop policy if exists "Staff update clinic rooms" on public.clinic_rooms;
create policy "Staff update clinic rooms" on public.clinic_rooms for update to authenticated using(exists(select 1 from public.profiles where id=auth.uid() and role in ('owner','admin','provider','nurse_ma','front_desk'))) with check(exists(select 1 from public.profiles where id=auth.uid() and role in ('owner','admin','provider','nurse_ma','front_desk')));
revoke all on public.clinic_rooms from anon;
grant select,update on public.clinic_rooms to authenticated;
commit;
