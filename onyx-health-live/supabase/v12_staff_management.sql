begin;
alter table public.profiles add column if not exists full_name text,
 add column if not exists staff_title text, add column if not exists staff_phone text,
 add column if not exists staff_start_date date, add column if not exists staff_bio text;
drop function if exists public.staff_directory();

create or replace function public.staff_directory()
returns table(id uuid,full_name text,role text,email text,last_sign_in_at timestamptz, staff_title text, staff_phone text, staff_start_date date, staff_bio text)
language sql stable security definer set search_path='' as $$
 select p.id,coalesce(nullif(p.full_name,''),nullif(concat_ws(' ',to_jsonb(p)->>'first_name',to_jsonb(p)->>'last_name'),'')),p.role::text,u.email::text,u.last_sign_in_at,p.staff_title,p.staff_phone,p.staff_start_date,p.staff_bio
 from public.profiles p join auth.users u on u.id=p.id
 where p.role::text in ('owner','admin','provider','nurse_ma','front_desk','billing')
 and exists(select 1 from public.profiles a where a.id=auth.uid()
 and a.role::text in ('owner','admin','provider','nurse_ma','front_desk','billing')
 and (p.id=a.id or a.role::text in ('owner','admin')))
 order by p.full_name nulls last,p.id
$$;
drop function if exists public.save_staff_profile(uuid,text,text);
create or replace function public.save_staff_profile(target uuid,display_name text,new_role text, title text, phone text, start_date date, bio text)
returns void language plpgsql security definer set search_path='' as $$
declare actor_role text;
begin
 select p.role::text into actor_role from public.profiles p where p.id=auth.uid();
 if actor_role is null or actor_role not in ('owner','admin','provider','nurse_ma','front_desk','billing')
 or target is null or (target<>auth.uid() and actor_role not in ('owner','admin')) then
  raise exception 'You cannot edit this profile.';
 end if;
 if display_name is null or char_length(btrim(display_name)) not between 1 and 100 then
  raise exception 'Enter a name between 1 and 100 characters.';
 end if;
 if new_role is not null and (target=auth.uid() or actor_role not in ('owner','admin')
 or new_role not in ('provider','nurse_ma','front_desk','billing')) then
  raise exception 'You cannot assign this role.';
 end if;
 update public.profiles p set full_name=btrim(display_name),
 staff_title=nullif(left(btrim(title),100),''),
 staff_phone=nullif(left(btrim(phone),40),''),staff_bio=nullif(left(btrim(bio),2000),''),
 staff_start_date=case when actor_role in ('owner','admin') then start_date else p.staff_start_date end,
 role=case when new_role is null then p.role else (jsonb_populate_record(null::public.profiles,jsonb_build_object('role',new_role))).role end
 where p.id=target and (p.id=auth.uid() or p.role::text in ('provider','nurse_ma','front_desk','billing')
 or (actor_role='owner' and p.role::text='admin'))
 and (new_role is null or p.role::text in ('provider','nurse_ma','front_desk','billing'));
 if not found then raise exception 'This profile is protected or unavailable.'; end if;
end;
$$;
revoke all on function public.staff_directory() from public,anon;
revoke all on function public.save_staff_profile(uuid,text,text,text,text,date,text) from public,anon;
grant execute on function public.staff_directory() to authenticated;
grant execute on function public.save_staff_profile(uuid,text,text,text,text,date,text) to authenticated;
commit;
