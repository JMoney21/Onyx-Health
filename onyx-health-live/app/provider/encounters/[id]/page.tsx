"use client";
import {FormEvent,KeyboardEvent,useEffect,useState} from 'react';import {supabase} from '../../../../lib/supabase';import ProviderShell from '../../ProviderShell';
import {FileText,ArrowRight,PenLine} from 'lucide-react';
import './encounter-editor.css';
import NoteBuilder from "./NoteBuilder";
import templates from '../noteTemplates.json';
const noteFields=['chief_complaint','hpi','ros','physical_exam','assessment','plan','follow_up'] as const;
const fieldLabels={chief_complaint:'Chief complaint',hpi:'History of present illness',ros:'Review of systems',physical_exam:'Physical exam',assessment:'Assessment',plan:'Plan / orders',follow_up:'Follow-up'};
const phrases={
 hpi:{field:'hpi',text:'Primary concern: [[fill in]]\nOnset and course: [[fill in]]\nAssociated symptoms and pertinent negatives: [[fill in]]\nWhat has been tried and response: [[fill in]]'},
 ros:{field:'ros',text:'Systems reviewed: [[fill in]]\nPertinent positives and negatives: [[fill in]]'},
 exam:{field:'physical_exam',text:'Exam performed and pertinent findings: [[fill in]]\nLimitations, if applicable: [[fill in]]'},
 assessment:{field:'assessment',text:'Problem or working diagnosis: [[fill in]]\nStatus and supporting findings: [[fill in]]\nDifferential or uncertainty, if relevant: [[fill in]]'},
 plan:{field:'plan',text:'Next steps by problem: [[fill in]]\nOrders or treatment decisions: [[fill in]]\nCounseling and shared decisions: [[fill in]]'},
 followup:{field:'follow_up',text:'Follow-up timing and purpose: [[fill in]]\nResults or referrals to track: [[fill in]]\nReturn precautions discussed: [[fill in]]'},
} as const;
type Phrase=keyof typeof phrases;
const emptyNote=()=>Object.fromEntries(noteFields.map(k=>[k,''])) as Record<string,string>;

export default function Encounter({params}:{params:{id:string}}){const [e,setE]=useState<any>(null),[v,setV]=useState<any>(null),[msg,setMsg]=useState('');
const [note,setNote]=useState<Record<string,string>>(emptyNote),[selectedTemplate,setSelectedTemplate]=useState('custom'),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false);
const chosenTemplate=templates.find(t=>t.id===selectedTemplate);
function edit(field:string,value:string){setNote(n=>({...n,[field]:value}));setDirty(true)}
function insertPhrase(key:Phrase){
 if(busy||e?.status==='signed')return;
 const {field,text}=phrases[key];
 setNote(n=>({...n,[field]:n[field]?.trim()?n[field]+'\n\n'+text:text}));
 setDirty(true);
 document.getElementById('note-'+field)?.focus();
}
function expand(ev:KeyboardEvent<HTMLTextAreaElement>,field:string){
 if(ev.nativeEvent.isComposing||ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey||![' ','Enter'].includes(ev.key))return;
 const input=ev.currentTarget,start=input.selectionStart,end=input.selectionEnd;
 if(start!==end)return;
 const match=input.value.slice(0,start).match(/(?:^|\s)\.([a-z]+)$/i);
 if(!match)return;
 const key=match[1].toLowerCase();
 if(!Object.prototype.hasOwnProperty.call(phrases,key))return;
 const phrase=phrases[key as Phrase];
 if(phrase.field!==field)return;
 ev.preventDefault();
 const offset=start-key.length-1;
 edit(field,input.value.slice(0,offset)+phrase.text+input.value.slice(end));
 const marker=offset+phrase.text.indexOf('[[fill in]]');
 requestAnimationFrame(()=>input.setSelectionRange(marker,marker+11));
}
function applyTemplate(){if(e?.status==='signed'||!chosenTemplate)return;const prompts=chosenTemplate.fields as Record<string,string>;setNote(n=>Object.fromEntries(noteFields.map(k=>[k,n[k]?.trim()?n[k]:prompts[k]||''])));setDirty(true);setMsg('Template inserted into empty sections. Existing text was preserved. Edit the prompts before saving or signing.')}

async function load(refreshNote=true){const {data,error}=await supabase.from('encounters').select('*,patients(id,first_name,last_name,mrn,date_of_birth)').eq('id',params.id).single();if(error)setMsg(error.message);else{setE(data);if(refreshNote){setNote(Object.fromEntries(noteFields.map(k=>[k,data[k]||''])));setDirty(false)}}const vv=await supabase.from('vitals').select('*').eq('encounter_id',params.id).order('recorded_at',{ascending:false}).limit(1);setV(vv.data?.[0]||null)}useEffect(()=>{load()},[params.id]);
useEffect(()=>{function warn(event:BeforeUnloadEvent){if(!dirty)return;event.preventDefault();event.returnValue=''}window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty]);
async function persistNote(){const fields=Object.fromEntries(noteFields.map(k=>[k,note[k]||null]));const result=await supabase.from('encounters').update(fields).eq('id',params.id).eq('status','draft').select('id').maybeSingle();if(result.error||!result.data){setMsg(result.error?.message||'This encounter could not be saved. Reload to check its status.');return false}setDirty(false);return true}
async function save(ev:FormEvent<HTMLFormElement>){ev.preventDefault();if(e?.status==='signed'||busy)return;setBusy(true);try{if(await persistNote())setMsg('Draft saved.')}catch{setMsg('Unable to save your note. Please try again.')}finally{setBusy(false)}}
async function saveVitals(ev:FormEvent<HTMLFormElement>){ev.preventDefault();if(e?.status==='signed'||busy)return;const f=new FormData(ev.currentTarget);const val=(k:string)=>f.get(k)?Number(f.get(k)):null;const payload={encounter_id:params.id,systolic:val('systolic'),diastolic:val('diastolic'),heart_rate:val('heart_rate'),respiratory_rate:val('respiratory_rate'),temperature_f:val('temperature_f'),oxygen_saturation:val('oxygen_saturation'),height_inches:val('height_inches'),weight_lbs:val('weight_lbs')};setBusy(true);try{const {error}=await supabase.from('vitals').insert(payload);if(error)setMsg(error.message);else{setMsg('Vitals saved.');await load(false)}}catch{setMsg('Unable to save vitals. Please try again.')}finally{setBusy(false)}}
async function sign(){if(e?.status==='signed'||busy)return;if(noteFields.some(k=>note[k]?.includes('[[fill in]]'))){setMsg('Complete or remove all [[fill in]] prompts before signing. You can still save a draft.');return;}if(!confirm('Review your note and replace any unused template prompts. Sign this encounter? Your current note will be saved and normal editing will be locked.'))return;setBusy(true);try{if(!await persistNote())return;const {data:{user}}=await supabase.auth.getUser();const result=await supabase.from('encounters').update({status:'signed',signed_at:new Date().toISOString(),signed_by:user?.id||null}).eq('id',params.id).eq('status','draft').select('id').maybeSingle();if(result.error||!result.data)setMsg(result.error?.message||'Unable to sign. Reload to check encounter status.');else{setMsg('Note signed.');await load()}}catch{setMsg('Unable to sign your note. Please try again.')}finally{setBusy(false)}}
if(!e)return <ProviderShell active="Encounters"><div className="notice">{msg||'Loading encounter…'}</div></ProviderShell>;const locked=e.status==='signed';return <ProviderShell active="Encounters"><div className="oe"><div className="pageTop oe-hero"><div><div className="eyebrow">Encounter · {e.status}</div><h1>{e.patients?.first_name} {e.patients?.last_name}</h1><p className="muted">MRN {e.patients?.mrn} · DOB {e.patients?.date_of_birth||'—'}</p></div>{!locked&&<button className="btn button" disabled={busy} onClick={sign}>{busy?'Saving…':'Save & sign note'}</button>}</div>{locked&&<div className="signedBanner">✓ Signed {e.signed_at?new Date(e.signed_at).toLocaleString():''} · Read-only clinical note</div>}{msg&&<div className="notice" role="status">{msg}</div>}{!locked&&<section className="card pv-template-picker"><div className="pv-template-heading"><span className="pv-template-icon"><FileText size={24}/></span><div><span className="eyebrow">MAKE EVERY NOTE YOUR OWN</span><h2>Start with a structure. Finish with your care.</h2><p>Choose a visit template or write freely. Template prompts remain editable.</p></div></div><div className="pv-template-controls"><label>Visit / note template<select value={selectedTemplate} disabled={busy} onChange={ev=>setSelectedTemplate(ev.target.value)}><option value="custom">Custom / free text — write my own</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>{chosenTemplate&&<button type="button" className="btn" disabled={busy} onClick={applyTemplate}>Insert into empty sections <ArrowRight size={17}/></button>}</div><p className="muted">{chosenTemplate?.description||'Write your own note in each section below. Choosing free text keeps your current text.'}</p><small>No findings, diagnoses, or treatments are filled in automatically.</small></section>}{!locked&&<section className="oe-phrases"><h2>Dot phrases</h2><p>Click to insert, or type the shortcut in its matching section and press Space or Enter. Replace or remove each [[fill in]] prompt before signing.</p><div>{(Object.keys(phrases) as Phrase[]).map(key=><button key={key} type="button" disabled={busy} onClick={()=>insertPhrase(key)}> .{key}</button>)}</div></section>}{!locked&&<NoteBuilder key={params.id} disabled={busy} append={fields=>{
setNote(current=>{const next={...current};for(const [field,text] of Object.entries(fields))next[field]=[current[field],text].filter(Boolean).join("\n\n");return next});setDirty(true);
}}/>}<div className="pv-note-status"><span><PenLine size={15}/> {locked?'Signed note':dirty?'Unsaved note changes':'Note up to date'}</span>{!locked&&<small>Save your draft before leaving this page.</small>}</div><form className="encounterForm" onSubmit={save}>{noteFields.map(field=><label key={field}>{fieldLabels[field]}{field==='chief_complaint'?<input name={field} value={note[field]||''} onChange={ev=>edit(field,ev.target.value)} disabled={locked||busy}/>:<textarea id={'note-'+field} onKeyDown={ev=>expand(ev,field)} name={field} value={note[field]||''} placeholder={`Write your ${fieldLabels[field].toLowerCase()}…`} onChange={ev=>edit(field,ev.target.value)} disabled={locked||busy}/>}</label>)}{!locked&&<button className="btn formBtn" disabled={busy}>{busy?'Saving…':'Save draft'}</button>}</form><section className="card vitals"><h2>Vitals</h2>{v&&<p className="muted">Latest: BP {v.systolic||'—'}/{v.diastolic||'—'} · HR {v.heart_rate||'—'} · SpO₂ {v.oxygen_saturation||'—'}% · Temp {v.temperature_f||'—'}°F</p>}{!locked&&<form className="vitalsGrid" onSubmit={saveVitals}><label>SBP<input name="systolic" type="number"/></label><label>DBP<input name="diastolic" type="number"/></label><label>HR<input name="heart_rate" type="number"/></label><label>RR<input name="respiratory_rate" type="number"/></label><label>Temp °F<input name="temperature_f" type="number" step=".1"/></label><label>SpO₂ %<input name="oxygen_saturation" type="number" step=".1"/></label><label>Height in<input name="height_inches" type="number" step=".1"/></label><label>Weight lb<input name="weight_lbs" type="number" step=".1"/></label><button className="btn formBtn" disabled={busy}>Save vitals</button></form>}</section></div></ProviderShell>}
