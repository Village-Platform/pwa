import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ImageViewer from "../../components/ImageViewer";
import UserAvatar from "../../components/UserAvatar.jsx";
import EngagementCounts from "../../components/engagement/EngagementCounts";
import ExpandableText from "../../components/engagement/ExpandableText.jsx";
import PostActionBar from "../../components/engagement/PostActionBar";
import PostImages from "../../components/engagement/PostImages.jsx";
import ReactionsSheet from "../../components/engagement/ReactionsSheet";
import { VerifiedBadge } from "../../components/ui.jsx";
import { relativeTime } from "../../lib/format";

/**
 * A news item as a full-width feed post (Android `PostCard` in Social.kt): the author with the
 * verified check and the time, the title when it has one, the text folded after four lines, the
 * photos full width (they open the viewer), the reaction and comment counts (the reactions open who
 * reacted), and the action bar.
 * A tap anywhere else opens the article.
 *
 * `post` already carries this run's engagement (withEngagement). `onReact` / `onComment` undefined
 * leave their buttons out; share always shows. `ownerMenu` is the ⋮ for its author or a super admin.
 */
export default function FeedPost({ post, onOpen, onAuthor, onReact, onComment, onShare, ownerMenu }) {
  const nav = useNavigate();
  const [viewerStart, setViewerStart] = useState(null);
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const author = post.author;
  const title = post.title?.trim() ? post.title : "";
  const body = post.body?.trim() ? post.body : "";
  const photos = post.attachments ?? [];

  // Buttons, links, menus and dialogs inside the post do their own thing.
  const onClick = (e) => {
    if (e.target.closest?.("button, a, [role=menu], [role=dialog]")) return;
    onOpen();
  };

  return (
    <>
      <article onClick={onClick} className="bg-surface border-y border-line cursor-pointer" data-testid="feed-post">
        <div className="flex items-center ps-3.5 pe-1 pt-3 pb-2">
          <button
            type="button"
            onClick={() => author && onAuthor?.(author.id)}
            disabled={!author || !onAuthor}
            className="flex flex-1 min-w-0 items-center gap-2.5 rounded-xl text-start active:bg-surface2"
          >
            <UserAvatar user={author} size={42} round />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1 min-w-0">
                <span className="truncate text-sm font-bold text-ink">{author?.name}</span>
                <VerifiedBadge verified={author?.verified} badge={author?.badge} />
              </span>
              <span className="block text-xs text-muted">{relativeTime(post.published_at || post.created_at)}</span>
            </span>
          </button>
          {ownerMenu}
        </div>
        <div
          role="link"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") onOpen();
          }}
          className="px-3.5 outline-offset-2"
        >
          {title && <h3 className="text-base font-bold leading-snug text-ink">{title}</h3>}
          {body && <ExpandableText text={body} className={title ? "mt-1" : ""} />}
        </div>
        <div className="h-2.5" />
        <PostImages attachments={photos} onOpen={setViewerStart} />
        <EngagementCounts article={post} onComments={onComment} onReactions={() => setReactorsOpen(true)} />
        <PostActionBar myReaction={post.my_reaction} onReact={onReact} onComment={onComment} onShare={onShare} />
      </article>
      {reactorsOpen && (
        <ReactionsSheet
          articleId={post.id}
          onClose={() => setReactorsOpen(false)}
          onOpenProfile={(id) => nav(`/users/${id}`)}
        />
      )}
      {viewerStart != null && (
        <ImageViewer urls={photos.map((p) => p.url)} start={viewerStart} onClose={() => setViewerStart(null)} />
      )}
    </>
  );
}
