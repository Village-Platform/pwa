import type { Article } from "../../api/types";
import { arabicNumber } from "../../lib/market";
import { topReactions } from "../../lib/reactions";
import { S } from "../../lib/strings";
import Icon from "../Icon.jsx";

/**
 * The counts over the action bar (Android `EngagementCounts`): at the start the most chosen reactions
 * and their total, at the end the comments count, which opens the comments when `onComments` is set.
 * Nothing when the article has neither. Numbers in Arabic digits, like Android's `arabicNumber`.
 */
export default function EngagementCounts({
  article,
  onComments,
}: {
  article: Pick<Article, "reactions" | "reactions_count" | "comments_count">;
  onComments?: () => void;
}) {
  const reactions = article.reactions_count ?? 0;
  const comments = article.comments_count ?? 0;
  if (reactions === 0 && comments === 0) return null;
  return (
    <div className="flex items-center px-3.5 pt-2 pb-0.5 text-xs font-semibold text-muted">
      {reactions > 0 && (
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
      )}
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
