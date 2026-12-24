"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../../../lib/supabase";
import builtins from "../noteTemplates.json";

const kinds = [
  "Read-only text",
  "Short response",
  "Long response",
  "Choice",
  "Diagnosis",
  "Mental status",
  "Risk assessment",
  "Medications",
] as const;
const sections = [
  "hpi",
  "ros",
  "physical_exam",
  "assessment",
  "plan",
  "follow_up",
] as const;
const labels = [
  "History",
  "Review of systems",
  "Exam",
  "Assessment",
  "Plan",
  "Follow-up",
];
type Block = {
  kind: (typeof kinds)[number];
  section: (typeof sections)[number];
  label: string;
  options: string;
};
type Template = { name: string; blocks: Block[] };
const starter: Template = {
  name: "General visit",
  blocks: [
    {
      kind: "Long response",
      section: "hpi",
      label: "Concerns and interval history",
      options: "",
    },
    {
      kind: "Diagnosis",
      section: "assessment",
      label: "Working diagnosis and rationale",
      options: "",
    },
    {
      kind: "Long response",
      section: "plan",
      label: "Plan by problem",
      options: "",
    },
    {
      kind: "Short response",
      section: "follow_up",
      label: "Follow-up timing",
      options: "",
    },
  ],
};
const common: Block[] = [
  ...starter.blocks,
  {
    kind: "Choice",
    section: "hpi",
    label: "Visit type",
    options: "Office\nVideo\nPhone",
  },
  {
    kind: "Long response",
    section: "ros",
    label: "Pertinent symptoms and negatives",
    options: "",
  },
  {
    kind: "Long response",
    section: "physical_exam",
    label: "Exam findings and limitations",
    options: "",
  },
  {
    kind: "Mental status",
    section: "physical_exam",
    label: "Mental status observations",
    options: "",
  },
  {
    kind: "Risk assessment",
    section: "assessment",
    label: "Risk factors, protective factors, and clinical assessment",
    options: "",
  },
  {
    kind: "Medications",
    section: "plan",
    label: "Medication review and changes",
    options: "",
  },
  {
    kind: "Short response",
    section: "plan",
    label: "Tests and referrals",
    options: "",
  },
  {
    kind: "Long response",
    section: "follow_up",
    label: "Return precautions discussed",
    options: "",
  },
];
const presets = [
  starter,
  ...builtins
    .map((t) => ({
      name: t.name,
      blocks: sections.flatMap((section) => {
        const prompt = (t.fields as Record<string, string>)[section];
        return prompt
          ? [
              {
                kind: "Long response" as const,
                section,
                label: prompt.replaceAll("[[fill in]]", "").trim(),
                options: "",
              },
            ]
          : [];
      }),
    }))
    .filter((t) => t.blocks.length),
];
export default function NoteBuilder({
  append,
  disabled,
  onPending,
}: {
  onPending: (value: boolean) => void;
  append: (fields: Record<string, string>) => void;
  disabled: boolean;
}) {
  const [templates, setTemplates] = useState<Template[]>([]),
    [key, setKey] = useState(""),
    [draft, setDraft] = useState<Template>(starter),
    [editing, setEditing] = useState<number | null>(null),
    [active, setActive] = useState<Template | null>(null),
    [answers, setAnswers] = useState<Record<number, string>>({}),
    [message, setMessage] = useState("");
  const [savedFields, setSavedFields] = useState<Block[]>([]),
    [picks, setPicks] = useState<number[]>([]);
  const pending = Object.values(answers).some((value) => value.trim());
  useEffect(() => onPending(pending), [pending, onPending]);
  useEffect(() => {
    if (active)
      document
        .getElementById("fill-template")
        ?.scrollIntoView({ block: "start" });
  }, [active]);
  function begin(t: Template | null) {
    if (pending && !confirm("Discard the responses you haven't inserted?"))
      return;
    setAnswers({});
    setActive(t);
    setMessage("");
  }
  const available = [...common, ...savedFields];
  const chosen = picks.map((i) => available[i]).filter(Boolean);
  function saveField(block: Block) {
    if (
      !key ||
      disabled ||
      !block.label.trim() ||
      (block.kind === "Choice" && !block.options.trim())
    ) {
      setMessage("Enter a label and any choice options first.");
      return;
    }
    const field = { ...block, label: block.label.trim() };
    if (available.some((b) => JSON.stringify(b) === JSON.stringify(field))) {
      setMessage("This field is already in Quick Picks.");
      return;
    }
    try {
      const next = [...savedFields, field];
      localStorage.setItem(key + ":fields", JSON.stringify(next));
      setSavedFields(next);
      setMessage("Field saved to Quick Picks.");
    } catch {
      setMessage("Unable to save this field in your browser.");
    }
  }
  useEffect(() => {
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!alive || !data.user) return;
      const storageKey = "onyx-note-templates-v1:" + data.user.id;
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
        if (Array.isArray(saved)) setTemplates(saved);
        const fields = JSON.parse(
          localStorage.getItem(storageKey + ":fields") || "[]",
        );
        if (Array.isArray(fields)) setSavedFields(fields);
      } catch {
        setMessage("Saved templates could not be loaded.");
      }
      setKey(storageKey);
    });
    return () => {
      alive = false;
    };
  }, []);
  function change(i: number, patch: Partial<Block>) {
    setDraft((t) => ({
      ...t,
      blocks: t.blocks.map((b, j) => (i === j ? { ...b, ...patch } : b)),
    }));
  }
  function save() {
    if (!key || disabled) return;
    if (
      !draft.name.trim() ||
      !draft.blocks.length ||
      draft.blocks.some(
        (b) =>
          !b.label.trim() ||
          (b.kind === "Choice" && !b.options.split("\n").some((s) => s.trim())),
      )
    ) {
      setMessage(
        "Add a name, fill in each field label, and list options for every choice.",
      );
      return;
    }
    const t = {
      name: draft.name.trim(),
      blocks: draft.blocks.map((b) => ({ ...b, label: b.label.trim() })),
    };
    const next =
      editing === null
        ? [...templates, t]
        : templates.map((v, i) => (i === editing ? t : v));
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setTemplates(next);
      setEditing(editing ?? next.length - 1);
      setMessage("Template saved on this browser.");
    } catch {
      setMessage("The browser could not save the template.");
    }
  }
  function insert() {
    if (!active || disabled) return;
    const fields: Record<string, string> = {};
    active.blocks.forEach((b, i) => {
      const answer = answers[i]?.trim();
      if (b.kind === "Read-only text" || !answer) return;
      fields[b.section] = [fields[b.section], b.label + ": " + answer]
        .filter(Boolean)
        .join("\n");
    });
    if (!Object.keys(fields).length) {
      setMessage("Fill in at least one response to insert.");
      return;
    }
    append(fields);
    setActive(null);
    setAnswers({});
    setMessage("Responses added to the note. Review and save the draft.");
  }
  return (
    <div className="custom-builder">
      <p>
        Build reusable prompts, then fill them in for this encounter. Templates
        are saved on this browser. Keep patient details in the responses, not
        the template.
      </p>
      <div className="miniActions">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setDraft({ name: "", blocks: [] });
            setEditing(null);
            setMessage("");
          }}
        >
          New blank template
        </button>
      </div>
      <section className="card">
        <h3>Quick Picks</h3>
        <p>
          Select the fields you want for this visit, or add them to a reusable
          template.
        </p>
        <div className="formGrid">
          {available.map((b, i) => (
            <label key={i}>
              <span>
                <input
                  type="checkbox"
                  checked={picks.includes(i)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPicks((a) =>
                      checked ? [...a, i] : a.filter((v) => v !== i),
                    );
                  }}
                />{" "}
                {b.label}
              </span>
              <small>
                {labels[sections.indexOf(b.section)]}
                {i >= common.length ? " · Saved field" : ""}
              </small>
            </label>
          ))}
        </div>
        <div className="miniActions">
          <button
            type="button"
            disabled={disabled || !chosen.length}
            onClick={() => {
              begin({ name: "Quick Picks", blocks: chosen });
            }}
          >
            Use selected fields
          </button>
          <button
            type="button"
            disabled={disabled || !chosen.length}
            onClick={() => {
              setDraft((t) => ({
                ...t,
                blocks: [
                  ...t.blocks,
                  ...chosen.filter(
                    (b) =>
                      !t.blocks.some(
                        (v) => JSON.stringify(v) === JSON.stringify(b),
                      ),
                  ),
                ],
              }));
              setMessage(
                "Selected fields are in the builder. Save the template to reuse them together.",
              );
            }}
          >
            Add to template
          </button>
        </div>
      </section>
      <h3>Template library</h3>
      {[...presets, ...templates].map((t, i) => (
        <div className="listItem" key={i}>
          <strong>{t.name}</strong>
          <div className="miniActions">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                begin(t);
              }}
            >
              Use
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setDraft({ ...t, name: t.name + " copy" });
                setEditing(null);
                setMessage("");
              }}
            >
              Copy &amp; customize
            </button>
            {i >= presets.length && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setDraft(t);
                  setEditing(i - presets.length);
                  setMessage("");
                }}
              >
                Edit
              </button>
            )}
          </div>
        </div>
      ))}
      {active && (
        <section id="fill-template" className="card">
          <h3>Fill in: {active.name}</h3>
          <div className="formGrid">
            {active.blocks.map((b, i) =>
              b.kind === "Read-only text" ? (
                <p key={i}>{b.label}</p>
              ) : (
                <label key={i}>
                  {b.label}
                  {b.kind === "Choice" ? (
                    <select
                      value={answers[i] || ""}
                      onChange={(e) =>
                        setAnswers((a) => ({ ...a, [i]: e.target.value }))
                      }
                    >
                      <option value="">Select…</option>
                      {b.options
                        .split("\n")
                        .map((o) => o.trim())
                        .filter(Boolean)
                        .map((o, j) => (
                          <option key={j}>{o}</option>
                        ))}
                    </select>
                  ) : b.kind === "Short response" ? (
                    <input
                      value={answers[i] || ""}
                      onChange={(e) =>
                        setAnswers((a) => ({ ...a, [i]: e.target.value }))
                      }
                    />
                  ) : (
                    <textarea
                      value={answers[i] || ""}
                      onChange={(e) =>
                        setAnswers((a) => ({ ...a, [i]: e.target.value }))
                      }
                    />
                  )}
                </label>
              ),
            )}
          </div>
          <button
            type="button"
            className="btn"
            disabled={disabled}
            onClick={insert}
          >
            Insert responses into note
          </button>{" "}
          <button type="button" onClick={() => begin(null)}>
            Discard responses
          </button>
        </section>
      )}
      <section className="card">
        <h3>Template builder</h3>
        <label>
          Template name{" "}
          <input
            value={draft.name}
            onChange={(e) => setDraft((t) => ({ ...t, name: e.target.value }))}
          />
        </label>
        <h4>Add element</h4>
        <div className="miniActions">
          {kinds.map((kind) => (
            <button
              type="button"
              key={kind}
              disabled={disabled}
              onClick={() =>
                setDraft((t) => ({
                  ...t,
                  blocks: [
                    ...t.blocks,
                    {
                      kind,
                      label: [
                        "Diagnosis",
                        "Mental status",
                        "Risk assessment",
                        "Medications",
                      ].includes(kind)
                        ? kind
                        : "",
                      options: "",
                      section:
                        kind === "Medications"
                          ? "plan"
                          : kind === "Mental status"
                            ? "physical_exam"
                            : kind === "Diagnosis" || kind === "Risk assessment"
                              ? "assessment"
                              : "hpi",
                    },
                  ],
                }))
              }
            >
              {kind}
            </button>
          ))}
        </div>
        {draft.blocks.map((b, i) => (
          <div className="formGrid card" key={i}>
            <strong>
              {i + 1}. {b.kind}
            </strong>
            <label>
              {b.kind === "Read-only text" ? "Instruction text" : "Field label"}
              <input
                value={b.label}
                onChange={(e) => change(i, { label: e.target.value })}
              />
            </label>
            {b.kind !== "Read-only text" && (
              <label>
                Note section
                <select
                  value={b.section}
                  onChange={(e) =>
                    change(i, { section: e.target.value as Block["section"] })
                  }
                >
                  {sections.map((s, j) => (
                    <option key={s} value={s}>
                      {labels[j]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {b.kind === "Choice" && (
              <label>
                Options (one per line)
                <textarea
                  value={b.options}
                  onChange={(e) => change(i, { options: e.target.value })}
                />
              </label>
            )}
            <button
              type="button"
              className="btn secondary"
              onClick={() =>
                setDraft((t) => ({
                  ...t,
                  blocks: t.blocks.filter((_, j) => i !== j),
                }))
              }
            >
              Remove element
            </button>
            <button
              type="button"
              className="btn secondary"
              disabled={!key || disabled}
              onClick={() => saveField(b)}
            >
              Save to Quick Picks
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn"
          disabled={!key || disabled}
          onClick={save}
        >
          Save template
        </button>
      </section>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
