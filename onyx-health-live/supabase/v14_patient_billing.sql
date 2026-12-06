begin;
create or replace function public.patient_billing_summary()
returns table (
  encounter_id uuid,
  note_created_at timestamptz,
  patient_responsibility_cents integer,
  net_payments_cents integer,
  billing_status text
)
language sql stable security definer set search_path = ''
as $$
  select b.encounter_id,e.created_at::timestamptz,b.responsibility_cents,b.patient_paid_cents,b.status
  from public.visit_billing b
  join public.encounters e on e.id=b.encounter_id
  join public.patients p on p.id=e.patient_id
  where p.user_id=(select auth.uid())
    and b.status in ('finalized','self_pay')
  order by e.created_at desc,b.encounter_id;
$$;
revoke all on function public.patient_billing_summary() from public, anon, authenticated;
grant execute on function public.patient_billing_summary() to authenticated;
commit;
