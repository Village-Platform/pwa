import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import { useRequireUser } from "../../lib/requireUser";
import { useSession } from "../../lib/session";
import { storyRow } from "../../lib/stories/logic";
import { useSeenStories } from "../../lib/stories/seen";
import { useStories } from "../../lib/stories/store";
import { S } from "../../lib/strings";

const ROW = "flex gap-3 overflow-x-auto no-scrollbar px-4 mt-3.5";

/** True until the first load has ended, so later reloads of a missing feed draw no skeleton. */
function useFirstLoad(loading: boolean) {
  const started = useRef(false);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (loading) started.current = true;
    else if (started.current) setEnded(true);
  }, [loading]);
  return loading && !ended;
}

function Circle({ label, name, onClick, children }: CircleProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? name}
      className="flex w-16 shrink-0 flex-col items-center gap-1"
    >
      {children}
      <span dir="auto" className="w-full truncate text-center text-xs text-ink">
        {name}
      </span>
    </button>
  );
}

interface CircleProps {
  /** The accessible name, when it says more than the name under the circle. */
  label?: string;
  name: string;
  onClick: () => void;
  children: ReactNode;
}

/** The story circles at the top of Home. It follows the feed: nothing to show, no row. */
export default function StoriesRow() {
  const nav = useNavigate();
  const { user } = useSession();
  const requireUser = useRequireUser();
  const { feed, loading } = useStories();
  const seen = useSeenStories();
  const firstLoad = useFirstLoad(loading);

  if (!feed) {
    if (!firstLoad) return null;
    return (
      <div className={ROW} aria-label={S.loading}>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="size-16 shrink-0 animate-pulse rounded-full bg-surface2" />
        ))}
      </div>
    );
  }

  const items = storyRow(feed, user?.id, seen, Date.now());
  if (items.length === 0) return null;

  return (
    <div className={ROW}>
      {items.map((item) => {
        if (item.kind === "add") {
          return (
            <Circle
              key="add"
              name={item.label === "new" ? S.storyNew : S.storyYours}
              onClick={() => requireUser(S.storySignIn, () => nav("/stories/new"))}
            >
              <span className="relative grid size-16 place-items-center">
                {user ? (
                  <UserAvatar user={user} size={56} round />
                ) : (
                  <span className="grid size-14 place-items-center rounded-full bg-surface2 text-muted">
                    <Icon name="person" size={28} />
                  </span>
                )}
                <span className="absolute bottom-0 end-0 grid size-5 place-items-center rounded-full border-2 border-page bg-primary text-onPrimary">
                  <Icon name="plus" size={14} />
                </span>
              </span>
            </Circle>
          );
        }
        const { author } = item.group;
        const name = author.name ?? "";
        return (
          <Circle
            key={author.id}
            label={item.unseen ? S.storyOfNew(name) : S.storyOf(name)}
            name={name}
            onClick={() => nav(`/stories/${author.id}`)}
          >
            <span
              className={`grid size-16 place-items-center rounded-full border-2 ${item.unseen ? "border-gold" : "border-line"}`}
            >
              <UserAvatar user={author} size={56} round />
            </span>
          </Circle>
        );
      })}
    </div>
  );
}
