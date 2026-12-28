/** How an open file is shown: rendered, as its source, or as its changes. */
export type Mode = "preview" | "raw" | "diff";

const LABELS: Record<Mode, string> = { preview: "Preview", raw: "Raw", diff: "Diff" };

export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path);
/** Shown by the browser itself, in a frame. */
export const isPage = (path: string) => /\.(html?|svg)$/i.test(path);
export const canPreview = (path: string) => isMarkdown(path) || isPage(path);

export function ModeToggle({ modes, mode, onMode }: { modes: Mode[]; mode: Mode; onMode: (mode: Mode) => void }) {
  return (
    <div className="seg modes" role="group" aria-label="Show file as">
      {modes.map((m) => (
        <button key={m} className={m === mode ? "on" : ""} aria-pressed={m === mode} onClick={() => onMode(m)}>{LABELS[m]}</button>
      ))}
    </div>
  );
}

/** An HTML or SVG file. It is untrusted: it can run scripts, but not as this app (the server's headers enforce the same). */
export function PageFrame({ url, path }: { url: string; path: string }) {
  return <iframe className="page-frame" src={url} title={`Preview of ${path}`} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" />;
}
