import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { assetUrl } from "../../api/client";
import Icon from "../../components/Icon.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import { useRequireUser } from "../../lib/requireUser";
import { useSession } from "../../lib/session";
import { storyGradient } from "../../lib/stories/backgrounds";
import { previewStory, storyRow } from "../../lib/stories/logic";
import { useSeenStories } from "../../lib/stories/seen";
import { loadMoreStories, useStories } from "../../lib/stories/store";
import { S } from "../../lib/strings";

const ROW = "flex gap-2 overflow-x-auto no-scrollbar px-4 mt-3.5";
/** Small on purpose: the row is a strip above Home's own content, not the content. */
const CARD = "relative h-24 w-19 shrink-0 overflow-hidden rounded-xl";
/** How far before the row's end the next page is asked for: about five cards. */
const PREFETCH = "420px";

interface CardProps {
  label: string;
  className?: string;
  background?: string;
  onClick: () => void;
  children: ReactNode;
}

function Card({ label, className = "", background, onClick, children }: CardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`${CARD} ${className}`}
      style={{ background }}
    >
      {children}
    </button>
  );
}

/** Unseen by the user, at the end of the row: coming near it asks for the next page. */
function NextPage() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMoreStories();
      },
      // The row itself scrolls: a margin works only on the root it scrolls in.
      { root: ref.current!.parentElement, rootMargin: `0px ${PREFETCH}` },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return <span ref={ref} aria-hidden="true" className="w-px shrink-0" />;
}

/**
 * The stories at the top of Home: a card per author showing the story a tap opens. It follows the feed:
 * nothing to show, no row.
 */
export default function StoriesRow() {
  const nav = useNavigate();
  const { user } = useSession();
  const requireUser = useRequireUser();
  const { feed, loading, loadedOnce } = useStories();
  const seen = useSeenStories();

  if (!feed) {
    if (!loading || loadedOnce) return null;
    return (
      <div className={ROW} role="status" aria-label={S.loading}>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={`${CARD} animate-pulse bg-surface2`} />
        ))}
      </div>
    );
  }

  const items = storyRow(feed, user?.id, seen, Date.now());
  if (items.length === 0) return null;
  const cursor = feed.meta.next_cursor;

  return (
    <div className={ROW}>
      {items.map((item) => {
        if (item.kind === "add") {
          const label = item.label === "new" ? S.storyNew : S.storyYours;
          return (
            <Card
              key="add"
              label={label}
              className="flex flex-col items-center justify-center gap-2 border border-line bg-surface px-1"
              onClick={() => requireUser(S.storySignIn, () => nav("/stories/new"))}
            >
              <span className="relative">
                {user ? (
                  <UserAvatar user={user} size={44} round />
                ) : (
                  <span className="grid size-11 place-items-center rounded-full bg-surface2 text-muted">
                    <Icon name="person" size={24} />
                  </span>
                )}
                <span className="absolute -bottom-1 -end-1 grid size-5 place-items-center rounded-full border-2 border-surface bg-primary text-onPrimary">
                  <Icon name="plus" size={12} />
                </span>
              </span>
              <span className="w-full truncate text-center text-[11px] font-bold text-ink">{label}</span>
            </Card>
          );
        }
        const { author } = item.group;
        const name = author.name ?? "";
        const story = previewStory(item.group, seen);
        const image = story.thumb_url ?? story.image_url;
        return (
          <Card
            key={author.id}
            label={item.unseen ? S.storyOfNew(name) : S.storyOf(name)}
            background={`linear-gradient(${storyGradient(story.background).join(", ")})`}
            onClick={() => nav(`/stories/${author.id}`)}
          >
            {image ? (
              <img
                src={assetUrl(image) ?? undefined}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                className="absolute inset-0 size-full object-cover"
              />
            ) : (
              <span className="absolute inset-x-1.5 top-7.5 bottom-6 grid place-items-center">
                <span
                  dir="auto"
                  className="line-clamp-2 text-center text-[11px] leading-[1.45] font-bold wrap-anywhere text-white"
                >
                  {story.text}
                </span>
              </span>
            )}
            <span className="absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-b from-transparent to-black/65" />
            <span
              data-testid="story-ring"
              className={`absolute start-1 top-1 rounded-full border-2 ${item.unseen ? "border-gold" : "border-white/60"}`}
            >
              <UserAvatar user={author} size={22} round />
            </span>
            <span
              dir="auto"
              className="absolute inset-x-1.5 bottom-1 truncate text-start text-[11px] font-bold text-white"
            >
              {item.own ? S.storyYours : name}
            </span>
          </Card>
        );
      })}
      {/* A new one per page, so a row still short of the screen's end asks again. */}
      {cursor && <NextPage key={cursor} />}
    </div>
  );
}
