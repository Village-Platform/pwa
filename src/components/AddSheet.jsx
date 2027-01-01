import { useEffect, useId, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Icon from "./Icon.jsx";
import { Modal } from "./ui.jsx";
import { useSession } from "../lib/session";
import { showAddStoryEntry } from "../lib/stories/logic";
import { useStories } from "../lib/stories/store";
import { S } from "../lib/strings";
import { isSupporter } from "../lib/supporter";

// "What do you want to add?" (Android AddSheet), opened by the tab bar's + from anywhere: openAddSheet().
let push = () => {};
export const openAddSheet = () => push(true);

/**
 * Each option opens its form. Every form needs an account: the `user` route guard sends a guest to
 * Login first, then on to the form they picked. Everything added here goes to review,
 * except a supporter's firms, posts and listings.
 */
export const ADD_OPTIONS = [
  { to: "/firms/new", icon: "storefront", title: S.addFirm, hint: S.addOptionFirmHint },
  { to: "/articles/new?kind=news", icon: "news", title: S.addOptionNews, hint: S.addOptionNewsHint },
  { to: "/articles/new?kind=deaths", icon: "campaign", title: S.addOptionDeaths, hint: S.addOptionDeathsHint },
  { to: "/market/new", icon: "shoppingBag", title: S.addOptionSell, hint: S.addOptionSellHint },
];

/** Not reviewed, one every 24 hours: offered only when the stories feed says this user can post one. */
const STORY_OPTION = { to: "/stories/new", icon: "addCircle", title: S.addOptionStory, hint: S.addOptionStoryHint };

export default function AddSheetHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    push = () => setOpen(true);
    return () => {
      push = () => {};
    };
  }, []);
  // Moving to another screen closes it (Android addSheetRoute), so a deep link or notification that
  // opens one while it is up does not leave it to pop back later.
  const { pathname } = useLocation();
  const [shownOn, setShownOn] = useState(pathname);
  if (shownOn !== pathname) {
    setShownOn(pathname);
    setOpen(false);
  }
  if (!open) return null;
  return <AddSheet onClose={() => setOpen(false)} />;
}

function AddSheet({ onClose }) {
  const nav = useNavigate();
  const titleId = useId();
  const { user } = useSession();
  const { feed } = useStories();
  const options = showAddStoryEntry(feed, !!user) ? [...ADD_OPTIONS, STORY_OPTION] : ADD_OPTIONS;
  return (
    <Modal sheet labelledBy={titleId} onClose={onClose}>
      <div className="overflow-y-auto px-4 pb-7 space-y-3">
        <div className="flex items-center gap-2 px-1">
          <div className="flex-1 min-w-0 space-y-0.5">
            <h3 id={titleId} className="text-2xl font-black">
              {S.addSheetTitle}
            </h3>
            <p className="text-sm text-muted">
              {isSupporter(user) ? S.supporter.addSheetSubtitle : S.addSheetSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={S.close}
            className="w-12 h-12 shrink-0 rounded-full bg-surface2 grid place-items-center active:opacity-80"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        {options.map((o) => (
          <button
            key={o.to}
            type="button"
            onClick={() => {
              onClose();
              nav(o.to);
            }}
            className="w-full min-h-[68px] flex items-center gap-3.5 p-3 rounded-[14px] bg-surface border border-line text-start active:bg-surface2"
          >
            <span className="w-11 h-11 shrink-0 rounded-[14px] bg-primary/12 text-brand grid place-items-center">
              <Icon name={o.icon} size={24} />
            </span>
            <span className="flex-1 min-w-0 space-y-0.5">
              <span className="block font-bold">{o.title}</span>
              <span className="block text-sm text-muted">{o.hint}</span>
            </span>
            <Icon name="chevron" className="text-muted" />
          </button>
        ))}
      </div>
    </Modal>
  );
}
