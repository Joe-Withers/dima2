import { useEffect, useRef } from "react";
import { useDictation } from "./useDictation";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function DictationPanel({ d }: { d: ReturnType<typeof useDictation> }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const { phase } = d;
  useEffect(() => {
    if (phase === "paused") area.current!.scrollTop = area.current!.scrollHeight; // the newest words
  }, [phase, d.text]);

  const note = {
    off: "",
    starting: "Waiting for the microphone…",
    recording: "Recording. Pause to read it back.",
    transcribing: d.downloading ? "Transcribing… The first time, this downloads the speech model (about 670 MB)." : "Transcribing…",
    paused: "Paused. You can edit the text before you go on.",
    cleaning: "Cleaning up…",
    inserting: d.waiting ? "Waiting: Claude is asking you something in that session." : "",
    held: "",
    original: "What you said, before it was cleaned up.",
  }[phase];

  return (
    <section className="dictation" aria-label="Dictation">
      <div className="dictation-head">
        <span className={`rec${phase === "recording" ? " on" : ""}`} />
        <span className="small strong">{phase === "original" ? "Original transcript" : d.destination ? `Dictating to: ${d.destination.name}` : "Dictation"}</span>
        {phase !== "original" && phase !== "held" && <span className="mono muted small">{clock(d.seconds)}</span>}
        <span className="muted small" role="status">{note}</span>
        {d.problem && <span className="problem small" role="alert">{d.problem}</span>}
      </div>
      <textarea
        ref={area}
        className="ta"
        rows={5}
        aria-label="Dictated text"
        placeholder={phase === "recording" ? "Your words appear here when you pause." : ""}
        value={d.text}
        readOnly={phase !== "paused" && phase !== "held"}
        onChange={(e) => d.setText(e.target.value)}
      />
      <div className="actions">
        <button className="btn small" onClick={d.close}>{phase === "original" ? "Close" : "Cancel"}</button>
        <span className="grow" />
        {(phase === "original" || phase === "held" || d.waiting) && d.text && (
          <button className="btn small" onClick={() => navigator.clipboard.writeText(d.text)}>Copy</button>
        )}
        {d.waiting && <button className="btn small" onClick={d.insertAnyway}>Insert anyway</button>}
        {phase === "held" && d.text && (
          <button className="btn primary small" disabled={!d.destination} onClick={() => d.insert()}>
            {d.destination ? `Insert into ${d.destination.name}` : "Start a session to insert"}
          </button>
        )}
        {(phase === "recording" || phase === "paused" || phase === "transcribing") && (
          <>
            <button className="btn small" disabled={phase === "transcribing"} title="Ctrl+Shift+Space" onClick={d.toggle}>
              {phase === "recording" ? "Pause" : "Resume"}
            </button>
            <button
              className="btn primary small"
              disabled={phase === "transcribing" || (phase === "paused" && !d.text.trim())}
              title="Ctrl+Enter"
              onClick={d.finish}
            >
              Finish
            </button>
          </>
        )}
      </div>
    </section>
  );
}
