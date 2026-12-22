import type { Article } from "../../api/types";
import { arabicNumber } from "../../lib/format";
import { topReactions } from "../../lib/reactions";
import { S } from "../../lib/strings";
import Icon from "../Icon.jsx";

/**
 * The counts over the action bar (Android `EngagementCounts`): at the start the most chosen reactions
 * and their total, at the end the comments count, which opens the comments when `onComments` is set.
 * Nothing when the article has neither. Numbers in Arabic digits, like Android's `arabicNumber`.
 * With `onReactions`, the reactions are one button (who reacted).
 */
export default function EngagementCounts({
  article,
  onComments,
  onReactions,
}: {
  article: Pick<Article, "reactions" | "reactions_count" | "comments_count">;
  onComments?: () => void;
  onReactions?: () => void;
}) {
  const reactions = article.reactions_count ?? 0;
  const comments = article.comments_count ?? 0;
  if (reactions === 0 && comments === 0) return null;
  const total = (
    <>
      {topReactions(article.reactions).map((r) => (
        <span
          key={r.key}
          className="me-0.5 grid size-[18px] place-items-center rounded-full text-white"
          style={{ backgroundColor: r.color }}
        >
          <Icon name={r.icon} size={11} />
        </span>
      ))}
      <span className="ms-1">{arabicNumber(reactions)}</span>
    </>
  );
  return (
    <div className="flex items-center px-3.5 pt-2 pb-0.5 text-xs font-semibold text-muted">
      {reactions > 0 &&
        (onReactions ? (
          // The tap target is 44px high: the row's 2px below, the icons (18px), the row's 8px above and 16px
          // more over the foot of what is above it (photo or text). It never reaches into the action bar
          // below. Sideways 8px each side. The negative margins keep the row's height as it was.
          <button
            type="button"
            onClick={onReactions}
            aria-label={S.reactionsOpen(reactions)}
            className="relative -mx-2 -mt-6 -mb-0.5 flex min-h-11 items-center px-2 pt-6 pb-0.5 active:opacity-60"
          >
            {total}
          </button>
        ) : (
          total
        ))}
      <span className="flex-1" />
      {comments > 0 &&
        (onComments ? (
          <button type="button" onClick={onComments} className="rounded-md active:bg-surface2">
            {S.commentsCount(comments)}
          </button>
        ) : (
          <span>{S.commentsCount(comments)}</span>
        ))}
    </div>
  );
}
