import { useState } from "react";
import Icon from "./Icon.jsx";
import UserAvatar from "./UserAvatar.jsx";
import { BrandMark, SurfaceCard, VerifiedBadge } from "./ui.jsx";
import { assetUrl } from "../api/client";
import { useEngagement, withEngagement } from "../lib/engagement";
import { arabicDigits, arabicNumber, collapseWhitespace, relativeTime } from "../lib/format";

/**
 * A news post as a card (Android `HomeNewsCard`, #72): the author with the verified check, the time,
 * the comment count when there are comments, the title if the author wrote one, the text, and a
 * thumbnail of the first photo. No kind badge. The time and the count in Arabic digits, as on Android.
 *
 * `post` is a full `Article` (`body`, `attachments`) or the short shape of `GET /home`'s
 * `latest_news.items` (`excerpt`, `cover_url`), so Home can move to that endpoint without changes here.
 * `onAuthor(id)` makes the author's picture and name open their profile (beside the card's own button).
 */
export default function PostCard({ post, onClick, onAuthor }) {
  const title = post.title?.trim() ? post.title : "";
  const text = collapseWhitespace(post.excerpt ?? post.body);
  const cover = post.cover_url ?? post.attachments?.[0]?.url;
  const author = post.author;
  // Comments written or deleted on the article page during this run count at once.
  const comments = withEngagement(post, useEngagement()).comments_count ?? 0;

  const byline = author && (
    <>
      <span className="shrink-0 me-2">
        <UserAvatar user={author} size={32} round />
      </span>
      <span className="min-w-0 truncate text-sm font-bold text-ink">{author.name}</span>
      <span className="ms-1">
        <VerifiedBadge verified={author.verified} badge={author.badge} size={16} />
      </span>
      <span className="w-1.5 shrink-0" />
    </>
  );
  const meta = (
    <>
      <span className="shrink-0 text-muted">{arabicDigits(relativeTime(post.published_at || post.created_at))}</span>
      {comments > 0 && (
        <span className="ms-auto shrink-0 flex items-center gap-1 ps-2 text-muted" data-testid="comments-count">
          <Icon name="chatBubbleOutline" size={14} />
          {arabicNumber(comments)}
        </span>
      )}
    </>
  );
  const content = (
    <div className="flex items-start gap-2.5">
      <div className="flex-1 min-w-0 space-y-0.5">
        {title && <h3 className="text-[15px] font-bold leading-snug line-clamp-2">{title}</h3>}
        {text && (
          <p className={`text-sm leading-[19px] ${title ? "text-muted line-clamp-2" : "text-ink line-clamp-3"}`}>
            {text}
          </p>
        )}
      </div>
      {cover && <Thumbnail url={cover} />}
    </div>
  );

  // With `onAuthor` the byline is its own button, so the card cannot be one button (no nested buttons).
  if (author && onAuthor) {
    return (
      <SurfaceCard className="p-3 rounded-[14px] space-y-2">
        <div className="flex items-center min-w-0 text-xs">
          <button
            type="button"
            onClick={() => onAuthor(author.id)}
            className="flex items-center min-w-0 text-start rounded-lg active:bg-surface2"
          >
            {byline}
          </button>
          <button
            type="button"
            onClick={onClick}
            className="flex-1 flex items-center min-w-0 self-stretch"
            tabIndex={-1}
          >
            {meta}
          </button>
        </div>
        <button type="button" onClick={onClick} className="block w-full text-start active:opacity-80">
          {content}
        </button>
      </SurfaceCard>
    );
  }

  return (
    <button onClick={onClick} className="block w-full text-start">
      <SurfaceCard className="p-3 rounded-[14px] space-y-2 active:bg-surface2">
        <div className="flex items-center min-w-0 text-xs">
          {byline}
          {meta}
        </div>
        {content}
      </SurfaceCard>
    </button>
  );
}

/** 72px cover; the brand mark while it loads or if it fails (Android `PhotoOrMark`). */
function Thumbnail({ url }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative w-[72px] h-[72px] shrink-0 rounded-[10px] overflow-hidden bg-surface2 grid place-items-center">
      {!loaded && <BrandMark className="w-7 h-7 object-contain" />}
      {!failed && (
        <img
          src={assetUrl(url)}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full object-cover ${loaded ? "" : "opacity-0"}`}
        />
      )}
    </div>
  );
}
