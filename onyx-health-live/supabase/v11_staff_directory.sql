begin;
create or replace function public.staff_directory()
returns table(id uuid,full_name text,role text,email text,last_sign_in_at timestamptz)
language sql stable security definer set search_path='' as $$
 select p.id,p.full_name,p.role::text,u.email::text,u.last_sign_in_at
 from public.profiles p join auth.users u on u.id=p.id
 where p.role::text in ('owner','admin','provider','nurse_ma','front_desk','billing')
 and exists(select 1 from public.profiles a where a.id=auth.uid()
 and a.role::text in ('owner','admin','provider','nurse_ma','front_desk','billing')
 and (p.id=a.id or a.role::text in ('owner','admin')))
 order by p.full_name nulls last,p.id
$$;
create or replace function public.save_staff_profile(target uuid,display_name text,new_role text default null)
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
 role=coalesce(new_role::public.app_role,p.role)
 where p.id=target and (p.id=auth.uid() or p.role::text in ('provider','nurse_ma','front_desk','billing')
 or (actor_role='owner' and p.role::text='admin'))
 and (new_role is null or p.role::text in ('provider','nurse_ma','front_desk','billing'));
 if not found then raise exception 'This profile is protected or unavailable.'; end if;
end;
$$;
revoke all on function public.staff_directory() from public,anon;
revoke all on function public.save_staff_profile(uuid,text,text) from public,anon;
grant execute on function public.staff_directory() to authenticated;
grant execute on function public.save_staff_profile(uuid,text,text) to authenticated;
commit;
