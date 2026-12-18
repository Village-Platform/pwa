import { useState } from "react";
import Icon from "./Icon.jsx";
import { BrandMark, LetterAvatar, SurfaceCard, VerifiedBadge } from "./ui.jsx";
import { assetUrl } from "../api/client";
import { collapseWhitespace, relativeTime } from "../lib/format";

/**
 * A news post as a card (Android `HomeNewsCard`, #72): the author with the verified check, the time,
 * the comment count when there are comments, the title if the author wrote one, the text, and a
 * thumbnail of the first photo. No kind badge.
 *
 * `post` is a full `Article` (`body`, `attachments`) or the short shape of `GET /home`'s
 * `latest_news.items` (`excerpt`, `cover_url`), so Home can move to that endpoint without changes here.
 */
export default function PostCard({ post, onClick }) {
  const title = post.title?.trim() ? post.title : "";
  const text = collapseWhitespace(post.excerpt ?? post.body);
  const cover = post.cover_url ?? post.attachments?.[0]?.url;
  const author = post.author;
  // TODO(feat/article-engagement): the live count from the engagement store once comments are posted here.
  const comments = post.comments_count ?? 0;

  return (
    <button onClick={onClick} className="block w-full text-start">
      <SurfaceCard className="p-3 rounded-[14px] space-y-2 active:bg-surface2">
        <div className="flex items-center min-w-0 text-xs">
          {author && (
            <>
              {/* TODO(feat/public-user-profile): UserAvatar with author.avatar_url, and a link to /users/:id. */}
              <span className="rounded-full overflow-hidden shrink-0 me-2">
                <LetterAvatar name={author.name} size={32} />
              </span>
              <span className="min-w-0 truncate text-sm font-bold text-ink">{author.name}</span>
              <span className="ms-1">
                <VerifiedBadge verified={author.verified} size={16} />
              </span>
              <span className="w-1.5 shrink-0" />
            </>
          )}
          <span className="shrink-0 text-muted">{relativeTime(post.published_at || post.created_at)}</span>
          {comments > 0 && (
            <span className="ms-auto shrink-0 flex items-center gap-1 ps-2 text-muted" data-testid="comments-count">
              <Icon name="chatBubbleOutline" size={14} />
              {comments}
            </span>
          )}
        </div>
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
