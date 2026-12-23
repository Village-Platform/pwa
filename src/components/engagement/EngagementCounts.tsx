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
          // The tap target is 36px high: the row's own height (8px padding above, the 18px icons, 2px below)
          // and 8px more upward, over the foot of what is above (photo or text). It is not the usual 44px
          // because that reached 16px up, over «عرض المزيد» on a post without a photo and the article's last
          // line, links included. It never reaches below the row, into the action bar. Sideways 12px each
          // side instead. The negative margins keep the row's height as it was.
          <button
            type="button"
            onClick={onReactions}
            aria-label={S.reactionsOpen(reactions)}
            className="relative -mx-3 -mt-4 -mb-0.5 flex min-h-9 items-center px-3 pt-4 pb-0.5 active:opacity-60"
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
