"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

type Options = { langs: string[]; processLocally: true };
type Engine = {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: {
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  onstart: () => void;
};
type SpeechAPI = {
  new (): Engine;
  available?: (options: Options) => Promise<string>;
  install?: (options: Options) => Promise<boolean>;
};
const options: Options = { langs: ["en-US"], processLocally: true };
const fallback =
  "On-device speech recognition is unavailable here. Type below or use a clinic-approved keyboard dictation tool.";
function api() {
  const w = window as Window & {
    SpeechRecognition?: SpeechAPI;
    webkitSpeechRecognition?: SpeechAPI;
  };
  return [w.SpeechRecognition, w.webkitSpeechRecognition].find(
    (c) => c && "processLocally" in c.prototype,
  );
}
export default function Dictation({
  label,
  replacePrompt,
  insert,
  close,
}: {
  label: string;
  replacePrompt: boolean;
  insert: (text: string) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<Engine | null>(null);
  const [phase, setPhase] = useState<
    | "checking"
    | "ready"
    | "install"
    | "listening"
    | "starting"
    | "stopping"
    | "unsupported"
  >("checking");
  const [text, setText] = useState("");
  const [partial, setPartial] = useState("");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const recording = ["starting", "listening", "stopping"].includes(phase);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    function cancel() {
      const rec = current.current;
      current.current = null;
      try {
        rec?.abort();
      } catch {}
    }
    function hide() {
      if (document.hidden && current.current) {
        cancel();
        setPhase("ready");
        setPartial("");
        setMessage(
          "Microphone stopped when you left the tab. Check the last sentence.",
        );
      }
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", cancel);
      cancel();
      el.close();
    };
  }, []);
  useEffect(() => {
    let live = true;
    const C = api();
    if (!C || !window.isSecureContext) {
      setPhase("unsupported");
      return;
    }
    if (!C.available) {
      setPhase("ready");
      return;
    }
    C.available(options)
      .then((status) => {
        if (!live) return;
        if (status === "downloading") {
          setMessage("Language pack downloading. Check again shortly.");
          setPhase("install");
        } else
          setPhase(
            status === "available"
              ? "ready"
              : status === "downloadable" && C.install
                ? "install"
                : "unsupported",
          );
      })
      .catch(() => {
        if (live) setPhase("unsupported");
      });
    return () => {
      live = false;
    };
  }, [attempt]);
  async function install() {
    setPhase("checking");
    setMessage("Checking English (US) language pack…");
    try {
      if (!(await api()?.install?.(options))) throw Error();
      setMessage("");
      setAttempt((a) => a + 1);
    } catch {
      setPhase("install");
      setMessage(
        "Could not install the language pack. Check browser settings and retry.",
      );
    }
  }
  function start() {
    const C = api();
    if (!C || current.current) return;
    setMessage("");
    setPartial("");
    try {
      const rec = new C();
      rec.lang = "en-US";
      rec.continuous = true;
      rec.interimResults = true;
      rec.processLocally = true;
      if (rec.processLocally !== true) {
        setPhase("unsupported");
        return;
      }
      const prefix = text.trim();
      current.current = rec;
      rec.onstart = () => {
        if (current.current === rec) setPhase("listening");
      };
      rec.onresult = (e) => {
        if (current.current !== rec) return;
        const results = Array.from(e.results);
        setText(
          [
            prefix,
            ...results
              .filter((r) => r.isFinal)
              .map((r) => r[0].transcript.trim()),
          ]
            .filter(Boolean)
            .join(" "),
        );
        setPartial(
          results
            .filter((r) => !r.isFinal)
            .map((r) => r[0].transcript)
            .join(" "),
        );
      };
      rec.onerror = (e) => {
        if (current.current !== rec) return;
        current.current = null;
        setPartial("");
        setPhase("ready");
        setMessage(
          e.error === "not-allowed"
            ? "Microphone permission denied. Allow access in browser settings."
            : e.error === "no-speech"
              ? "No speech detected. Try again."
              : "Dictation stopped. Check the microphone and English (US) language pack. Review any captured text.",
        );
      };
      rec.onend = () => {
        if (current.current === rec) {
          current.current = null;
          setPhase("ready");
          setPartial("");
        }
      };
      setPhase("starting");
      rec.start();
    } catch {
      current.current = null;
      setPhase("ready");
      setMessage(
        "Could not start on-device dictation. Check microphone access.",
      );
    }
  }
  function stop() {
    setPhase("stopping");
    try {
      current.current?.stop();
    } catch {
      current.current?.abort();
      current.current = null;
      setPhase("ready");
      setPartial("");
    }
  }
  function discard() {
    if (
      (recording || text.trim()) &&
      !confirm("Discard this dictation without inserting it?")
    )
      return;
    close();
  }
  return (
    <dialog
      ref={dialog}
      className="vn-voice"
      aria-labelledby="voice-label"
      onCancel={(e) => {
        e.preventDefault();
        discard();
      }}
    >
      <div className="vn-row">
        <h2 id="voice-label">
          <Mic size={19} />
          Dictate · {label}
        </h2>
        <button onClick={discard}>Cancel</button>
      </div>
      <p>English (US) · On-device recognition only</p>
      <div className="vn-row">
        {phase === "install" ? (
          <button onClick={install}>Install or check English (US) pack</button>
        ) : recording ? (
          <button
            className="vn-dark"
            disabled={phase === "stopping"}
            onClick={stop}
          >
            <Square size={15} />
            Stop
          </button>
        ) : (
          phase !== "unsupported" && (
            <button
              className="vn-dark"
              disabled={phase === "checking"}
              onClick={start}
            >
              <Mic size={16} />
              {text.trim() ? "Continue dictating" : "Start microphone"}
            </button>
          )
        )}
        <span role="status">
          {phase === "unsupported"
            ? fallback
            : message ||
              (recording
                ? phase === "listening"
                  ? "Listening…"
                  : phase === "starting"
                    ? "Starting…"
                    : "Finishing…"
                : phase === "checking"
                  ? "Checking availability…"
                  : "Microphone off")}
        </span>
      </div>
      <textarea
        aria-label="Dictation draft"
        placeholder="Review and edit the transcript here before inserting it."
        rows={7}
        readOnly={recording}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {partial && (
        <p>
          <i>{partial}</i>
        </p>
      )}
      <p>
        Verify names, numbers and negations before inserting.{" "}
        {replacePrompt
          ? "This replaces the selected blank."
          : "This appends to the section."}
      </p>
      <button
        className="vn-dark"
        disabled={recording || !text.trim()}
        onClick={() => insert(text.trim())}
      >
        Insert into {label}
      </button>
    </dialog>
  );
}
