import { displayTitle, relativeTime } from "../../lib/format";
import { PhotoOrMark } from "../../components/ui.jsx";

/**
 * A post in the news grid (Android NewsGridCard): its first photo, or the start of its text when it has
 * none, then the title and the time. Reacting and commenting are on its page.
 */
export default function NewsGridCard({ post, onClick }) {
  const photo = post.attachments?.[0]?.url;
  // A post without a title or photo already shows its text above: name its author instead.
  const title = photo || post.title?.trim() ? displayTitle(post.title, post.body) : post.author?.name;
  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full min-w-0 overflow-hidden rounded-2xl border border-line bg-surface text-start active:bg-surface2"
    >
      <span className="block h-[118px] overflow-hidden bg-surface2">
        {photo ? (
          <PhotoOrMark url={photo} className="size-full" />
        ) : (
          <span dir="auto" className="m-2.5 line-clamp-5 text-[13px] leading-[19px] text-ink">
            {post.body?.trim()}
          </span>
        )}
      </span>
      <span className="block space-y-1 px-2.5 py-2">
        <span dir="auto" className="line-clamp-2 min-h-[2lh] text-sm leading-snug font-bold">
          {title}
        </span>
        <span className="block text-xs text-muted">{relativeTime(post.published_at || post.created_at)}</span>
      </span>
    </button>
  );
}
