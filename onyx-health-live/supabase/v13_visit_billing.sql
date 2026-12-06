begin;
create table if not exists public.visit_billing (
 encounter_id uuid primary key references public.encounters(id) on delete restrict,
 status text not null check (status in ('ready','pending','review','finalized','self_pay')),
 claim_reference text check (char_length(claim_reference)<=100),
 charge_cents integer not null check (charge_cents>=0),
 insurer_paid_cents integer not null check (insurer_paid_cents>=0),
 adjustment_cents integer not null check (adjustment_cents>=0),
 responsibility_cents integer not null check (responsibility_cents>=0),
 patient_paid_cents integer not null check (patient_paid_cents>=0),
 check (status<>'finalized' or charge_cents::bigint=insurer_paid_cents::bigint+adjustment_cents+responsibility_cents),
 check (status<>'self_pay' or (insurer_paid_cents=0 and charge_cents::bigint=adjustment_cents::bigint+responsibility_cents)),
 check (status<>'pending' or nullif(btrim(claim_reference),'') is not null)
);
alter table public.visit_billing enable row level security;
revoke all on public.visit_billing from public,anon,authenticated;
grant select,insert,update on public.visit_billing to authenticated;
drop policy if exists "Billing staff access" on public.visit_billing;
create policy "Billing staff access" on public.visit_billing for all to authenticated
using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role::text in ('owner','admin','billing')))
with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role::text in ('owner','admin','billing')));
commit;
