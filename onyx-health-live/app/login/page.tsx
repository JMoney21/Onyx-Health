"use client";
import {FormEvent,useEffect,useState} from "react";
import {ArrowUpRight,ShieldCheck,Stethoscope} from "lucide-react";
import {supabase,isSupabaseConfigured} from "../../lib/supabase";
import "../portal/portal.css";
import "../provider/provider.css";
const staffRoles=["owner","admin","provider","nurse_ma","front_desk","billing"];
export default function Login(){
const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false);
const [mode,setMode]=useState<"login"|"request"|"reset">("login");
const [confirm,setConfirm]=useState("");
const [ready,setReady]=useState(false);
useEffect(()=>{
 let active=true;
 const recovering=new URLSearchParams(location.search).get("recovery")==="1" || new URLSearchParams(location.hash.slice(1)).get("type")==="recovery";
 if(recovering)setMode("reset");
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
  if(!active)return;
  if(event==="PASSWORD_RECOVERY"){setMode("reset");setReady(Boolean(session));setMsg("");}
  if(event==="SIGNED_OUT")setReady(false);
 });
 if(recovering)supabase.auth.getSession().then(({data,error})=>{
  if(!active)return;
  if(!error&&data.session){setReady(true);return;}
  setMode("request");setMsg("This reset link is missing or expired. Request a new link below.");
 }).catch(()=>{if(active){setMode("request");setMsg("Unable to verify this link. Please request a new one.");}});
 return()=>{active=false;subscription.unsubscribe();};
},[]);
function switchMode(next:"login"|"request"){
 setMode(next);setMsg("");setPassword("");setConfirm("");
 history.replaceState({},"",location.pathname);
}
async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;setMsg("");if(!isSupabaseConfigured){setMsg("Workspace connection is not configured.");return}setBusy(true);try{
if(mode==="request"){
 const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:location.origin+"/login?recovery=1"});
 setMsg(error?error.message:"If an account exists for this email, a reset link will be sent. Check your inbox and spam folder.");return;
}
if(mode==="reset"){
 if(!ready){setMsg("Open a valid reset link from your email first.");return;}
 if(password!==confirm){setMsg("The passwords do not match.");return;}
 const {error}=await supabase.auth.updateUser({password});
 if(error){setMsg(error.message);return;}
 const {error:signOutError}=await supabase.auth.signOut({scope:"local"});
 switchMode("login");setReady(false);
 setMsg(signOutError?"Password updated. Close this tab and reopen sign-in to use your new password.":"Password updated. Sign in with your new password.");return;
}
const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error){setMsg(error.message);return}const profile=await supabase.from("profiles").select("role").eq("id",data.user.id).single();if(profile.error||!staffRoles.includes(profile.data?.role)){await supabase.auth.signOut();setMsg("This account does not have provider or staff access. Patients can use the patient portal sign-in below.");return}location.href="/provider"}catch{setMsg("Unable to sign in. Please try again.")}finally{setBusy(false)}}
return <main className="patientLogin providerLogin"><section className="pp-login-story"><a href="/" className="pp-login-logo"><img src="/images/onyx-health-logo-selected.jpeg" alt="Onyx Health" width="1536" height="584"/></a><div><span className="pp-eyebrow">EXCEPTIONAL CARE STARTS HERE</span><h2>Your patients.<br/>Your practice.<br/><em>One connected team.</em></h2><p>A thoughtful workspace for the people behind the care. Manage appointments, review charts, and document each patient’s next chapter.</p><div className="pp-login-note"><Stethoscope size={23}/><span>Built around your workflow.<br/>Designed around your patients.</span></div></div><a href="/" className="pp-link">Explore Onyx Health <ArrowUpRight size={17}/></a></section><section className="pp-login-panel"><form className="authCard" onSubmit={submit}><span className="pp-login-shield"><ShieldCheck size={23}/></span><span className="pp-eyebrow">PROVIDER & STAFF SIGN IN</span><h1>{mode==="login"?<>Care starts <em>with you.</em></>:mode==="request"?<>Reset your <em>password.</em></>:<>Choose a new <em>password.</em></>}</h1><p>{mode==="login"?"Sign in to your Onyx Health workspace.":mode==="request"?"Enter your Onyx account email to receive a reset link.":"Enter and confirm your new password."}</p>{mode!=="reset"&&<label>Email address<input type="email" autoComplete="username" placeholder="you@example.com" required value={email} onChange={e=>setEmail(e.target.value)}/></label>}{mode!=="request"&&<label>{mode==="reset"?"New password":"Password"}<input type="password" minLength={mode==="reset"?8:undefined} autoComplete={mode==="reset"?"new-password":"current-password"} required value={password} onChange={e=>setPassword(e.target.value)}/></label>}{mode==="reset"&&<label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}<button className="btn formBtn" disabled={busy||(mode==="reset"&&!ready)}>{busy?"Please wait…":mode==="request"?"Send reset link":mode==="reset"?"Save new password":"Open your workspace"}<ArrowUpRight size={17}/></button>{msg&&<div className="notice" role="alert">{msg}</div>}<div className="pp-login-links"><button type="button" className="pp-link" style={{background:"none",border:0,padding:0,font:"inherit",cursor:"pointer"}} disabled={busy} onClick={()=>switchMode(mode==="login"?"request":"login")}>{mode==="login"?"Forgot password?":"Back to sign in"}</button></div><div className="pp-login-links"><a href="/">Back to homepage</a><a href="/portal/login">Patient sign in <ArrowUpRight size={14}/></a></div></form></section></main>;
}
