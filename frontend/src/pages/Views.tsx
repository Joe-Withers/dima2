import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { api, ViewEntry, viewPageUrl } from "../api";
import { FrontMatter } from "../markdown/frontMatter";
import Markdown from "../markdown/Markdown";
import Page from "../Page";
import { canPreview, isPage, Mode, ModeToggle, PageFrame } from "../preview";

const GROUPS = ["Agents", "Skills", "Commands", "Flows"];
const basename = (p: string) => p.slice(p.lastIndexOf("/") + 1);
/** "a/b/c.md" -> ["a", "a/b"] */
const ancestors = (p: string) => p.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/"));
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

type Dir = { dirs: Map<string, Dir>; files: ViewEntry[] };

function buildTree(entries: ViewEntry[]): Dir {
  const root: Dir = { dirs: new Map(), files: [] };
  for (const e of entries) {
    let node = root;
    for (const part of e.rel.split("/").slice(0, -1)) {
      if (!node.dirs.has(part)) node.dirs.set(part, { dirs: new Map(), files: [] });
      node = node.dirs.get(part)!;
    }
    node.files.push(e);
  }
  return root;
}

type TreeProps = { entries: ViewEntry[]; prefix: string; isOpen: (key: string) => boolean; toggle: (key: string) => void; isSelected: (e: ViewEntry) => boolean; select: (e: ViewEntry) => void };

/** One group's files as a nested tree; folder keys are `prefix + relative dir`. */
function Tree({ entries, prefix, isOpen, toggle, isSelected, select }: TreeProps) {
  const tree = useMemo(() => buildTree(entries), [entries]);
  function render(node: Dir, dirPath: string, depth: number): React.ReactNode[] {
    const dirs = [...node.dirs.keys()].sort(byName).map((name) => {
      const path = dirPath + name;
      const key = prefix + path;
      return (
        <div key={key}>
          <button className="tree-dir" style={{ paddingLeft: 12 + depth * 14 }} onClick={() => toggle(key)}>
            <span className="chev">{isOpen(key) ? "⌄" : "›"}</span>
            {name}
          </button>
          {isOpen(key) && render(node.dirs.get(name)!, path + "/", depth + 1)}
        </div>
      );
    });
    const files = [...node.files].sort((a, b) => byName(basename(a.rel), basename(b.rel))).map((e) => (
      <button key={e.path} className={`tree-row${isSelected(e) ? " sel" : ""}`} style={{ paddingLeft: 12 + depth * 14 }} onClick={() => select(e)}>
        <span className={`fname${e.rel.endsWith(".md") ? " md" : ""}`}>{basename(e.rel)}</span>
      </button>
    ));
    return [...dirs, ...files];
  }
  return <>{render(tree, "", 0)}</>;
}

export default function Views() {
  const [params, setParams] = useSearchParams();
  const projects = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const projectId = Number(params.get("project")) || projects.data?.[0]?.id;
  const selected = params.get("item");
  const selectedSource = params.get("source") ?? "project";
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const select = (e: ViewEntry) => setParams({ ...(projectId ? { project: String(projectId) } : {}), item: e.path, source: e.source });

  const entries = useQuery({ queryKey: ["views", projectId], queryFn: () => api.views(projectId!), enabled: !!projectId });
  const file = useQuery({ queryKey: ["view", projectId, selected, selectedSource], queryFn: () => api.viewFile(projectId!, selected!, selectedSource), enabled: !!projectId && !!selected });

  const needle = search.trim().toLowerCase();
  const visible = (entries.data ?? []).filter((e) => !needle || e.path.toLowerCase().includes(needle));
  const sources = [...new Map(visible.map((e) => [e.source, e.label]))];
  const isSelected = (e: ViewEntry) => e.path === selected && e.source === selectedSource;
  // `open` holds the sources that are open (they start closed) and the groups and folders that are closed (they start open).
  const isSource = (key: string) => key.startsWith("src:");
  const isOpen = (key: string) => !!needle || (isSource(key) ? open.has(key) : !open.has(key)); // searching shows every match
  const toggle = (key: string) => setOpen((o) => { const n = new Set(o); n.has(key) ? n.delete(key) : n.add(key); return n; });

  // Reveal the open file (e.g. from a link): open its source and un-close the groups and folders above it.
  const current = entries.data?.find((e) => e.path === selected && e.source === selectedSource);
  useEffect(() => {
    if (!current) return;
    const closed = [`grp:${current.source}|${current.group}`, ...ancestors(current.rel).map((a) => `${current.source}|${current.group}|${a}`)];
    setOpen((o) => new Set([...[...o].filter((k) => !closed.includes(k)), `src:${current.source}`]));
  }, [current?.source, current?.path]);

  const [mode, setMode] = useState<Mode>("preview");
  useEffect(() => setMode("preview"), [selected, selectedSource]); // each file opens rendered

  return (
    <Page>
      <div className="row">
        <h1>Views</h1>
        <span className="muted">What the project, your global setup and installed plugins define for agents. Read-only.</span>
        <span className="grow" />
        <label className="muted" htmlFor="vp">Project</label>
        <select id="vp" className="ctl" value={projectId ?? ""} onChange={(e) => setParams({ project: e.target.value })}>
          {projects.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="views">
        <nav className="card views-nav" aria-label="Definitions">
          <input className="ctl views-search" type="search" placeholder="Search files" aria-label="Search files" value={search} onChange={(e) => setSearch(e.target.value)} />
          {sources.map(([source, label]) => (
            <div key={source}>
              <button className="grp grp-btn" onClick={() => toggle(`src:${source}`)}>
                <span><span className="chev">{isOpen(`src:${source}`) ? "⌄" : "›"}</span>{label}</span>
              </button>
              {isOpen(`src:${source}`) && GROUPS.map((group) => {
                const items = visible.filter((e) => e.source === source && e.group === group);
                if (items.length === 0) return null;
                const groupKey = `grp:${source}|${group}`;
                return (
                  <div key={group}>
                    <button className="sub-grp" aria-expanded={isOpen(groupKey)} onClick={() => toggle(groupKey)}>
                      <span className="chev">{isOpen(groupKey) ? "⌄" : "›"}</span>
                      {group}
                      <span className="faint">{items.length}</span>
                    </button>
                    {isOpen(groupKey) && <Tree entries={items} prefix={`${source}|${group}|`} isOpen={isOpen} toggle={toggle} isSelected={isSelected} select={select} />}
                  </div>
                );
              })}
            </div>
          ))}
          {entries.data && sources.length === 0 && <p className="faint small item-none">{needle ? "No matches" : "No agents, skills, commands or flows found"}</p>}
        </nav>
        <article className="card view-file">
          {file.data ? (
            <>
              <div className="view-head">
                <span className="mono">{file.data.path}</span>
                <span className="chip">{entries.data?.find((e) => e.source === file.data.source)?.label ?? file.data.source} · Read-only</span>
                {canPreview(file.data.path) && !file.data.unreadable && <ModeToggle modes={["preview", "raw"]} mode={mode} onMode={setMode} />}
              </div>
              <div className="view-body">
                {file.data.unreadable ? (
                  <p className="faint">{file.data.unreadable}</p>
                ) : mode === "raw" || !canPreview(file.data.path) ? (
                  <pre className="mono flow">{file.data.raw}</pre>
                ) : isPage(file.data.path) ? (
                  <PageFrame key={file.data.raw} url={viewPageUrl(projectId!, file.data.source, file.data.path)} path={file.data.path} />
                ) : (
                  <>
                    <FrontMatter fields={Object.entries(file.data.frontmatter)} />
                    <div className="doc plain"><Markdown source={file.data.body} /></div>
                  </>
                )}
              </div>
            </>
          ) : (
            <p className="empty">Select a file to view it.</p>
          )}
        </article>
      </div>
    </Page>
  );
}
