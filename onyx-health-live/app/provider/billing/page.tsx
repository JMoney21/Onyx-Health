"use client";
import {FormEvent,useEffect,useState} from "react";
import {supabase} from "../../../lib/supabase";
import ProviderShell from "../ProviderShell";
import "./billing.css";

const fields={charge_cents:"Total charges",insurer_paid_cents:"Insurance paid",adjustment_cents:"Adjustments",responsibility_cents:"Confirmed patient responsibility",patient_paid_cents:"Net patient payments received (after refunds)"} as const;
type Money=keyof typeof fields;
type Entry=Record<Money,number>&{encounter_id:string;status:string;claim_reference:string|null;hosted_invoice_url:string|null;hosted_invoice_amount_cents:number|null};
type Visit={id:string;created_at:string;patients:{first_name:string;last_name:string}|{first_name:string;last_name:string}[]|null};
const states:Record<string,string>={ready:"Ready for billing",pending:"Claim pending",review:"Needs review",finalized:"Insurance finalized",self_pay:"Self-pay confirmed"};
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
function cents(raw:FormDataEntryValue|null){
 const value=String(raw??"").trim();
 if(!/^\d{1,7}(\.\d{1,2})?$/.test(value))throw new Error("Enter a nonnegative amount with up to two decimal places.");
 const [whole,frac=""]=value.split(".");
 return Number(whole)*100+Number(frac.padEnd(2,"0"));
}
export default function Billing(){return <ProviderShell active="Billing"><Ledger/></ProviderShell>}
function Ledger(){
 const [allowed,setAllowed]=useState<boolean|null>(null),[entries,setEntries]=useState<Entry[]>([]),[visits,setVisits]=useState<Visit[]>([]),[id,setId]=useState(""),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false),[ready,setReady]=useState(false);
 async function load(){
  const {data:{user}}=await supabase.auth.getUser();
  if(!user){setAllowed(false);return}
  const role=await supabase.from("profiles").select("role").eq("id",user.id).single();
  const ok=["owner","admin","billing"].includes(role.data?.role);
  setAllowed(ok);if(!ok)return;
  const [ledger,enc]=await Promise.all([supabase.from("visit_billing").select("*"),supabase.from("encounters").select("id,created_at,patients(first_name,last_name)").order("created_at",{ascending:false}).limit(100)]);
  if(ledger.error||enc.error){setReady(false);setMsg("Unable to load billing. Check that the billing migration is installed.");return}
  setEntries(ledger.data||[]);setVisits(enc.data||[]);setReady(true);
 }
 useEffect(()=>{void load()},[]);
 const entry=entries.find(x=>x.encounter_id===id);
 const balance=entry&&["finalized","self_pay"].includes(entry.status)?entry.responsibility_cents-entry.patient_paid_cents:null;
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!id||busy||!ready)return;
  setBusy(true);setMsg("");
  try{
   const f=new FormData(e.currentTarget);
   const amounts=Object.fromEntries(Object.keys(fields).map(k=>[k,cents(f.get(k))])) as Record<Money,number>;
   const status=String(f.get("status")),claim_reference=String(f.get("claim_reference")||"").trim()||null;
   if(status==="pending"&&!claim_reference)throw new Error("Enter the payer claim reference before marking a claim pending.");
   if(["finalized","self_pay"].includes(status)&&(amounts.charge_cents!==amounts.insurer_paid_cents+amounts.adjustment_cents+amounts.responsibility_cents||(status==="self_pay"&&amounts.insurer_paid_cents!==0)))throw new Error("Charges must equal insurance paid, adjustments, and patient responsibility. Self-pay cannot include an insurance payment.");
   const link=String(f.get("invoice_url")||"").trim()||null;
   const invoiceCents=link?cents(f.get("invoice_amount")):null;
   if(link&&(!/^https:\/\/invoice[.]stripe[.]com\/i\/\S+$/.test(link)||link.length>2048))throw new Error("Use a Stripe hosted invoice link.");
   if(link&&(!["finalized","self_pay"].includes(status)||!invoiceCents||invoiceCents!==amounts.responsibility_cents-amounts.patient_paid_cents))throw new Error("The invoice must match the positive remaining balance on a finalized or self-pay bill. If the balance changed, reconcile the invoice in Stripe and clear or replace the link.");
   const result=await supabase.from("visit_billing").upsert({encounter_id:id,status,claim_reference,hosted_invoice_url:link,hosted_invoice_amount_cents:invoiceCents,...amounts}).select().single();
   if(result.error)throw new Error("Billing record was not saved.");
   setEntries(current=>[...current.filter(x=>x.encounter_id!==id),result.data]);setMsg("Billing record saved.");
  }catch(err){setMsg(err instanceof Error?err.message:"Unable to save billing.")}finally{setBusy(false)}
 }
 if(allowed===null)return <p role="status">Checking billing access…</p>;
 if(!allowed)return <p>Billing is available to owners, admins, and billing staff.</p>;
 return <div className="ob-workspace"><header className="card ob-hero" style={{background:"#11233c",color:"white",borderBottom:"3px solid #cba961"}}><span style={{color:"#f0d08a"}}>ONYX HEALTH · REVENUE WORKSPACE</span><h1 style={{color:"white"}}>Billing</h1><p>Track claims and reconcile patient balances by encounter.</p></header>
 <div className="ob-guide"><strong>01 · Select encounter</strong><strong>02 · Reconcile balance</strong><strong>03 · Publish payment link</strong></div>
 {msg&&<div className="notice" role="status">{msg}</div>}
 <label>Recent encounters <select disabled={!ready||busy} value={id} onChange={e=>{setId(e.target.value);setMsg("")}}><option value="">Choose an encounter</option>{visits.map(v=>{const p=Array.isArray(v.patients)?v.patients[0]:v.patients;return <option key={v.id} value={v.id}>{p?[p.first_name,p.last_name].join(" "):"Patient"} · {new Date(v.created_at).toLocaleString()} · {v.id.slice(0,8)}</option>})}</select></label>
 {id&&<><div className="card ob-balance"><span>Patient balance · last saved</span><strong>{balance===null?"Patient balance not released":balance<0?"Patient credit: "+money.format(-balance/100):balance===0?"Paid · no balance due":"Patient balance due: "+money.format(balance/100)}</strong></div>
 <form className="card formGrid" key={id} onSubmit={save}>
 <label>Billing status<select name="status" defaultValue={entry?.status||"ready"}>{Object.entries(states).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Payer claim reference<input name="claim_reference" defaultValue={entry?.claim_reference||""} maxLength={100}/></label>
 {(Object.keys(fields) as Money[]).map(k=><label key={k}>{fields[k]} ($)<input name={k} type="number" min="0" max="9999999.99" step="0.01" defaultValue={((entry?.[k]??0)/100).toFixed(2)} required/></label>)}
 <fieldset className="ob-payment"><legend>Patient portal checkout</legend><p>Paste an open hosted invoice for this patient and exact balance. Confirm payments in Stripe and record them here. Removing a link does not cancel the Stripe invoice; void or reconcile the old invoice before replacing it.</p><label>Stripe hosted invoice URL<input name="invoice_url" type="url" maxLength={2048} defaultValue={entry?.hosted_invoice_url||""}/></label><label>Invoice amount ($)<input name="invoice_amount" type="number" min="0.01" step="0.01" defaultValue={entry?.hosted_invoice_amount_cents? (entry.hosted_invoice_amount_cents/100).toFixed(2):""}/></label></fieldset>
 <button className="btn button" disabled={busy}>{busy?"Saving…":"Save billing record"}</button></form></>}</div>
}
