import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { canPreview, Mode, ModeToggle } from "../preview";
import { projectColor } from "../projectColor";
import { useArchive } from "../useArchive";
import DictationPanel from "./DictationPanel";
import DiffView from "./DiffView";
import FileTree from "./FileTree";
import { Back, Eye, Sync } from "./icons";
import ReviewPane from "./ReviewPane";
import SessionTabs from "./SessionTabs";
import Terminal from "./Terminal";
import { useDictation } from "./useDictation";
import { useLayout } from "./useLayout";

export default function Workspace() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const selected = params.get("file");
  const showAll = params.get("tree") === "all";
  // These live in the URL, so a reload keeps the open file, how it is shown and the tree mode.
  const setView = (next: { file?: string | null; all?: boolean; mode?: Mode }) =>
    setParams((p) => {
      const file = next.file === undefined ? p.get("file") : next.file;
      const all = next.all ?? p.get("tree") === "all";
      const mode = next.mode ?? (next.file === undefined ? p.get("mode") : null); // another file opens in its default mode
      return { ...(file ? { file } : {}), ...(mode ? { mode } : {}), ...(all ? { tree: "all" } : {}) };
    });
  const openFile = (path: string) => setView({ file: path });
  const layout = useLayout();
  const region = useRef<HTMLDivElement>(null);
  const [chosenSession, setChosenSession] = useState<number | null>(null);

  const worktree = useQuery({ queryKey: ["worktree", id], queryFn: () => api.worktree(id), refetchInterval: 3000 });
  const allFiles = useQuery({ queryKey: ["files", id], queryFn: () => api.files(id), enabled: showAll, refetchInterval: 10000 });
  const sessions = useQuery({ queryKey: ["sessions", id], queryFn: () => api.sessions(id), refetchInterval: 3000 });
  const refreshSessions = () => qc.invalidateQueries({ queryKey: ["sessions", id] });

  const addSession = useMutation({
    mutationFn: () => api.addSession(id),
    onSuccess: (s) => (setChosenSession(s.id), refreshSessions()),
  });
  const closeSession = useMutation({ mutationFn: api.closeSession, onSuccess: refreshSessions });
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const sync = useMutation({
    mutationFn: () => api.syncWorktree(id),
    onSuccess: ({ notes }) => {
      setSyncNote(notes.join(" · "));
      window.setTimeout(() => setSyncNote(null), 6000);
      qc.invalidateQueries({ queryKey: ["worktree", id] });
      qc.invalidateQueries({ queryKey: ["files", id] });
      qc.invalidateQueries({ queryKey: ["worktrees"] });
    },
    onError: (e) => alert(`Sync failed: ${e.message}`),
  });
  const refs = useQuery({
    queryKey: ["refs", worktree.data?.project_id],
    queryFn: () => api.refs(worktree.data!.project_id),
    enabled: worktree.data !== undefined && !worktree.data.main,
  });
  const setBase = useMutation({
    mutationFn: (base: string) => api.setBase(id, base),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["worktree", id] });
      qc.invalidateQueries({ queryKey: ["diff", id] });
      qc.invalidateQueries({ queryKey: ["worktrees"] });
    },
    onError: (e) => alert(`Couldn't change base: ${e.message}`),
  });
  const archive = useArchive(() => navigate("/worktrees"));

  // Looking at a worktree acknowledges "done" for its sessions.
  const hasDone = sessions.data?.some((s) => s.agent_state === "done");
  useEffect(() => {
    if (hasDone) api.markSeen(id).then(() => qc.invalidateQueries({ queryKey: ["worktrees"] }));
  }, [hasDone, id]);

  const list = sessions.data ?? [];
  const active = list.find((s) => s.id === chosenSession) ?? list[list.length - 1] ?? null;
  const target = active && { id: active.id, name: `session ${list.indexOf(active) + 1}` };
  const dictation = useDictation(target, (sessionId) => {
    // Show the session the text went into; a terminal that's already open needs focusing by hand.
    setChosenSession(sessionId);
    if (layout.mode === "top") layout.restore();
    document.querySelector<HTMLElement>(".xterm-helper-textarea")?.focus();
  });

  const w = worktree.data;
  if (!w) return <p className="empty">{worktree.error ? worktree.error.message : "Loading…"}</p>;

  // Any file can be open, changed or not; an unchanged one has no status.
  const file = selected ? { path: selected, status: w.files.find((f) => f.path === selected)?.status } : null;
  // Files that can be rendered open that way; the rest show their changes, or their text when there are none.
  const modes: Mode[] = !file || !canPreview(file.path) || file.status === "D" ? [] : file.status === "M" ? ["preview", "raw", "diff"] : ["preview", "raw"];
  const mode = modes.find((m) => m === params.get("mode")) ?? modes[0] ?? (file?.status ? "diff" : "raw");
  const toggle = modes.length > 0 && <ModeToggle modes={modes} mode={mode} onMode={(m) => setView({ mode: m })} />;
  const mdCount = w.files.filter((f) => f.path.endsWith(".md")).length;

  function startDrag(e: React.PointerEvent) {
    const box = region.current!.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => layout.setRatio((ev.clientY - box.top) / box.height);
    const stop = () => (window.removeEventListener("pointermove", move), window.removeEventListener("pointerup", stop));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  }

  const flex = {
    balanced: [`${layout.ratio} 1 0`, `${1 - layout.ratio} 1 0`],
    top: ["1 1 0", "0 0 40px"],
    bottom: ["0 0 40px", "1 1 0"],
  }[layout.mode];

  return (
    <div className="workspace">
      <div className="ws-head">
        <Link to="/worktrees" className="back"><Back />Worktrees</Link>
        <span className="vr" />
        <span className="crumb">
          <span className="swatch" style={{ background: projectColor(w.project) }} />
          <span className="muted">{w.project}</span>
          <span className="faint">/</span>
          {w.review && <span className="main-mark review-mark" title="Review: someone else's branch"><Eye /></span>}
          <span className="mono strong">{w.branch}</span>
        </span>
        {w.main ? <span className="muted small">main checkout · uncommitted changes</span> : (
          <span className="mono muted small base-pick">
            ↑{w.ahead} ↓{w.behind} vs
            <select
              className="mono"
              value={w.base_ref}
              disabled={setBase.isPending}
              title="Branch that changes and ↑↓ counts are shown against"
              onChange={(e) => setBase.mutate(e.target.value)}
            >
              {(refs.data?.refs.includes(w.base_ref) ? refs.data.refs : [w.base_ref, ...(refs.data?.refs ?? [])]).map((r) => <option key={r}>{r}</option>)}
            </select>
          </span>
        )}
        <span className="mono muted small">{w.files.length} files{mdCount > 0 && <span className="accent"> · {mdCount} md</span>}</span>
        <span className="grow" />
        {syncNote && <span className="muted small sync-note" title={syncNote}>{syncNote}</span>}
        <button
          className="btn sync-btn"
          disabled={sync.isPending}
          title={w.main ? "Fetch and fast-forward the checked-out branch" : `Fetch, fast-forward ${w.branch}, and update ${w.base_ref}`}
          onClick={() => sync.mutate()}
        >
          <Sync />{sync.isPending ? "Syncing…" : "Sync"}
        </button>
        {!w.main && <button className="btn" onClick={() => archive(id, w.branch)}>Archive</button>}
      </div>

      <div className="regions" ref={region}>
        <section aria-label="Files" className="region top" style={{ flex: flex[0] }} onClick={layout.mode === "bottom" ? layout.restore : undefined}>
          <div className="phead tree-head">
            <div className="seg grow" role="group" aria-label="Files to show">
              <button className={showAll ? "" : "on"} aria-pressed={!showAll} onClick={() => setView({ all: false })}>
                Changes <span className="mono faint">{w.files.length}</span>
              </button>
              <button className={showAll ? "on" : ""} aria-pressed={showAll} onClick={() => setView({ all: true })}>All</button>
            </div>
          </div>
          <FileTree files={w.files} all={showAll ? allFiles.data ?? [] : undefined} selected={selected} onSelect={openFile} />
          {file ? (
            mode === "preview" ? (
              <ReviewPane key={file.path} worktreeId={id} path={file.path} status={file.status} target={target} onOpenFile={openFile} toggle={toggle} />
            ) : (
              <DiffView key={`${file.path} ${mode}`} worktreeId={id} path={file.path} status={file.status} whole={mode === "raw"} toggle={toggle} target={target} onOpenFile={openFile} />
            )
          ) : (
            <div className="center">
              <div className="phead grow-cell"><span className="faint small">No file selected</span></div>
              <p className="empty hint">Select a file to view, or just use the terminal below.</p>
            </div>
          )}
        </section>

        <div className="divider" onPointerDown={startDrag} aria-hidden="true"><span /></div>

        <section aria-label="Terminal sessions" className="region bottom" style={{ flex: flex[1] }} onClick={layout.mode === "top" ? layout.restore : undefined}>
          <SessionTabs
            sessions={list}
            active={active?.id ?? null}
            onSelect={setChosenSession}
            onAdd={addSession.mutate}
            onClose={closeSession.mutate}
            onStep={layout.step}
            dictating={dictation.phase !== "off"}
            onDictate={dictation.toggle}
            onShowOriginal={dictation.phase === "off" && dictation.original ? dictation.showOriginal : undefined}
          />
          {active ? <Terminal key={active.id} sessionId={active.id} onExit={refreshSessions} /> : <p className="empty hint">No sessions yet. Press + to start a shell.</p>}
        </section>
      </div>
      {dictation.phase !== "off" && <DictationPanel d={dictation} />}
    </div>
  );
}
