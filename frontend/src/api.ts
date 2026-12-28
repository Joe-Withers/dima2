export type Project = { id: number; name: string; root_path: string; host: string };

export type Status = "running" | "needs_input" | "idle";

export type Worktree = {
  id: number;
  project_id: number;
  project: string;
  branch: string;
  base_ref: string;
  files: number;
  md_files: number;
  ahead: number;
  behind: number;
  last_activity: number;
  archived_at: number | null;
  sessions: number;
  status: Status;
  /** An agent finished its turn and the worktree hasn't been opened since. */
  done: boolean;
  /** The project's own checkout rather than a worktree: `branch` is whatever it has checked out, changes are uncommitted ones. */
  main: boolean;
  /** Checked out to review someone else's branch. */
  review: boolean;
  /** Worktrees sharing one are parts of the same change, e.g. a backend and a frontend ticket. */
  group_id: number | null;
  /** Exists in git but has no dima2 record yet; `path` is set only for these. */
  unmanaged?: boolean;
  path?: string;
};

export type FileStatus = "A" | "M" | "D";
export type ChangedFile = { path: string; status: FileStatus };

export type WorktreeDetail = {
  id: number;
  project_id: number;
  project: string;
  branch: string;
  base_ref: string;
  archived_at: number | null;
  main: boolean;
  review: boolean;
  ahead: number;
  behind: number;
  files: ChangedFile[];
};

export type Session = {
  id: number;
  command: string;
  running: boolean;
  agent_state: "running" | "needs_input" | "done" | null;
};

export type Comment = {
  id: number;
  file_path: string;
  block_id: string;
  quote: string;
  body: string;
  created_at: number;
  sent_at: number | null;
  sent_to: string | null;
};

export type Directory = { path: string; parent: string | null; is_repo: boolean; dirs: { name: string; is_repo: boolean }[] };

export type Refs = { default: string; refs: string[]; local: string[]; remote: string[] };

/** A file under a source (project, global or a plugin); `path` is relative to the source, `rel` to its group folder. */
export type ViewEntry = { source: string; label: string; group: string; path: string; rel: string };
export type ViewFile = { path: string; source: string; frontmatter: Record<string, string>; body: string; raw: string; unreadable?: string };

/** A failed request; status lets callers react to specific refusals, like 409 for a worktree with uncommitted files. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const binary = body instanceof Int16Array;
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": binary ? "application/octet-stream" : "application/json" } : undefined,
    body: binary ? (body as Int16Array<ArrayBuffer>) : body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new ApiError((await res.json().catch(() => null))?.detail ?? res.statusText, res.status);
  return res.status === 204 || res.headers.get("content-length") === "0" ? (undefined as T) : res.json();
}

const q = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const contentUrl = (worktreeId: number, path: string) => `/api/worktrees/${worktreeId}/content?${q({ path })}`;

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/** URLs for showing a file as a page: the path is part of the URL so the page's relative links resolve. */
export const pageUrl = (worktreeId: number, path: string) => `/api/worktrees/${worktreeId}/page/${encodePath(path)}`;
export const viewPageUrl = (projectId: number, source: string, path: string) =>
  `/api/projects/${projectId}/views/page/${encodeURIComponent(source)}/${encodePath(path)}`;

export const api = {
  projects: () => request<Project[]>("GET", "/api/projects"),
  addProject: (p: { name: string; root_path: string }) => request<Project>("POST", "/api/projects", p),
  removeProject: (id: number) => request<void>("DELETE", `/api/projects/${id}`),
  directory: (path: string) => request<Directory>("GET", `/api/fs?${q({ path })}`),
  refs: (projectId: number) => request<Refs>("GET", `/api/projects/${projectId}/refs`),
  fetch: (projectId: number) => request<void>("POST", `/api/projects/${projectId}/fetch`),
  views: (projectId: number) => request<ViewEntry[]>("GET", `/api/projects/${projectId}/views`),
  viewFile: (projectId: number, path: string, source: string) => request<ViewFile>("GET", `/api/projects/${projectId}/views/file?${q({ path, source })}`),

  worktrees: () => request<Worktree[]>("GET", "/api/worktrees"),
  worktree: (id: number) => request<WorktreeDetail>("GET", `/api/worktrees/${id}`),
  addWorktree: (w: { project_id: number; branch: string; base_ref: string; existing: boolean; review: boolean }) =>
    request<{ id: number }>("POST", "/api/worktrees", w),
  adoptWorktree: (body: { project_id: number; branch: string; path: string }) => request<{ id: number }>("POST", "/api/worktrees/adopt", body),
  groupWorktree: (id: number, with_id: number) => request<void>("POST", `/api/worktrees/${id}/group`, { with_id }),
  ungroupWorktree: (id: number) => request<void>("DELETE", `/api/worktrees/${id}/group`),
  setBase: (id: number, base_ref: string) => request<void>("PATCH", `/api/worktrees/${id}`, { base_ref }),
  archiveWorktree: (id: number, force = false) => request<void>("POST", `/api/worktrees/${id}/archive${force ? "?force=true" : ""}`),
  syncWorktree: (id: number) => request<{ notes: string[] }>("POST", `/api/worktrees/${id}/sync`),
  files: (id: number) => request<string[]>("GET", `/api/worktrees/${id}/files`),
  diff: (id: number, path: string) => request<{ diff: string }>("GET", `/api/worktrees/${id}/diff?${q({ path })}`),
  // Always revalidate: browsers that cached a file before the server sent Cache-Control would otherwise keep serving it.
  content: (id: number, path: string) => fetch(contentUrl(id, path), { cache: "no-cache" }).then((r) => r.text()),

  sessions: (worktreeId: number) => request<Session[]>("GET", `/api/worktrees/${worktreeId}/sessions`),
  addSession: (worktreeId: number) => request<{ id: number }>("POST", `/api/worktrees/${worktreeId}/sessions`),
  markSeen: (worktreeId: number) => request<void>("POST", `/api/worktrees/${worktreeId}/seen`),
  closeSession: (id: number) => request<void>("DELETE", `/api/sessions/${id}`),

  typeIntoSession: (id: number, text: string, force: boolean) => request<void>("POST", `/api/sessions/${id}/type`, { text, force }),

  /** Loads the speech model ahead of the first clip; says whether it was already on disk. */
  warmDictation: () => request<{ downloaded: boolean }>("POST", "/api/dictation/warm"),
  unloadDictation: () => request<void>("POST", "/api/dictation/unload"),
  transcribe: (pcm: Int16Array<ArrayBuffer>) => request<{ text: string }>("POST", "/api/dictation/transcribe", pcm),
  cleanTranscript: (text: string) => request<{ text: string; cleaned: boolean }>("POST", "/api/dictation/clean", { text }),

  comments: (worktreeId: number) => request<Comment[]>("GET", `/api/worktrees/${worktreeId}/comments`),
  addComment: (worktreeId: number, c: { path: string; block_id: string; quote: string; body: string }) =>
    request<Comment>("POST", `/api/worktrees/${worktreeId}/comments`, c),
  editComment: (id: number, body: string) => request<Comment>("PATCH", `/api/comments/${id}`, { body }),
  deleteComment: (id: number) => request<void>("DELETE", `/api/comments/${id}`),
  send: (worktreeId: number, s: { path?: string; session_id: number; extra: string }) =>
    request<void>("POST", `/api/worktrees/${worktreeId}/send`, s),
};
