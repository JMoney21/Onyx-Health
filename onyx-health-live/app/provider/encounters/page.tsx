"use client";
import {useEffect,useState} from "react";
import {CalendarDays,FileText,ArrowUpRight,Search} from "lucide-react";
import {supabase} from "../../../lib/supabase";
import ProviderShell from "../ProviderShell";

type Patient={first_name:string;last_name:string;mrn:string|null};
type Encounter={id:string;chief_complaint:string|null;status:string;created_at:string;patients:Patient|Patient[]|null};
function patient(x:Encounter){return Array.isArray(x.patients)?x.patients[0]:x.patients}
function name(x:Encounter){const p=patient(x);return p?[p.first_name,p.last_name].filter(Boolean).join(" "):"Patient unavailable"}
function day(d:Date){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}

export default function Encounters(){return <ProviderShell active="Encounters"><EncounterList/></ProviderShell>}
function EncounterList(){
 const [rows,setRows]=useState<Encounter[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 const [query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[date,setDate]=useState("");
 useEffect(()=>{
  let active=true;
  async function load(){
   try{
    const {data,error}=await supabase.from("encounters").select("id,chief_complaint,status,created_at,patients(first_name,last_name,mrn)").order("created_at",{ascending:false}).order("id",{ascending:false});
    if(!active)return;
    if(error)setFailed(true);else setRows(data||[]);
   }catch{if(active)setFailed(true)}finally{if(active)setLoading(false)}
  }
  void load();return()=>{active=false};
 },[]);
 const groups=new Map<string,Encounter[]>();
 for(const x of rows){
  const key=day(new Date(x.created_at));
  if((date&&key!==date)||(filter!=="all"&&x.status!==filter))continue;
  if(![name(x),patient(x)?.mrn,x.chief_complaint].join(" ").toLowerCase().includes(query.trim().toLowerCase()))continue;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(x);
 }
 return <div className="enc-index">
 <header className="enc-hero"><span><FileText size={18}/> ONYX HEALTH · CLINICAL DOCUMENTATION</span><h1>Encounters</h1><p>Find draft and signed clinical notes by the date they were created.</p></header>
 <div className="enc-tools" aria-label="Filter encounters">
 <label><Search size={17}/> Search notes<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, MRN, or chief complaint"/></label>
 <label>Date created<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
 <label>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="signed">Signed</option></select></label>
 {(date||query||filter!=="all")&&<button type="button" onClick={()=>{setDate("");setQuery("");setFilter("all")}}>Clear filters</button>}
 </div>
 {loading?<p role="status">Loading encounters…</p>:failed?<p role="alert">Unable to load encounters. Refresh the page to try again.</p>:groups.size===0?<div className="empty">{rows.length?"No encounters match your filters.":"No encounters yet. Check in a scheduled patient, then choose Start Encounter."}</div>:
 Array.from(groups,([key,items])=><section className="enc-day" key={key}><header><CalendarDays aria-hidden="true" size={20}/><h2>{new Date(items[0].created_at).toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric",year:"numeric"})}</h2><span>{items.length} {items.length===1?"note":"notes"}</span></header>
 {items.map(x=><a key={x.id} className="enc-item" href={`/provider/encounters/${x.id}`}><time dateTime={x.created_at}>{new Date(x.created_at).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"})}</time><div><strong>{name(x)}</strong><small>{x.chief_complaint||"No chief complaint entered"}</small></div><span className="enc-status" data-state={x.status}>{x.status.replace(/_/g," ")}</span><span className="enc-action">{x.status==="draft"?"Open draft":"View note"} <ArrowUpRight size={16}/></span></a>)}</section>)}
 <style jsx>{`
 .enc-index{display:grid;gap:17px;color:#12243c}.enc-hero{padding:clamp(22px,4vw,40px);border-radius:20px;background:radial-gradient(ellipse at 92% 0%,#39536e,transparent 65%),#11233c;color:white;border-bottom:3px solid #cba961}.enc-hero span{display:flex;gap:8px;align-items:center;color:#f0d08a;font-size:.72rem;font-weight:800;letter-spacing:.12em}.enc-hero h1{color:white;font:normal clamp(2.4rem,5vw,4rem)/1.1 Georgia,serif;margin:10px 0}.enc-hero p{margin:0;color:#e0e9f4}
 .enc-tools,.enc-day{border:1px solid #dce5ef;background:white;border-radius:15px;box-shadow:0 5px 16px #12243c0a}.enc-tools{padding:14px;display:flex;flex-wrap:wrap;align-items:end;gap:12px}.enc-tools label{display:flex;flex-wrap:wrap;align-items:center;gap:5px;font-size:.8rem;font-weight:700}.enc-tools label:first-child{flex:1 1 235px}.enc-tools input,.enc-tools select,.enc-tools button{border:1px solid #dce5ef;border-radius:8px;padding:8px;background:#f7f9fc;color:inherit}.enc-tools label:first-child input{width:100%}.enc-tools button{cursor:pointer}
 .enc-day{overflow:hidden}.enc-day header{display:flex;align-items:center;gap:9px;padding:14px 16px;background:#f2f5fa}.enc-day header svg{color:#84601b;flex:none}.enc-day h2{margin:0;font-size:1.1rem}.enc-day header span{margin-left:auto;white-space:nowrap;font-size:.8rem}.enc-item{display:grid;grid-template-columns:85px minmax(0,1fr) auto auto;align-items:center;gap:12px;padding:13px 16px;border-top:1px solid #e5ebf2;color:inherit;text-decoration:none}.enc-item:hover,.enc-item:focus-visible{background:#fff8e8}.enc-item small{display:block;color:#52637a;margin-top:3px;overflow-wrap:anywhere}.enc-item time{font-size:.8rem}.enc-status{font-size:.75rem;padding:4px 8px;border-radius:99px;background:#edf1f6;text-transform:capitalize}.enc-status[data-state=draft]{background:#fff0ca}.enc-status[data-state=signed]{background:#e5f4ea}.enc-action{display:flex;align-items:center;gap:4px;font-size:.8rem;font-weight:750}
 @media(max-width:620px){.enc-item{grid-template-columns:70px minmax(0,1fr) auto;gap:8px}.enc-action{grid-column:2}}
 `}</style>
 </div>;
}
