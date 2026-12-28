import { Session } from "../api";
import { ArrowDown, ArrowUp, Mic, Plus } from "./icons";

type Props = {
  sessions: Session[];
  active: number | null;
  onSelect: (id: number) => void;
  onAdd: () => void;
  onClose: (id: number) => void;
  onStep: (direction: -1 | 1) => void;
  dictating: boolean;
  onDictate: () => void;
  /** Set while the last dictation's raw transcript can be looked up. */
  onShowOriginal?: () => void;
};

const dot = (s: Session) =>
  !s.alive ? "var(--danger)" : s.agent_state === "needs_input" ? "var(--accent-hover)" : s.running ? "#8dbbee" : "#5a5f66";

export default function SessionTabs({ sessions, active, onSelect, onAdd, onClose, onStep, dictating, onDictate, onShowOriginal }: Props) {
  return (
    <div className="tabbar">
      <div role="tablist" aria-label="Sessions" className="tabs">
        {sessions.map((s, i) => (
          <button key={s.id} role="tab" aria-selected={s.id === active} className={`tab${s.id === active ? " on" : ""}`} onClick={() => onSelect(s.id)}>
            <span className="dot" style={{ background: dot(s) }} />
            {i + 1} · {s.command || "bash"}
            <span className="tab-close" role="button" aria-label={`Close session ${i + 1}`} onClick={(e) => (e.stopPropagation(), onClose(s.id))}>×</span>
          </button>
        ))}
      </div>
      <button className="iconbtn" aria-label="New session" onClick={onAdd}><Plus /></button>
      <span className="grow" />
      <div className="layout-controls">
        {onShowOriginal && <button className="linkbtn small" title="What you said, before it was cleaned up" onClick={onShowOriginal}>Show original</button>}
        {/* Keeps the focus where it is on press: a focused comment box is where the text will go. */}
        <button
          className={`iconbtn${dictating ? " dictating" : ""}`}
          aria-label="Dictate (Ctrl+Shift+Space)"
          title="Dictate into the comment box you're in, or else the open session (Ctrl+Shift+Space)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => (e.stopPropagation(), onDictate())}
        >
          <Mic />
        </button>
        <button className="iconbtn" aria-label="Give more room to terminal (Ctrl+Up)" onClick={() => onStep(1)}><ArrowUp /></button>
        <span className="kbd">Ctrl ↑</span>
        <button className="iconbtn" aria-label="Give more room to files (Ctrl+Down)" onClick={() => onStep(-1)}><ArrowDown /></button>
        <span className="kbd">Ctrl ↓</span>
      </div>
    </div>
  );
}
