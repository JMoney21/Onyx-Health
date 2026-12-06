"use client";
import {FormEvent,useEffect,useState} from "react";
import ProviderShell from "../ProviderShell";
import {supabase} from "../../../lib/supabase";
import "./team.css";

type Member={id:string;full_name:string|null;role:string;email:string|null;last_sign_in_at:string|null;staff_title:string|null;staff_phone:string|null;staff_start_date:string|null;staff_bio:string|null};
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
   const {error}=await supabase.rpc("save_staff_profile",{target:selected.id,display_name:f.get("full_name"),new_role:f.get("role"),title:f.get("title"),phone:f.get("phone"),start_date:f.get("start_date")||null,bio:f.get("bio")});
   if(error){setMsg(error.message);return;}
   if(selected.id===uid){window.location.reload();return;}
   setSelected(null);setMsg("Staff profile saved.");await load();
  }finally{setBusy(false)}
 }
 async function invite(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const form=e.currentTarget;const f=new FormData(form);setBusy(true);setMsg("");
  try{
   const {data:{session}}=await supabase.auth.getSession();
   if(!session){setMsg("Please sign in again.");return;}
   const res=await fetch("/api/team/invite",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({name:f.get("name"),email:f.get("email")})});
   const result=await res.json();setMsg(result.message);
   if(res.ok){form.reset();await load();}
  }catch{setMsg("Could not confirm the invitation. Check the directory before retrying.");}finally{setBusy(false)}
 }
 async function password(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const form=e.currentTarget;const f=new FormData(form);
  if(f.get("new_password")!==f.get("confirm_password")){setMsg("New passwords do not match.");return;}
  setBusy(true);setMsg("");
  try{
   const {data:{user}}=await supabase.auth.getUser();
   if(!user?.email||user.id!==uid){setMsg("Please sign in again.");return;}
   const verified=await supabase.auth.signInWithPassword({email:user.email,password:String(f.get("current_password"))});
   if(verified.error||verified.data.user?.id!==uid){setMsg("Could not verify your current password.");return;}
   const {error}=await supabase.auth.updateUser({password:String(f.get("new_password"))});
   if(error)setMsg(error.message);else{form.reset();setMsg("Password updated.");}
  }catch{setMsg("Unable to change your password.");}finally{setBusy(false)}
 }
 function tenure(start:string){
  const now=new Date(),d=new Date(start+"T00:00:00");
  const months=(now.getFullYear()-d.getFullYear())*12+now.getMonth()-d.getMonth()-(now.getDate()<d.getDate()?1:0);
  if(d>now)return "Starts "+start;
  if(months<=0)return "Less than a month";
  return [Math.floor(months/12)?Math.floor(months/12)+" yr":"",months%12?months%12+" mo":""].filter(Boolean).join(" ");
 }
 function card(x:Member){return <article className="card team-person" key={x.id}><div className="team-initial" aria-hidden="true">{(x.full_name||x.email||"?")[0].toUpperCase()}</div><div><h3>{x.full_name||"Name not set"}</h3><span>{roles[x.role]}{x.staff_title?" · "+x.staff_title:""}</span>{x.staff_phone&&<p>{x.staff_phone}</p>}{x.staff_start_date&&<p>Started {x.staff_start_date} · {tenure(x.staff_start_date)}</p>}{x.staff_bio&&<p>{x.staff_bio}</p>}<p>{x.email||"No sign-in email"}</p><small>Last sign-in: {x.last_sign_in_at?new Date(x.last_sign_in_at).toLocaleString():"Not recorded"}</small></div>{canEdit(x)&&<button className="btn secondary" disabled={busy} onClick={()=>{setSelected(x);setMsg("")}}>Edit profile</button>}</article>}
 return <div className="team"><header className="team-hero"><span>ONYX HEALTH · STAFF WORKSPACE</span><h1>Team &amp; Profile</h1><p>Manage your profile and see staff sign-in details from one place.</p></header>
 {msg&&<div className="notice" role="status">{msg}</div>}{loading&&<p role="status">Loading profiles…</p>}
 {selected&&<form key={selected.id} className="card formGrid" onSubmit={save}><h2>Edit {selected.id===uid?"my profile":selected.full_name||"staff profile"}</h2><label>Display name<input name="full_name" defaultValue={selected.full_name||""} maxLength={100} required/></label><label>Job title<input name="title" maxLength={100} defaultValue={selected.staff_title||""}/></label><label>Work phone<input name="phone" type="tel" maxLength={40} defaultValue={selected.staff_phone||""}/></label><label>Work start date<input name="start_date" type="date" defaultValue={selected.staff_start_date||""} disabled={!manager}/></label><label>Professional bio<textarea name="bio" maxLength={2000} defaultValue={selected.staff_bio||""}/></label>{selected.id!==uid&&manager&&editable.includes(selected.role)&&<label>Workspace role<select name="role" defaultValue={selected.role}>{editable.map(r=><option key={r} value={r}>{roles[r]}</option>)}</select></label>}<button className="btn button" disabled={busy}>{busy?"Saving…":"Save profile"}</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>setSelected(null)}>Cancel</button></form>}
 {me&&<section><h2>My profile</h2>{card(me)}<details className="card"><summary>Change my password</summary><form className="formGrid" onSubmit={password}><label>Current password<input name="current_password" type="password" autoComplete="current-password" required/></label><label>New password<input name="new_password" type="password" autoComplete="new-password" minLength={8} required/></label><label>Confirm new password<input name="confirm_password" type="password" autoComplete="new-password" minLength={8} required/></label><button className="btn button" disabled={busy}>Update password</button></form></details></section>}
 {manager&&<section><details className="card"><summary>Invite a provider</summary><form className="formGrid" onSubmit={invite}><label>Full name<input name="name" maxLength={100} required/></label><label>Work email<input name="email" type="email" maxLength={254} required/></label><button className="btn button" disabled={busy}>Send invitation</button></form></details><div className="team-tools"><h2>Staff directory</h2><input aria-label="Search staff" placeholder="Search name, email, or role" value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="team-grid">{rows.filter(x=>[x.full_name,x.email,roles[x.role]].join(" ").toLowerCase().includes(query.trim().toLowerCase())).map(card)}</div><p className="muted">Account disabling and sign-in email changes are handled in Supabase Authentication.</p></section>}</div>;
}
