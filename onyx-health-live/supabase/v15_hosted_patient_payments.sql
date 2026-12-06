begin;
alter table public.visit_billing
 add column if not exists hosted_invoice_url text,
 add column if not exists hosted_invoice_amount_cents integer;

alter table public.visit_billing drop constraint if exists visit_billing_hosted_invoice_check;
alter table public.visit_billing add constraint visit_billing_hosted_invoice_check check (
 (hosted_invoice_url is null and hosted_invoice_amount_cents is null)
 or (hosted_invoice_url is not null and hosted_invoice_amount_cents is not null
 and char_length(hosted_invoice_url)<=2048
 and hosted_invoice_url ~ '^https://invoice[.]stripe[.]com/i/[^[:space:]]+$'
 and hosted_invoice_amount_cents>0)
);

drop function if exists public.patient_billing_summary();
create or replace function public.patient_billing_summary()
returns table (
  encounter_id uuid,
  note_created_at timestamptz,
  patient_responsibility_cents integer,
  net_payments_cents integer,
  billing_status text,
  hosted_invoice_url text
)
language sql stable security definer set search_path = ''
as $$
  select b.encounter_id,e.created_at::timestamptz,b.responsibility_cents,b.patient_paid_cents,b.status,
    case when b.hosted_invoice_amount_cents=b.responsibility_cents-b.patient_paid_cents
      and b.hosted_invoice_amount_cents>0 then b.hosted_invoice_url end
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
