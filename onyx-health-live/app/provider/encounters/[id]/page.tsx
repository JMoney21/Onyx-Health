"use client";
import { FormEvent, KeyboardEvent, useRef, useEffect, useState } from "react";
import { supabase } from "../../../../lib/supabase";
import ProviderShell from "../../ProviderShell";
import {
  Activity,
  FileText,
  ListPlus,
  ClipboardCheck,
  Plus,
  X,
  Check,
  Lock,
  Save,
  ChevronRight,
  Circle,
  CircleAlert,
  Stethoscope,
} from "lucide-react";
import "./encounter-editor.css";
import Dictation from "./Dictation";
import { Mic } from "lucide-react";
import NoteBuilder from "./NoteBuilder";
import templates from "../noteTemplates.json";
const noteFields = [
  "chief_complaint",
  "hpi",
  "ros",
  "physical_exam",
  "assessment",
  "plan",
  "follow_up",
] as const;
const fieldLabels = {
  chief_complaint: "Chief complaint",
  hpi: "History of present illness",
  ros: "Review of systems",
  physical_exam: "Physical exam",
  assessment: "Assessment",
  plan: "Plan / orders",
  follow_up: "Follow-up",
};
const phrases = {
  hpi: {
    field: "hpi",
    text: "Primary concern: [[fill in]]\nOnset and course: [[fill in]]\nAssociated symptoms and pertinent negatives: [[fill in]]\nWhat has been tried and response: [[fill in]]",
  },
  ros: {
    field: "ros",
    text: "Systems reviewed: [[fill in]]\nPertinent positives and negatives: [[fill in]]",
  },
  exam: {
    field: "physical_exam",
    text: "Exam performed and pertinent findings: [[fill in]]\nLimitations, if applicable: [[fill in]]",
  },
  assessment: {
    field: "assessment",
    text: "Problem or working diagnosis: [[fill in]]\nStatus and supporting findings: [[fill in]]\nDifferential or uncertainty, if relevant: [[fill in]]",
  },
  plan: {
    field: "plan",
    text: "Next steps by problem: [[fill in]]\nOrders or treatment decisions: [[fill in]]\nCounseling and shared decisions: [[fill in]]",
  },
  followup: {
    field: "follow_up",
    text: "Follow-up timing and purpose: [[fill in]]\nResults or referrals to track: [[fill in]]\nReturn precautions discussed: [[fill in]]",
  },
} as const;
type Phrase = keyof typeof phrases;
type Field = (typeof noteFields)[number];
const hints: Record<Field, string> = {
  chief_complaint: "Reason for today’s visit",
  hpi: "Timeline, context, severity, prior treatment and response…",
  ros: "Document only the systems reviewed…",
  physical_exam: "Findings and any limitations of the exam…",
  assessment: "Problems addressed, supporting findings and clinical reasoning…",
  plan: "Decisions, orders, counseling and next steps by problem…",
  follow_up: "Timing, pending results and return precautions…",
};
const prompts: Partial<Record<Field, string[]>> = {
  hpi: [
    "Onset & course",
    "Associated symptoms",
    "Prior treatment",
    "Interval history",
    "Medication review",
    "Relevant history",
  ],
  physical_exam: [
    "General",
    "HEENT",
    "Cardiac",
    "Pulmonary",
    "Abdomen",
    "MSK",
    "Neuro",
    "Skin",
    "Psych",
    "GU",
    "Vascular",
    "Limitations",
  ],
  assessment: ["Differential", "Data reviewed", "Clinical reasoning"],
  plan: [
    "Medication changes",
    "Tests",
    "Referral",
    "Counseling",
    "Shared decisions",
  ],
  follow_up: ["Return interval", "Results to track", "Return precautions"],
};
const symptoms = [
  "Fever",
  "Fatigue",
  "Cough",
  "Chest pain",
  "Dyspnea",
  "Nausea",
  "Dizziness",
  "Headache",
];
const emptyNote = () =>
  Object.fromEntries(noteFields.map((k) => [k, ""])) as Record<string, string>;

export default function Encounter({ params }: { params: { id: string } }) {
  return <Visit key={params.id} params={params} />;
}
function Visit({ params }: { params: { id: string } }) {
  const [e, setE] = useState<any>(null),
    [v, setV] = useState<any>(null),
    [msg, setMsg] = useState("");
  const [note, setNote] = useState<Record<string, string>>(emptyNote),
    [selectedTemplate, setSelectedTemplate] = useState("custom"),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const review = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState("");
  const [symptom, setSymptom] = useState("");
  const builder = useRef<HTMLDialogElement>(null);
  const vitalsDialog = useRef<HTMLDialogElement>(null);
  const [responses, setResponses] = useState(false);
  const [active, setActive] = useState<Field>("chief_complaint");
  const [vitalChanges, setVitalChanges] = useState(false);
  const [voice, setVoice] = useState<{ field: Field; offset: number } | null>(
    null,
  );
  function dictate(field: Field) {
    if (busy || e.status !== "draft") return;
    const el = document.getElementById("note-" + field) as HTMLTextAreaElement;
    const offset =
      el.value.slice(el.selectionStart, el.selectionEnd) === "[[fill in]]"
        ? el.selectionStart
        : -1;
    setVoice({ field, offset });
  }
  const staged = Boolean(
    voice || problem.trim() || symptom.trim() || responses || vitalChanges,
  );
  const [restore, setRestore] = useState<Record<string, string> | null>(null);
  const pending = noteFields.filter((k) => note[k]?.includes("[[fill in]]"));
  const populated = noteFields.filter((k) => note[k]?.trim());
  const chosenTemplate = templates.find((t) => t.id === selectedTemplate);
  function edit(field: string, value: string) {
    setRestore(null);
    setMsg("");
    setNote((n) => ({ ...n, [field]: value }));
    setDirty(true);
  }
  function jump(field: string, start = 0, findPrompt = false) {
    requestAnimationFrame(() => {
      const input = document.getElementById(
        "note-" + field,
      ) as HTMLElement | null;
      if (!input) return;
      if (!(
        input instanceof HTMLTextAreaElement ||
        input instanceof HTMLInputElement
      )) {
        input.scrollIntoView({ block: "center" });
        return;
      }
      input.focus({ preventScroll: true });
      const pos = findPrompt ? input.value.indexOf("[[fill in]]", start) : -1;
      const index = pos < 0 ? input.value.length : pos;
      input.setSelectionRange(index, index + (pos < 0 ? 0 : 11));
      input.scrollIntoView({ block: "center" });
    });
  }
  function nextPrompt() {
    const focus = document.activeElement as HTMLInputElement | null;
    const index = noteFields.findIndex((k) => "note-" + k === focus?.id);
    if (
      index >= 0 &&
      note[noteFields[index]].indexOf(
        "[[fill in]]",
        focus!.selectionEnd ?? 0,
      ) >= 0
    ) {
      jump(noteFields[index], focus!.selectionEnd ?? 0, true);
      return;
    }
    const field =
      pending.find((k) => noteFields.indexOf(k) > index) ?? pending[0];
    if (field) jump(field, 0, true);
  }
  function appendSection(field: string, text: string) {
    if (busy || e?.status !== "draft") return;
    const previous = note[field] || "";
    edit(field, previous.trim() ? previous + "\n" + text : text);
    jump(field, previous.trim() ? previous.length : 0, true);
  }
  function insertPhrase(key: Phrase) {
    const { field, text } = phrases[key];
    appendSection(field, text);
  }
  function addProblem() {
    const title = problem.trim();
    if (!title || busy || e?.status !== "draft") return;
    const join = (value: string, text: string) =>
      [value, title + " — " + text].filter(Boolean).join("\n\n");
    setNote((n) => ({
      ...n,
      assessment: join(
        n.assessment,
        "Status and supporting findings: [[fill in]]",
      ),
      plan: join(n.plan, "Management and rationale: [[fill in]]"),
    }));
    setDirty(true);
    setRestore(note);
    setProblem("");
    setMsg("Problem added to assessment and plan.");
    jump("assessment", note.assessment.length, true);
  }
  function expand(ev: KeyboardEvent<HTMLTextAreaElement>, field: string) {
    if (
      ev.nativeEvent.isComposing ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey ||
      ![" ", "Enter"].includes(ev.key)
    )
      return;
    const input = ev.currentTarget,
      start = input.selectionStart,
      end = input.selectionEnd;
    if (start !== end) return;
    const match = input.value.slice(0, start).match(/(?:^|\s)\.([a-z]+)$/i);
    if (!match) return;
    const key = match[1].toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(phrases, key)) return;
    const phrase = phrases[key as Phrase];
    if (phrase.field !== field) return;
    ev.preventDefault();
    const offset = start - key.length - 1;
    edit(
      field,
      input.value.slice(0, offset) + phrase.text + input.value.slice(end),
    );
    const marker = offset + phrase.text.indexOf("[[fill in]]");
    requestAnimationFrame(() => input.setSelectionRange(marker, marker + 11));
  }
  function applyTemplate() {
    if (e?.status !== "draft" || !chosenTemplate || busy) return;
    setRestore(note);
    const prompts = chosenTemplate.fields as Record<string, string>;
    setNote((n) =>
      Object.fromEntries(
        noteFields.map((k) => [
          k,
          n[k]?.trim()
            ? n[k]
            : (prompts[k] || "").replace(/:[ \t]*$/gm, ": [[fill in]]"),
        ]),
      ),
    );
    setDirty(true);
    setMsg("Template added to empty sections.");
  }

  async function load(refreshNote = true, valid = () => true) {
    const { data, error } = await supabase
      .from("encounters")
      .select("*,patients(id,first_name,last_name,mrn,date_of_birth)")
      .eq("id", params.id)
      .single();
    if (!valid()) return;
    if (error) setMsg(error.message);
    else {
      setE(data);
      if (refreshNote || data.status !== "draft") {
        setNote(Object.fromEntries(noteFields.map((k) => [k, data[k] || ""])));
        setDirty(false);
      }
    }
    const vv = await supabase
      .from("vitals")
      .select("*")
      .eq("encounter_id", params.id)
      .order("recorded_at", { ascending: false })
      .limit(1);
    if (valid()) {
      setV(vv.data?.[0] || null);
      if (vv.error)
        setMsg(
          "Vitals could not be loaded. Check the chart before continuing.",
        );
    }
  }
  useEffect(() => {
    let valid = true;
    load(true, () => valid).catch(() => {
      if (valid) setMsg("Unable to load encounter data.");
    });
    return () => {
      valid = false;
    };
  }, [params.id]);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (!dirty && !staged) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, staged]);
  async function persistNote() {
    const fields = Object.fromEntries(
      noteFields.map((k) => [k, note[k] || null]),
    );
    const result = await supabase
      .from("encounters")
      .update(fields)
      .eq("id", params.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (result.error || !result.data) {
      setMsg(
        result.error?.message ||
          "This encounter could not be saved. Reload to check its status.",
      );
      return false;
    }
    setDirty(false);
    return true;
  }
  async function save(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (e?.status !== "draft" || busy) return;
    setBusy(true);
    try {
      if (await persistNote()) {
        setRestore(null);
        setMsg("Draft saved.");
      }
    } catch {
      setMsg("Unable to save your note. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function saveVitals(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (e?.status !== "draft" || busy) return;
    const f = new FormData(ev.currentTarget);
    if (!Array.from(f.values()).some((value) => String(value).trim())) {
      setMsg("Enter at least one measurement.");
      return;
    }
    const val = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    const payload = {
      encounter_id: params.id,
      systolic: val("systolic"),
      diastolic: val("diastolic"),
      heart_rate: val("heart_rate"),
      respiratory_rate: val("respiratory_rate"),
      temperature_f: val("temperature_f"),
      oxygen_saturation: val("oxygen_saturation"),
      height_inches: val("height_inches"),
      weight_lbs: val("weight_lbs"),
    };
    setBusy(true);
    try {
      const { error } = await supabase.from("vitals").insert(payload);
      if (error) setMsg(error.message);
      else {
        setVitalChanges(false);
        ev.target instanceof HTMLFormElement && ev.target.reset();
        vitalsDialog.current?.close();
        setMsg("Vitals saved.");
        await load(false).catch(() =>
          setMsg("Vitals saved. Refresh to see the new measurements."),
        );
      }
    } catch {
      setMsg("Unable to save vitals. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function sign() {
    if (!populated.length || staged || e.status !== "draft") return;
    if (e?.status !== "draft" || busy) return;
    if (noteFields.some((k) => note[k]?.includes("[[fill in]]"))) {
      setMsg(
        "Complete or remove all [[fill in]] prompts before signing. You can still save a draft.",
      );
      return;
    }
    if (
      !confirm(
        "Review your note and replace any unused template prompts. Sign this encounter? Your current note will be saved and normal editing will be locked.",
      )
    )
      return;
    setBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setMsg("Sign in again before signing.");
        return;
      }
      const fields = Object.fromEntries(
        noteFields.map((k) => [k, note[k] || null]),
      );
      const result = await supabase
        .from("encounters")
        .update({
          ...fields,
          status: "signed",
          signed_at: new Date().toISOString(),
          signed_by: user?.id || null,
        })
        .eq("id", params.id)
        .eq("status", "draft")
        .select("id")
        .maybeSingle();
      if (result.error || !result.data)
        setMsg(
          result.error?.message ||
            "Unable to sign. Reload to check encounter status.",
        );
      else {
        setDirty(false);
        setE({ ...e, status: "signed" });
        setMsg("Note signed.");
        await load().catch(() =>
          setMsg("Signed. Refresh to see the recorded signature."),
        );
      }
    } catch {
      setMsg("Unable to sign your note. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  if (!e)
    return (
      <ProviderShell active="Encounters">
        <div className="notice">{msg || "Loading encounter…"}</div>
      </ProviderShell>
    );
  const locked = e.status !== "draft";
  const disabled = busy || locked;
  const patient = e.patients;
  const identity = (
    <>
      <strong>
        {patient?.first_name} {patient?.last_name}
      </strong>
      <span>
        DOB {patient?.date_of_birth || "—"} · MRN {patient?.mrn}
      </span>
    </>
  );
  const blanks = noteFields.reduce(
    (n, k) => n + note[k].split("[[fill in]]").length - 1,
    0,
  );
  const vitals = [
    [
      "BP",
      v?.systolic != null || v?.diastolic != null
        ? (v.systolic ?? "—") + "/" + (v.diastolic ?? "—")
        : null,
      "mmHg",
    ],
    ["Pulse", v?.heart_rate, "bpm"],
    ["SpO₂", v?.oxygen_saturation, "%"],
    ["Temp", v?.temperature_f, "°F"],
    ["RR", v?.respiratory_rate, "/min"],
    ["Weight", v?.weight_lbs, "lb"],
    ["Height", v?.height_inches, "in"],
  ] as const;
  const measured = vitals.filter(([, value]) => value != null);
  const vitalsText =
    "Vitals" +
    (v?.recorded_at
      ? " (" + new Date(v.recorded_at).toLocaleString() + ")"
      : "") +
    ": " +
    measured
      .map(([name, value, unit]) => name + " " + value + " " + unit)
      .join(", ");
  function recordSymptom(name: string, status: string, toggle = true) {
    const item = name.trim();
    if (!item || disabled) return;
    const lines = note.ros ? note.ros.split("\n") : [];
    const index = lines.findIndex((line) =>
      ["Present", "Denied"].some(
        (state) => line.toLowerCase() === (item + ": " + state).toLowerCase(),
      ),
    );
    if (index < 0) lines.push(item + ": " + status);
    else if (lines[index].toLowerCase().endsWith(": " + status.toLowerCase())) {
      if (toggle) lines.splice(index, 1);
    } else lines[index] = item + ": " + status;
    edit("ros", lines.join("\n"));
    setActive("ros");
  }
  function editor(k: Field) {
    const shortcut = (Object.keys(phrases) as Phrase[]).find(
      (key) => phrases[key].field === k,
    );
    return (
      <section key={k} className="vn-field" data-active={active === k}>
        <div className="vn-row">
          <label htmlFor={"note-" + k}>{fieldLabels[k]}</label>
          {pending.includes(k) && (
            <button
              className="vn-warning"
              type="button"
              onClick={() => jump(k, 0, true)}
            >
              Finish prompt
            </button>
          )}
          {!locked && (
            <button
              type="button"
              disabled={busy}
              className="vn-link"
              aria-label={"Dictate " + fieldLabels[k]}
              onClick={() => dictate(k)}
            >
              <Mic size={15} />
              Dictate
            </button>
          )}
          {shortcut && !locked && (
            <button
              className="vn-link"
              type="button"
              disabled={busy}
              title="Insert editable prompts"
              onClick={() => insertPhrase(shortcut)}
            >
              + .{shortcut}
            </button>
          )}
        </div>
        {k === "assessment" && !locked && (
          <div className="vn-row vn-problem">
            <input
              aria-label="Problem name"
              placeholder="Problem or diagnosis"
              value={problem}
              disabled={busy}
              onChange={(ev) => setProblem(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" && !ev.nativeEvent.isComposing) {
                  ev.preventDefault();
                  addProblem();
                }
              }}
            />
            <button
              type="button"
              className="vn-dark"
              disabled={busy || !problem.trim()}
              onClick={addProblem}
            >
              <Plus size={15} />
              Add to assessment & plan
            </button>
          </div>
        )}
        {k === "ros" && !locked && (
          <details className="vn-ros">
            <summary>Symptom checklist</summary>
            <small>
              Select only what was reviewed. Select again to remove.
            </small>
            {symptoms.map((name) => (
              <div key={name} className="vn-row">
                <span>{name}</span>
                {["Present", "Denied"].map((state) => (
                  <button
                    type="button"
                    disabled={busy}
                    key={state}
                    aria-label={name + " " + state}
                    aria-pressed={note.ros
                      .split("\n")
                      .some(
                        (line) =>
                          line.toLowerCase() ===
                          (name + ": " + state).toLowerCase(),
                      )}
                    onClick={() => recordSymptom(name, state)}
                  >
                    {state}
                  </button>
                ))}
              </div>
            ))}
            <div className="vn-row">
              <input
                aria-label="Symptom"
                placeholder="Other symptom"
                value={symptom}
                disabled={busy}
                onChange={(ev) => setSymptom(ev.target.value)}
              />
              {["Present", "Denied"].map((state) => (
                <button
                  type="button"
                  key={state}
                  disabled={busy || !symptom.trim()}
                  onClick={() => {
                    recordSymptom(symptom, state, false);
                    setSymptom("");
                  }}
                >
                  {state}
                </button>
              ))}
            </div>
          </details>
        )}
        {!locked && prompts[k] && (
          <div className="vn-chips">
            {prompts[k]?.map((label) => (
              <button
                type="button"
                key={label}
                disabled={busy}
                onClick={() => appendSection(k, label + ": [[fill in]]")}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {locked ? (
          <div id={"note-" + k} tabIndex={-1} className="vn-text">
            {note[k] || "—"}
          </div>
        ) : (
          <textarea
            id={"note-" + k}
            name={k}
            rows={k === "chief_complaint" ? 1 : k === "hpi" ? 4 : 3}
            value={note[k]}
            disabled={busy}
            placeholder={hints[k]}
            onFocus={() => setActive(k)}
            onKeyDown={(ev) => expand(ev, k)}
            onChange={(ev) => edit(k, ev.target.value)}
          />
        )}
      </section>
    );
  }
  function shortcut(ev: KeyboardEvent<HTMLDivElement>) {
    if (
      locked ||
      voice ||
      review.current?.open ||
      builder.current?.open ||
      vitalsDialog.current?.open
    )
      return;
    if (ev.key === "F2" && pending.length) {
      ev.preventDefault();
      if (!busy) nextPrompt();
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
      ev.preventDefault();
      if (!busy) document.getElementById("save-visit")?.click();
    }
  }
  return (
    <ProviderShell active="Encounters">
      <div className="vn" onKeyDown={shortcut}>
        <header className="vn-head">
          <div className="vn-id">{identity}</div>
          {locked ? (
            <span className="signedBanner">
              <Lock size={15} />
              {e.status} {e.signed_at && new Date(e.signed_at).toLocaleString()}
            </span>
          ) : (
            <div className="vn-row">
              <span role="status">
                {busy
                  ? "Saving…"
                  : dirty
                    ? "Unsaved changes"
                    : "Draft up to date"}
              </span>
              <button
                id="save-visit"
                type="submit"
                form="visit-form"
                disabled={busy}
              >
                <Save size={15} />
                Save draft
              </button>
              <button
                className="vn-gold"
                disabled={busy}
                onClick={() => review.current?.showModal()}
              >
                <ClipboardCheck size={16} />
                Review & sign
              </button>
            </div>
          )}
        </header>
        {msg && (
          <div className="vn-notice" role="status">
            {msg}{" "}
            {restore && !disabled && (
              <button
                onClick={() => {
                  setNote(restore);
                  setRestore(null);
                  setDirty(true);
                  setMsg("");
                }}
              >
                Undo insertion
              </button>
            )}
            <button aria-label="Dismiss" onClick={() => setMsg("")}>
              <X size={14} />
            </button>
          </div>
        )}
        <div className="vn-row vn-title">
          <h1>Visit note</h1>
          {!locked && (
            <button
              disabled={busy}
              className="vn-dark"
              title={"Dictate " + fieldLabels[active]}
              onClick={() => dictate(active)}
            >
              <Mic size={16} />
              Dictate
            </button>
          )}
          {voice && !locked && (
            <Dictation
              label={fieldLabels[voice.field]}
              replacePrompt={voice.offset >= 0}
              close={() => setVoice(null)}
              insert={(text) => {
                const { field, offset } = voice;
                const prior = note[field];
                if (busy || locked) return;
                const value =
                  offset >= 0 &&
                  prior.slice(offset, offset + 11) === "[[fill in]]"
                    ? prior.slice(0, offset) + text + prior.slice(offset + 11)
                    : [prior, text].filter(Boolean).join("\n");
                edit(field, value);
                setRestore(note);
                setMsg("Dictation inserted. Review and save your draft.");
                setVoice(null);
                jump(field);
              }}
            />
          )}
          {!locked && (
            <>
              <select
                aria-label="Visit template"
                disabled={busy}
                value={selectedTemplate}
                onChange={(ev) => setSelectedTemplate(ev.target.value)}
              >
                <option value="custom">Choose template…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              {chosenTemplate && (
                <button
                  disabled={busy}
                  title={chosenTemplate.description}
                  onClick={applyTemplate}
                >
                  Fill empty sections
                </button>
              )}
              <button
                disabled={busy}
                onClick={() => builder.current?.showModal()}
              >
                <ListPlus size={16} />
                Quick Picks & templates{responses ? " •" : ""}
              </button>
            </>
          )}
        </div>
        <div className="vn-layout">
          <aside className="vn-rail">
            <div className="vn-box vn-index">
              <div className="vn-row">
                <FileText size={17} />
                <b>Note outline</b>
              </div>
              {noteFields.map((k) => (
                <button
                  key={k}
                  aria-current={active === k ? "location" : undefined}
                  onClick={() => {
                    setActive(k);
                    jump(k, 0, true);
                  }}
                >
                  {pending.includes(k) ? (
                    <CircleAlert size={15} color="#985500" />
                  ) : note[k].trim() ? (
                    <Check size={16} color="#127263" />
                  ) : (
                    <Circle size={13} />
                  )}{" "}
                  {fieldLabels[k]}
                </button>
              ))}
              {!!blanks && !locked && (
                <button className="vn-warning" onClick={nextPrompt}>
                  {blanks} {blanks === 1 ? "blank" : "blanks"} · Next (F2)
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
            <div className="vn-box vn-vitals">
              <div className="vn-row">
                <Activity size={17} />
                <b>Latest vitals</b>
                {!locked && (
                  <button
                    className="vn-link"
                    disabled={busy}
                    onClick={() => vitalsDialog.current?.showModal()}
                  >
                    {vitalChanges ? "Resume" : "+ Add"}
                  </button>
                )}
              </div>
              {v?.recorded_at && (
                <small>{new Date(v.recorded_at).toLocaleString()}</small>
              )}
              {measured.length ? (
                <>
                  <dl>
                    {measured.map(([label, value, unit]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>
                          {value} <small>{unit}</small>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {!locked && (
                    <button
                      disabled={busy || note.physical_exam.includes(vitalsText)}
                      onClick={() => appendSection("physical_exam", vitalsText)}
                    >
                      Insert into exam
                    </button>
                  )}
                </>
              ) : (
                <small>No recorded measurements</small>
              )}
            </div>
            {!locked && (
              <small className="vn-help">
                Ctrl / ⌘ + S to save · F2 for next blank
                <br />
                Type a dot phrase, then press Space.
              </small>
            )}
          </aside>
          <form id="visit-form" onSubmit={save}>
            <div className="vn-box">
              <h2>
                <FileText size={18} />
                History
              </h2>
              {editor("chief_complaint")}
              {editor("hpi")}
              {editor("ros")}
            </div>
            <div className="vn-box">
              <h2>
                <Stethoscope size={18} />
                Examination
              </h2>
              {editor("physical_exam")}
            </div>
            <div className="vn-box">
              <h2>
                <ClipboardCheck size={18} />
                Assessment & plan
              </h2>
              {editor("assessment")}
              {editor("plan")}
              {editor("follow_up")}
            </div>
            {!locked && (
              <div className="vn-row vn-end">
                <small>Save changes before leaving.</small>
                <button type="submit" disabled={busy}>
                  Save draft
                </button>
                <button
                  type="button"
                  className="vn-dark"
                  disabled={busy}
                  onClick={() => review.current?.showModal()}
                >
                  Review & sign
                </button>
              </div>
            )}
          </form>
        </div>
        {!locked && (
          <>
            <dialog ref={builder} aria-label="Quick Picks and templates">
              <div className="vn-row">
                <h2>Quick Picks & templates</h2>
                <button onClick={() => builder.current?.close()}>Close</button>
              </div>
              <NoteBuilder
                disabled={busy}
                onPending={setResponses}
                append={(fields) => {
                  setRestore(note);
                  setNote((current) => {
                    const next = { ...current };
                    for (const [field, text] of Object.entries(fields))
                      next[field] = [current[field], text]
                        .filter(Boolean)
                        .join("\n\n");
                    return next;
                  });
                  setDirty(true);
                  setMsg("Responses added.");
                  builder.current?.close();
                  jump(Object.keys(fields)[0]);
                }}
              />
            </dialog>
            <dialog ref={vitalsDialog} aria-label="Record vitals">
              <button
                disabled={busy}
                onClick={() => vitalsDialog.current?.close()}
              >
                Close
              </button>{" "}
              <section className="card vitals">
                <h2>Vitals</h2>
                {v && (
                  <p className="muted">
                    Latest: BP {v.systolic || "—"}/{v.diastolic || "—"} · HR{" "}
                    {v.heart_rate || "—"} · SpO₂ {v.oxygen_saturation || "—"}% ·
                    Temp {v.temperature_f || "—"}°F
                  </p>
                )}
                {!locked && (
                  <form
                    className="vitalsGrid"
                    onChange={() => setVitalChanges(true)}
                    onSubmit={saveVitals}
                  >
                    <label>
                      SBP
                      <input name="systolic" type="number" />
                    </label>
                    <label>
                      DBP
                      <input name="diastolic" type="number" />
                    </label>
                    <label>
                      HR
                      <input name="heart_rate" type="number" />
                    </label>
                    <label>
                      RR
                      <input name="respiratory_rate" type="number" />
                    </label>
                    <label>
                      Temp °F
                      <input name="temperature_f" type="number" step=".1" />
                    </label>
                    <label>
                      SpO₂ %
                      <input name="oxygen_saturation" type="number" step=".1" />
                    </label>
                    <label>
                      Height in
                      <input name="height_inches" type="number" step=".1" />
                    </label>
                    <label>
                      Weight lb
                      <input name="weight_lbs" type="number" step=".1" />
                    </label>
                    <button
                      className="btn formBtn"
                      disabled={busy || !vitalChanges}
                    >
                      Save vitals
                    </button>
                  </form>
                )}
              </section>
              {vitalChanges && (
                <button
                  disabled={busy}
                  onClick={() => {
                    vitalsDialog.current?.querySelector("form")?.reset();
                    setVitalChanges(false);
                  }}
                >
                  Clear entries
                </button>
              )}
              {msg && <p role="status">{msg}</p>}
            </dialog>
            <dialog ref={review} aria-label="Review visit note">
              <div className="vn-row">
                <h2>Review visit note</h2>
                <button onClick={() => review.current?.close()}>
                  Back to edit
                </button>
              </div>
              <div className="vn-id">{identity}</div>
              {staged && (
                <p role="alert">
                  Finish or clear pending entries in{" "}
                  {[
                    problem.trim() && "problem",
                    symptom.trim() && "symptom checklist",
                    responses && "Quick Picks",
                    vitalChanges && "vitals",
                  ]
                    .filter(Boolean)
                    .join(", ")}{" "}
                  before signing.
                </p>
              )}
              {pending.length > 0 && (
                <p role="alert">
                  Complete or remove {blanks} unfinished prompts.
                </p>
              )}
              {noteFields.map((k) => (
                <section key={k}>
                  <button
                    className="vn-link"
                    onClick={() => {
                      review.current?.close();
                      jump(k, 0, true);
                    }}
                  >
                    {fieldLabels[k]} ↗
                  </button>
                  <div className="vn-text">{note[k]?.trim() || "No entry"}</div>
                </section>
              ))}
              <div className="vn-row">
                <small>
                  Signing locks this note. Orders are managed separately.
                </small>
                <button
                  className="vn-dark"
                  disabled={
                    disabled || staged || !!pending.length || !populated.length
                  }
                  onClick={() => {
                    review.current?.close();
                    void sign();
                  }}
                >
                  Save & sign note
                </button>
              </div>
            </dialog>
          </>
        )}
      </div>
    </ProviderShell>
  );
}
