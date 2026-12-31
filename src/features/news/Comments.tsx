import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import type { Comment } from "../../api/types";
import Icon from "../../components/Icon.jsx";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import LinkifiedText from "../../components/LinkifiedText";
import { toast } from "../../components/Toast.jsx";
import { GhostButton, GoldButton, LetterAvatar, Modal, VerifiedBadge } from "../../components/ui.jsx";
import { engagement } from "../../lib/engagement";
import { relativeTime } from "../../lib/format";
import { S } from "../../lib/strings";

/** The server's limit (Comment::MAX_LENGTH). */
export const COMMENT_MAX = 1000;

export interface CommentsState {
  comments: Comment[];
  page: number;
  totalPages: number;
  loading: boolean;
  loadingMore: boolean;
  error: Error | null;
  sending: boolean;
  /** Comments being edited or deleted: their ⋮ is disabled meanwhile. */
  busyIds: ReadonlySet<number>;
  /** The first page has come in (or failed) at least once. */
  loaded: boolean;
}

const INITIAL: CommentsState = {
  comments: [],
  page: 0,
  totalPages: 1,
  loading: true,
  loadingMore: false,
  error: null,
  sending: false,
  busyIds: new Set(),
  loaded: false,
};

const messageOf = (e: unknown) => (e instanceof ApiError && e.message) || S.genericError;

/**
 * The comments of one article (Android CommentsViewModel): pages oldest first, and the user's own
 * writes. `count()` is the article's comments count as shown now; a new or deleted comment updates it
 * in the engagement store so every screen shows the new number.
 */
export function useComments(articleId: number | null | undefined, count: () => number) {
  const [state, setState] = useState<CommentsState>(INITIAL);
  const countRef = useRef(count);
  countRef.current = count;
  // A reply for another article (or after leaving) is ignored.
  const gen = useRef(0);

  const loadPage = useCallback(
    async (page: number) => {
      if (articleId == null) return;
      const g = gen.current;
      setState((s) => (page === 1 ? { ...s, loading: true, error: null } : { ...s, loadingMore: true }));
      try {
        const res = await Api.comments(articleId, page);
        if (g !== gen.current) return;
        setState((s) => {
          const known = page === 1 ? new Set<number>() : new Set(s.comments.map((c) => c.id));
          const fresh = res.data.filter((c) => !known.has(c.id));
          return {
            ...s,
            comments: page === 1 ? fresh : [...s.comments, ...fresh],
            page,
            totalPages: res.meta?.total_pages ?? page,
            loading: false,
            loadingMore: false,
            loaded: true,
          };
        });
      } catch (e) {
        if (g !== gen.current) return;
        if (page === 1) setState((s) => ({ ...s, loading: false, error: e as Error, loaded: true }));
        else {
          setState((s) => ({ ...s, loadingMore: false }));
          toast(messageOf(e));
        }
      }
    },
    [articleId],
  );

  useEffect(() => {
    gen.current++;
    setState(INITIAL);
    loadPage(1);
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- a counter, not a DOM ref
      gen.current++;
    };
  }, [loadPage]);

  const busy = (id: number, on: boolean) =>
    setState((s) => {
      const busyIds = new Set(s.busyIds);
      if (on) busyIds.add(id);
      else busyIds.delete(id);
      return { ...s, busyIds };
    });

  const load = () => loadPage(1);
  const loadMore = () => {
    if (state.loading || state.loadingMore || state.page >= state.totalPages) return;
    loadPage(state.page + 1);
  };

  /** Resolves true when the comment was posted (the caller then clears the field). */
  const send = async (text: string): Promise<boolean> => {
    const body = text.trim();
    if (articleId == null || !body || state.sending) return false;
    const g = gen.current;
    setState((s) => ({ ...s, sending: true }));
    try {
      const res = await Api.addComment(articleId, body);
      if (g !== gen.current) return false;
      setState((s) => ({
        ...s,
        sending: false,
        comments: s.comments.some((c) => c.id === res.data.id) ? s.comments : [...s.comments, res.data],
      }));
      engagement.noteCommentCount(articleId, countRef.current() + 1);
      return true;
    } catch (e) {
      if (g === gen.current) setState((s) => ({ ...s, sending: false }));
      toast(messageOf(e));
      return false;
    }
  };

  const edit = async (comment: Comment, text: string) => {
    const body = text.trim();
    if (articleId == null || !body || body === comment.body) return;
    busy(comment.id, true);
    try {
      const res = await Api.updateComment(articleId, comment.id, body);
      setState((s) => ({ ...s, comments: s.comments.map((c) => (c.id === comment.id ? res.data : c)) }));
    } catch (e) {
      toast(messageOf(e));
    } finally {
      busy(comment.id, false);
    }
  };

  const remove = async (comment: Comment) => {
    if (articleId == null) return;
    busy(comment.id, true);
    try {
      await Api.deleteComment(articleId, comment.id);
      setState((s) => ({ ...s, comments: s.comments.filter((c) => c.id !== comment.id) }));
      engagement.noteCommentCount(articleId, countRef.current() - 1);
    } catch (e) {
      toast(messageOf(e));
    } finally {
      busy(comment.id, false);
    }
  };

  return { state, load, loadMore, send, edit, remove };
}

/** «التعليقات» and the list under an article (Android `CommentsSection`). */
export function CommentsSection({
  state,
  onRetry,
  onLoadMore,
  onEdit,
  onDelete,
}: {
  state: CommentsState;
  onRetry: () => void;
  onLoadMore: () => void;
  onEdit: (comment: Comment, body: string) => void;
  onDelete: (comment: Comment) => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const editingComment = state.comments.find((c) => c.id === editing);
  return (
    <section className="flex flex-col items-start gap-3 px-4" aria-busy={state.loading}>
      <h2 className="text-base font-bold">{S.commentsTitle}</h2>
      {state.loading ? (
        <span
          role="status"
          aria-label={S.loading}
          className="size-6 rounded-full border-2 border-primary border-t-transparent animate-spin"
        />
      ) : state.error ? (
        <button type="button" onClick={onRetry} className="text-start text-sm text-bad">
          {messageOf(state.error)}
        </button>
      ) : state.comments.length === 0 ? (
        <p className="text-sm text-muted">{S.commentsEmpty}</p>
      ) : (
        <ul className="flex w-full flex-col gap-3">
          {state.comments.map((c) => (
            <li key={c.id}>
              <CommentCard
                comment={c}
                busy={state.busyIds.has(c.id)}
                onEdit={() => setEditing(c.id)}
                onDelete={() => onDelete(c)}
              />
            </li>
          ))}
        </ul>
      )}
      {!state.loading && !state.error && state.page < state.totalPages && (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={state.loadingMore}
          className="rounded-full px-3 py-2 text-sm font-bold text-brand disabled:opacity-50"
        >
          {S.commentsLoadMore}
        </button>
      )}
      {editingComment && (
        <EditCommentDialog
          comment={editingComment}
          onClose={() => setEditing(null)}
          onSave={(body) => {
            setEditing(null);
            onEdit(editingComment, body);
          }}
        />
      )}
    </section>
  );
}

/** One comment: a full-width card, the ⋮ at its top end, the body under the header (Android #99). */
function CommentCard({
  comment,
  busy,
  onEdit,
  onDelete,
}: {
  comment: Comment;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const nav = useNavigate();
  const author = comment.author;
  const name = author?.name ?? S.commentRemovedUser;
  return (
    <article className="w-full rounded-[14px] bg-surface2 ps-3 pe-1 pt-2 pb-3">
      <div className="flex items-center gap-2">
        {author ? (
          <button
            type="button"
            onClick={() => nav(`/users/${author.id}`)}
            className="min-w-0 flex-1 flex items-center gap-2 text-start"
          >
            <UserAvatar user={author} size={36} round />
            <CommentByline name={name} verified={author.verified} badge={author.badge} comment={comment} />
          </button>
        ) : (
          // A removed account: no picture and nothing to open.
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <span className="shrink-0 overflow-hidden rounded-full" aria-hidden="true">
              <LetterAvatar name={name} size={36} />
            </span>
            <CommentByline name={name} verified={false} comment={comment} />
          </div>
        )}
        <div className="self-start">
          <OwnerItemMenu
            label={S.comment}
            deleteTitle={S.commentDeleteTitle}
            deleteBody={S.commentDeleteBody}
            onEdit={comment.can?.update ? onEdit : undefined}
            onDelete={comment.can?.destroy ? onDelete : undefined}
            busy={busy}
          />
        </div>
      </div>
      <LinkifiedText text={comment.body} className="mt-2 pe-2 text-sm leading-[22px] whitespace-pre-line break-words" />
    </article>
  );
}

/** The author's name with the check, then the time (and «متعدّل»). */
function CommentByline({
  name,
  verified,
  badge,
  comment,
}: {
  name: string;
  verified?: boolean;
  badge?: string | null;
  comment: Comment;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1">
        <span className="truncate text-sm font-bold">{name}</span>
        <VerifiedBadge verified={verified} badge={badge} />
      </span>
      <span className="block text-[11px] text-muted">
        {relativeTime(comment.created_at)}
        {comment.edited && <span className="ms-1.5">{S.commentEdited}</span>}
      </span>
    </span>
  );
}

function EditCommentDialog({
  comment,
  onClose,
  onSave,
}: {
  comment: Comment;
  onClose: () => void;
  onSave: (body: string) => void;
}) {
  const [text, setText] = useState(comment.body);
  return (
    <Modal title={S.commentEditTitle} lead={null} onClose={onClose}>
      <textarea
        aria-label={S.commentEditTitle}
        value={text}
        maxLength={COMMENT_MAX}
        rows={4}
        dir="auto"
        onChange={(e) => setText(e.target.value)}
        className="mt-3 min-h-24 w-full resize-y rounded-xl border border-line bg-surface2 px-4 py-3 text-base outline-hidden focus:border-primary"
      />
      <div className="mt-5 flex gap-2">
        <GoldButton className="flex-1" disabled={!text.trim()} onClick={() => onSave(text)}>
          {S.save}
        </GoldButton>
        <GhostButton className="flex-1" onClick={onClose}>
          {S.cancel}
        </GhostButton>
      </div>
    </Modal>
  );
}

/**
 * The write-a-comment bar pinned to the bottom of the article (Android `CommentInputBar`). A guest
 * sees it disabled; a tap on it asks them to sign in.
 */
export function CommentInputBar({
  signedIn,
  sending,
  onRequireSignIn,
  onSend,
  inputRef,
}: {
  signedIn: boolean;
  sending: boolean;
  onRequireSignIn: () => void;
  /** Resolves true when the comment was posted: the field is then cleared. */
  onSend: (text: string) => Promise<boolean>;
  inputRef?: Ref<HTMLTextAreaElement>;
}) {
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement | null>(null);
  const hasText = text.trim().length > 0;

  // Grows with the text up to 4 lines, then scrolls.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    const line = parseFloat(getComputedStyle(el).lineHeight) || 22;
    el.style.height = `${Math.min(el.scrollHeight, line * 4 + 20)}px`;
  }, [text]);

  const send = async () => {
    if (!signedIn || !hasText || sending) return;
    if (await onSend(text)) setText("");
  };

  const setRefs = (el: HTMLTextAreaElement | null) => {
    field.current = el;
    if (typeof inputRef === "function") inputRef(el);
    else if (inputRef) (inputRef as { current: HTMLTextAreaElement | null }).current = el;
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-page pb-safe">
      <div className="mx-auto flex max-w-xl items-end gap-2 px-3 py-2">
        <div className="relative flex-1">
          <textarea
            ref={setRefs}
            rows={1}
            value={text}
            maxLength={COMMENT_MAX}
            readOnly={!signedIn}
            aria-disabled={!signedIn || undefined}
            aria-label={S.commentHint}
            placeholder={S.commentHint}
            dir="auto"
            onChange={(e) => setText(e.target.value)}
            className="block w-full resize-none rounded-[22px] border border-line bg-surface px-4 py-2.5 text-base leading-[22px] outline-hidden focus:border-primary"
          />
          {!signedIn && (
            <button
              type="button"
              aria-label={S.loginToComment}
              onClick={onRequireSignIn}
              className="absolute inset-0 rounded-[22px]"
            />
          )}
        </div>
        {sending ? (
          <span role="status" aria-label={S.loading} className="grid size-11 shrink-0 place-items-center">
            <span className="size-[22px] rounded-full border-2 border-primary border-t-transparent animate-spin" />
          </span>
        ) : (
          <button
            type="button"
            aria-label={S.commentSend}
            disabled={!signedIn || !hasText}
            onClick={send}
            className={`grid size-11 shrink-0 place-items-center rounded-full active:bg-surface2 ${
              hasText ? "text-primary" : "text-muted"
            }`}
          >
            <Icon name="send" />
          </button>
        )}
      </div>
    </div>
  );
}
