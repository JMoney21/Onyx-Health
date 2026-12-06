"use client";
import {FormEvent,useEffect,useState} from "react";
import ProviderShell from "../ProviderShell";
import {supabase} from "../../../lib/supabase";
import "./team.css";

type Member={id:string;full_name:string|null;role:string;email:string|null;last_sign_in_at:string|null};
const roles:Record<string,string>={owner:"Owner",admin:"Admin",provider:"Provider",nurse_ma:"Nurse / MA",front_desk:"Front desk",billing:"Billing"};
const editable=["provider","nurse_ma","front_desk","billing"];
export default function Team(){return <ProviderShell active="Team & Profile"><Directory/></ProviderShell>}
function Directory(){
 const [uid,setUid]=useState(""),[rows,setRows]=useState<Member[]>([]),[query,setQuery]=useState(""),[msg,setMsg]=useState(""),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[selected,setSelected]=useState<Member|null>(null);
 async function load(){
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user){setMsg("Sign in again to open your profile.");setLoading(false);return;}
  setUid(user.id);
  const {data,error}=await supabase.rpc("staff_directory");
  if(error)setMsg(error.code==="PGRST202"?"Run the staff directory migration in Supabase first.":"Unable to load staff profiles.");
  else setRows(data||[]);
  setLoading(false);
 }
 useEffect(()=>{void load()},[]);
 const me=rows.find(x=>x.id===uid);
 const manager=me?.role==="owner"||me?.role==="admin";
 const canEdit=(x:Member)=>x.id===uid||(manager&&(editable.includes(x.role)||(me?.role==="owner"&&x.role==="admin")));
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!selected||busy)return;
  const f=new FormData(e.currentTarget);
  setBusy(true);setMsg("");
  try{
   const {error}=await supabase.rpc("save_staff_profile",{target:selected.id,display_name:f.get("full_name"),new_role:f.get("role")});
   if(error){setMsg(error.message);return;}
   if(selected.id===uid){window.location.reload();return;}
   setSelected(null);setMsg("Staff profile saved.");await load();
  }finally{setBusy(false)}
 }
 function card(x:Member){return <article className="card team-person" key={x.id}><div className="team-initial" aria-hidden="true">{(x.full_name||x.email||"?")[0].toUpperCase()}</div><div><h3>{x.full_name||"Name not set"}</h3><span>{roles[x.role]}</span><p>{x.email||"No sign-in email"}</p><small>Last sign-in: {x.last_sign_in_at?new Date(x.last_sign_in_at).toLocaleString():"Not recorded"}</small></div>{canEdit(x)&&<button className="btn secondary" disabled={busy} onClick={()=>{setSelected(x);setMsg("")}}>Edit profile</button>}</article>}
 return <div className="team"><header className="team-hero"><span>ONYX HEALTH · STAFF WORKSPACE</span><h1>Team &amp; Profile</h1><p>Manage your profile and see staff sign-in details from one place.</p></header>
 {msg&&<div className="notice" role="status">{msg}</div>}{loading&&<p role="status">Loading profiles…</p>}
 {selected&&<form key={selected.id} className="card formGrid" onSubmit={save}><h2>Edit {selected.id===uid?"my profile":selected.full_name||"staff profile"}</h2><label>Display name<input name="full_name" defaultValue={selected.full_name||""} maxLength={100} required/></label>{selected.id!==uid&&manager&&editable.includes(selected.role)&&<label>Workspace role<select name="role" defaultValue={selected.role}>{editable.map(r=><option key={r} value={r}>{roles[r]}</option>)}</select></label>}<button className="btn button" disabled={busy}>{busy?"Saving…":"Save profile"}</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>setSelected(null)}>Cancel</button></form>}
 {me&&<section><h2>My profile</h2>{card(me)}<p><a href="/login">Open sign-in to reset your password</a></p></section>}
 {manager&&<section><div className="team-tools"><h2>Staff directory</h2><input aria-label="Search staff" placeholder="Search name, email, or role" value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="team-grid">{rows.filter(x=>[x.full_name,x.email,roles[x.role]].join(" ").toLowerCase().includes(query.trim().toLowerCase())).map(card)}</div><p className="muted">Staff invitations, account disabling, and sign-in email changes are handled in Supabase Authentication.</p></section>}</div>;
}
