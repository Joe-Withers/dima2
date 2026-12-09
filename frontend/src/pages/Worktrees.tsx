import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, Worktree } from "../api";
import NewWorktreeDialog from "../NewWorktreeDialog";
import Page from "../Page";
import { projectColor } from "../projectColor";
import { activityAge, timeAgo } from "../timeAgo";
import { Archive, Eye, Home, Link as LinkIcon } from "../workspace/icons";
import { useArchive } from "../useArchive";
import { useAttentionCount, useWorktrees } from "../useWorktrees";

const newestFirst = (a: Worktree, b: Worktree) => b.last_activity - a.last_activity;

/** `own` holds the groups with a worktree of yours: a review in one of them sits with it under Worktrees. */
const SECTIONS: { key: string; title: string; hint: string; match: (w: Worktree, own: Set<number>) => boolean; sort?: (a: Worktree, b: Worktree) => number }[] = [
  { key: "main", title: "Main", hint: "Each project's own checkout", match: (w) => w.main },
  { key: "worktrees", title: "Worktrees", hint: "What you're working on", match: (w, own) => !w.main && (!w.review || own.has(w.group_id!)), sort: newestFirst },
  { key: "reviewing", title: "Reviewing", hint: "Other people's branches", match: (w, own) => !w.main && w.review && !own.has(w.group_id!), sort: newestFirst },
];

/** Rows in display order, a group's together: each group ranks by its most recently active member. */
function units(rows: Worktree[], sort?: (a: Worktree, b: Worktree) => number): Worktree[][] {
  if (!sort) return rows.map((w) => [w]);
  const groups = new Map<number, Worktree[]>();
  const out: Worktree[][] = [];
  for (const w of [...rows].sort(sort)) {
    if (w.group_id == null) out.push([w]);
    else if (groups.has(w.group_id)) groups.get(w.group_id)!.push(w);
    else {
      const unit = [w];
      groups.set(w.group_id, unit);
      out.push(unit); // rows arrive sorted, so the group's place is set by its first member
    }
  }
  return out;
}

const groupable = (w: Worktree) => !w.archived_at && !w.unmanaged && !w.main;

const COLLAPSED_KEY = "dima2.worktreeSectionsCollapsed";

function loadCollapsed(): Set<string> {
  try {
    const saved = localStorage.getItem(COLLAPSED_KEY);
    if (saved) return new Set(JSON.parse(saved));
  } catch {
    /* fall through to the default */
  }
  return new Set(["main"]); // the main checkouts are rarely the thing to look at
}

type RowProps = {
  w: Worktree;
  archive: (id: number, branch: string) => void;
  adopt: (b: { project_id: number; branch: string; path: string }) => void;
  /** The worktree whose group button was clicked, while picking another to group it with. */
  linking: Worktree | null;
  setLinking: (w: Worktree | null) => void;
  group: (id: number, with_id: number) => void;
};

function GroupButton({ w, linking, setLinking, group }: Pick<RowProps, "w" | "linking" | "setLinking" | "group">) {
  if (!linking) {
    return (
      <button className={`iconbtn${w.group_id != null ? " grouped" : ""}`} aria-label={`Group ${w.branch}`} title="Group with another worktree" onClick={() => setLinking(w)}>
        <LinkIcon />
      </button>
    );
  }
  if (linking.id === w.id) {
    return (
      <button className="iconbtn link-live link-source" aria-label="Cancel grouping" title="Cancel" onClick={() => setLinking(null)}>
        <LinkIcon />
      </button>
    );
  }
  const together = linking.group_id != null && linking.group_id === w.group_id;
  return (
    <button
      className={`iconbtn${together ? "" : " link-live link-target"}`}
      disabled={together}
      aria-label={`Group with ${w.branch}`}
      title={together ? "Already in this group" : `Group ${linking.branch} with ${w.branch}`}
      onClick={() => group(linking.id, w.id)}
    >
      <LinkIcon />
    </button>
  );
}

function Row({ w, archive, adopt, linking, setLinking, group }: RowProps) {
  return (
    <tr className={w.archived_at || w.unmanaged ? "archived" : undefined}>
      <td><span className="swatch" style={{ background: projectColor(w.project) }} />{w.project}</td>
      <td className="mono">
        {w.unmanaged ? <>{w.branch}<span className="muted"> · not tracked</span></> : w.archived_at ? <>{w.branch}<span className="muted"> · archived</span></> : (
          <Link className="branch" to={`/worktrees/${w.id}`}>
            {w.main && <span className="main-mark" title="Main checkout: work directly in the project folder, not a worktree"><Home /></span>}
            {w.review && <span className="main-mark review-mark" title="Review: someone else's branch"><Eye /></span>}
            {w.branch}
          </Link>
        )}
        {w.main && !w.archived_at && <span className="muted"> · main checkout</span>}
        {w.done && <span className="badge">done</span>}
      </td>
      <td>
        {!w.archived_at && !w.unmanaged && (
          <>
            <span className={`pill s-${w.status}`}><span className="d" />{w.status.replace("_", " ")}</span>
            <span className="faint small"> {w.sessions} session{w.sessions === 1 ? "" : "s"}</span>
          </>
        )}
      </td>
      <td className="mono">
        {!w.unmanaged && <>{w.files} files{w.md_files > 0 && <span className="accent"> · {w.md_files} md</span>}</>}
      </td>
      <td className="mono muted">{!w.unmanaged && !w.main && <>↑{w.ahead} ↓{w.behind}</>}</td>
      <td className={w.unmanaged ? undefined : `age-${activityAge(w.last_activity)}`}>{!w.unmanaged && timeAgo(w.last_activity)}</td>
      <td style={{ textAlign: "right" }}>
        {groupable(w) && <GroupButton w={w} linking={linking} setLinking={setLinking} group={group} />}
        {w.unmanaged && (
          <button className="iconbtn plus" aria-label={`Track ${w.branch}`} title="Track in dima2" onClick={() => adopt({ project_id: w.project_id, branch: w.branch, path: w.path! })}>+</button>
        )}
        {!w.archived_at && !w.unmanaged && !w.main && (
          <button className="iconbtn" aria-label={`Archive ${w.branch}`} title="Archive" onClick={() => archive(w.id, w.branch)}>
            <Archive />
          </button>
        )}
      </td>
    </tr>
  );
}

export default function Worktrees() {
  const qc = useQueryClient();
  const worktrees = useWorktrees();
  const attention = useAttentionCount();
  const archive = useArchive(() => qc.invalidateQueries({ queryKey: ["worktrees"] }));
  const adopt = useMutation({
    mutationFn: api.adoptWorktree,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["worktrees"] }),
    onError: (e) => alert(e.message),
  });
  const [project, setProject] = useState("");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const [linking, setLinking] = useState<Worktree | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["worktrees"] });
  const group = useMutation({
    mutationFn: ({ id, with_id }: { id: number; with_id: number }) => api.groupWorktree(id, with_id),
    onSuccess: refresh,
    onError: (e) => alert(e.message),
    onSettled: () => setLinking(null),
  });
  const ungroup = useMutation({
    mutationFn: api.ungroupWorktree,
    onSuccess: refresh,
    onError: (e) => alert(e.message),
    onSettled: () => setLinking(null),
  });
  useEffect(() => {
    if (!linking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setLinking(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [linking]);
  const toggle = (key: string) =>
    setCollapsed((c) => {
      const next = new Set(c);
      next.has(key) ? next.delete(key) : next.add(key);
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      } catch {
        /* not persisted */
      }
      return next;
    });

  const all = worktrees.data ?? [];
  const active = all.filter(groupable);
  const own = new Set(active.filter((w) => !w.review && w.group_id != null).map((w) => w.group_id!));
  const projectNames = [...new Set(all.map((w) => w.project))].sort();
  const visible = all.filter(
    (w) =>
      (showArchived || !w.archived_at) &&
      (!project || w.project === project) &&
      w.branch.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <Page>
      <div className={linking ? "wt-page linking" : "wt-page"}>
      <div className="row baseline">
        <h1>Worktrees</h1>
        <span className="muted">
          {active.length} active across {new Set(active.map((w) => w.project)).size} projects
        </span>
        {attention > 0 && <span className="attention"><span className="badge">{attention}</span>need your attention</span>}
      </div>
      <div className="row">
        <select className="ctl" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">All projects</option>
          {projectNames.map((n) => <option key={n}>{n}</option>)}
        </select>
        <input className="ctl" type="search" placeholder="Search branches" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="muted check">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived
        </label>
        <span className="grow" />
        <button className="iconbtn plus" aria-label="New worktree" title="New worktree" onClick={() => setCreating(true)}>+</button>
      </div>
      {linking && (
        <div className="link-bar">
          <span>
            Click a glowing <span className="link-chip"><LinkIcon /></span> to group <span className="mono">{linking.branch}</span> with it
          </span>
          <span className="grow" />
          {linking.group_id != null && (
            <button className="btn link-live" onClick={() => ungroup.mutate(linking.id)}>Remove from group</button>
          )}
          <button className="btn link-live" onClick={() => setLinking(null)}>Cancel</button>
          <span className="faint small">Esc</span>
        </div>
      )}
      {visible.length === 0 && <div className="card"><p className="empty">No worktrees to show.</p></div>}
      {SECTIONS.map((section) => {
        const rows = visible.filter((w) => section.match(w, own));
        if (rows.length === 0) return null;
        const needs = rows.filter((w) => !w.archived_at && (w.status === "needs_input" || w.done)).length;
        const isCollapsed = collapsed.has(section.key);
        return (
          <section key={section.key} className="wt-section">
            <button className="wt-head link-live" aria-expanded={!isCollapsed} onClick={() => toggle(section.key)}>
              <span className="chev">{isCollapsed ? "›" : "⌄"}</span>
              <h2>{section.title}</h2>
              <span className="faint small">{rows.length}</span>
              {needs > 0 && <span className="badge" title="Need your attention">{needs}</span>}
              <span className="faint small wt-hint">{section.hint}</span>
            </button>
            {!isCollapsed && (
              <div className="card">
                <table>
                    <thead>
                      <tr><th>Project</th><th>Branch</th><th>Status</th><th>Changes</th><th>vs base</th><th>Last activity</th><th /></tr>
                    </thead>
                    {units(rows, section.sort).map((unit) => (
                      <tbody key={unit[0].unmanaged ? `u:${unit[0].path}` : unit[0].id} className={unit.length > 1 ? "wt-group" : undefined}>
                        {unit.map((w) => (
                          <Row
                            key={w.unmanaged ? `u:${w.path}` : w.id}
                            w={w}
                            archive={archive}
                            adopt={adopt.mutate}
                            linking={linking}
                            setLinking={setLinking}
                            group={(id, with_id) => group.mutate({ id, with_id })}
                          />
                        ))}
                      </tbody>
                    ))}
                </table>
              </div>
            )}
          </section>
        );
      })}
      </div>
      {creating && <NewWorktreeDialog onClose={() => setCreating(false)} />}
    </Page>
  );
}
