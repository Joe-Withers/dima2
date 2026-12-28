import { useQuery } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { api, FileStatus, pageUrl } from "../api";
import { isPage, PageFrame } from "../preview";
import CommentRail from "./CommentRail";
import MarkdownPreview from "./MarkdownPreview";
import PanelHeader from "./PanelHeader";
import { useComments } from "./useComments";

type Props = {
  worktreeId: number;
  path: string;
  /** Unset for a file the branch hasn't changed. */
  status?: FileStatus;
  /** Active terminal tab: its id and display name. */
  target: { id: number; name: string } | null;
  onOpenFile: (path: string) => void;
  /** Switches between preview, raw and diff. */
  toggle: ReactNode;
};

export default function ReviewPane({ worktreeId, path, status, target, onOpenFile, toggle }: Props) {
  const [unanchored, setUnanchored] = useState<Set<number>>(new Set());
  const source = useQuery({ queryKey: ["content", worktreeId, path], queryFn: () => api.content(worktreeId, path), refetchInterval: 3000 });
  const c = useComments(worktreeId, path, target);

  return (
    <div className="center">
      <PanelHeader path={path} status={status}>
        {toggle}
      </PanelHeader>
      <div className="review">
        {source.data === undefined ? null : isPage(path) ? (
          // Keyed by content so the page reloads when the file changes.
          <PageFrame key={source.data} url={pageUrl(worktreeId, path)} path={path} />
        ) : (
          <MarkdownPreview
            worktreeId={worktreeId}
            path={path}
            source={source.data}
            comments={c.fileComments}
            onAdd={c.add}
            onUnanchored={setUnanchored}
          />
        )}
        <CommentRail
          comments={c.railComments}
          path={path}
          emptyHint={isPage(path) ? "Switch to Raw to comment on this file." : undefined}
          scope={c.scope}
          onScope={c.setScope}
          showSent={c.showSent}
          onShowSent={c.setShowSent}
          unanchored={unanchored}
          target={target?.name ?? null}
          onEdit={c.edit}
          onDelete={c.remove}
          onSend={c.send}
          onOpenFile={onOpenFile}
        />
      </div>
    </div>
  );
}
