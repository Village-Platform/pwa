import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Api } from "../../api/endpoints";
import type { StoriesFeed, Story, StoryGroup } from "../../api/types";
import Icon from "../../components/Icon.jsx";
import { StoryFrame } from "../../components/stories/StoryFrame";
import { toast } from "../../components/Toast.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import UserName from "../../components/UserName";
import { Dialog, Modal } from "../../components/ui.jsx";
import { track } from "../../lib/analytics";
import { backOr } from "../../lib/backOr";
import { relativeTime } from "../../lib/format";
import { prefersReducedMotion } from "../../lib/motion";
import { useSession } from "../../lib/session";
import {
  activeGroups,
  afterRemoval,
  nextPosition,
  positionAfterReload,
  previousPosition,
  startIndex,
  storyDurationMs,
  storyRow,
  tapAction,
  type Position,
} from "../../lib/stories/logic";
import { markSeen, useSeenStories } from "../../lib/stories/seen";
import { loadMoreStories, reloadFresh, removeStoryLocally, useStories } from "../../lib/stories/store";
import { S } from "../../lib/strings";
import { useWideScreen } from "../../lib/useWideScreen";
import { dismissAlpha, lockAxis, shouldDismiss } from "../../lib/viewerGeometry";
import StoryReportSheet from "./StoryReportSheet";
import { useStoryTimer } from "./useStoryTimer";

/** A shorter press that stays put is a tap; a longer one only pauses. */
const TAP_MS = 250;
/** A sideways drag changes author past this share of the frame's width, or when flung. */
const SWIPE_DISTANCE = 0.18;
/** With this many authors left after the current one, the next page is asked for. */
const PREFETCH_AUTHORS = 3;
const SWIPE_VELOCITY = 0.5; // px/ms
/** The release speed is measured over the last moves. */
const VELOCITY_WINDOW_MS = 100;

const ICON_BUTTON = "grid size-10 shrink-0 place-items-center rounded-full active:bg-white/15";
const SIDE_BUTTON = "grid size-12 shrink-0 place-items-center self-center rounded-full bg-white/15 active:bg-white/25";
const MENU_ITEM = "flex h-12 w-full items-center gap-3 rounded-xl px-3 font-semibold active:bg-surface2";

/** What this viewer is showing: its own copy of the groups, taken from `feed`. */
interface View {
  feed: StoriesFeed;
  groups: StoryGroup[];
  pos: Position;
  /** The authors in the Home row's order as it was on opening; newer ones are added at the end. */
  order: number[];
}

type Layer = { name: "menu" | "delete" | "report" };

type Sample = { time: number; x: number; y: number };
type Gesture = { id: number; start: Sample; axis: "x" | "y" | null; trail: Sample[] };

const alive = (story: Story, now: number) => Date.parse(story.expires_at) > now;

function inOrder(groups: StoryGroup[], order: number[]) {
  const rank = (g: StoryGroup) => {
    const at = order.indexOf(g.author.id);
    return at < 0 ? order.length : at;
  };
  return [...groups].sort((a, b) => rank(a) - rank(b));
}

function useDocumentVisible() {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

/**
 * Stories, full screen (`/stories/:authorId`). One URL per author, replaced as it moves, so one Back
 * leaves. The frame's left side goes forward: the app reads right to left.
 */
export default function StoryViewer() {
  const nav = useNavigate();
  const { authorId } = useParams();
  const { user } = useSession();
  const { feed, loading, reload } = useStories();
  const seen = useSeenStories();
  const wide = useWideScreen();
  const visible = useDocumentVisible();
  const [reducedMotion] = useState(prefersReducedMotion);
  const [view, setView] = useState<View | null>(null);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  // A new object each time one opens, so a late answer can tell its own layer from a newer one.
  const [layer, setLayer] = useState<Layer | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** The story whose picture has loaded or failed. */
  const [settled, setSettled] = useState<number | null>(null);
  const [dragY, setDragY] = useState(0);
  /** The account the feed was last asked for, once that load has ended. */
  const [asked, setAsked] = useState<{ user: number | null } | null>(null);
  const left = useRef(false);
  const opened = useRef(false);
  const gesture = useRef<Gesture | null>(null);
  const menuTitle = useId();
  const stage = useRef<HTMLDivElement>(null);
  const hadLayer = useRef(false);

  const group = view?.groups[view.pos.group];
  const story = group?.stories[view!.pos.story];
  const userId = user?.id ?? null;

  /** A feed that did not load. */
  const goHome = () => {
    left.current = true;
    nav("/", { replace: true });
  };
  /** Leaves the viewer: the user closed it, or there is nothing (more) to show. */
  const close = () => {
    if (left.current) return;
    left.current = true;
    backOr(nav);
  };

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The store does not load by itself, and forgets its feed when the account changes.
  useEffect(() => {
    if (feed) return;
    let live = true;
    void reload().then(() => live && setAsked({ user: userId }));
    return () => {
      live = false;
    };
    // Only on arrival and for another account: a failed load leaves for Home instead of retrying.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, reload]);

  useEffect(() => {
    if (!feed && !loading && asked && asked.user === userId) goHome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, loading, asked, userId]);

  // Take the feed in: the author from the URL at first, then the same story in each newer feed.
  useLayoutEffect(() => {
    if (!feed || feed === view?.feed || left.current) return;
    if (view) {
      const groups = inOrder(activeGroups(feed.data, Date.now()), view.order);
      const pos = positionAfterReload(view.groups, groups, view.pos);
      if (!pos) return close();
      const added = groups.map((g) => g.author.id).filter((id) => !view.order.includes(id));
      setView({ feed, groups, pos, order: [...view.order, ...added] });
    } else {
      const groups = storyRow(feed, userId, seen, Date.now()).flatMap((i) => (i.kind === "group" ? [i.group] : []));
      const at = groups.findIndex((g) => g.author.id === Number(authorId));
      if (at < 0) {
        // The author may be further on than the pages read so far; a longer feed comes back here.
        void loadMoreStories().then((grew) => {
          if (!grew && mounted.current) close();
        });
        return;
      }
      const pos = { group: at, story: startIndex(groups[at], seen) };
      setView({ feed, groups, pos, order: groups.map((g) => g.author.id) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, view]);

  const authorsLeft = view ? view.groups.length - 1 - view.pos.group : Infinity;
  useEffect(() => {
    if (authorsLeft < PREFETCH_AUTHORS) void loadMoreStories();
  }, [authorsLeft]);

  const shownAuthor = group?.author.id;
  useEffect(() => {
    if (shownAuthor != null && shownAuthor !== Number(authorId) && !left.current) {
      nav(`/stories/${shownAuthor}`, { replace: true });
    }
  }, [shownAuthor, authorId, nav]);

  useLayoutEffect(() => {
    setSettled(null);
    // The menu, confirm and report sheet belong to the story they were opened on.
    setLayer(null);
  }, [story?.id]);

  // A closed layer hands focus back to the button that opened it, where Space would open it again.
  useEffect(() => {
    if (hadLayer.current && !layer) stage.current?.focus();
    hadLayer.current = !!layer;
  }, [layer]);

  useEffect(() => {
    if (story) markSeen(story.id, story.expires_at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  useEffect(() => {
    if (!group || opened.current) return;
    opened.current = true;
    track("story_opened", { own: group.author.id === userId });
  }, [group, userId]);

  const show = (pos: Position) => view && setView({ ...view, pos });

  /** One story forward or back, over any that have expired meanwhile. */
  const go = (forward: boolean) => {
    if (!view || left.current) return;
    const now = Date.now();
    let at = view.pos;
    let skipped = false;
    for (;;) {
      const to = forward ? nextPosition(view.groups, at) : previousPosition(view.groups, at);
      if (!to) {
        close();
        break;
      }
      if (to.group === at.group && to.story === at.story) break; // the very first one stays
      at = to;
      if (alive(view.groups[at.group].stories[at.story], now)) {
        show(at);
        break;
      }
      skipped = true;
    }
    if (skipped) void reloadFresh();
  };

  /** The next or previous author, at their first unseen story. */
  const goAuthor = (forward: boolean) => {
    if (!view || left.current) return;
    const now = Date.now();
    const step = forward ? 1 : -1;
    for (let at = view.pos.group + step; at >= 0 && at < view.groups.length; at += step) {
      const { stories } = view.groups[at];
      const live = stories.filter((s) => alive(s, now));
      if (live.length === 0) {
        void reloadFresh();
        continue;
      }
      const first = live[startIndex({ ...view.groups[at], stories: live }, seen)];
      return show({ group: at, story: stories.indexOf(first) });
    }
    if (forward) close();
  };

  /** A story that was deleted or is gone: on to the one after it. */
  const drop = (id: number) => {
    if (view && story?.id === id && mounted.current && !left.current) {
      const pos = afterRemoval(view.groups, view.pos, id);
      if (!pos) close();
      else {
        const groups = view.groups
          .map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== id) }))
          .filter((g) => g.stories.length > 0);
        setView({ ...view, groups, pos });
      }
    }
    removeStoryLocally(id);
  };
  // For answers that arrive later: the view may have changed, or the viewer may be gone.
  const latestDrop = useRef(drop);
  latestDrop.current = drop;

  /** Closes the layer a request came from, unless another has opened since. */
  const dismiss = (sender: Layer | null) => setLayer((now) => (now === sender ? null : now));

  const gone = (id: number, sender: Layer | null) => {
    dismiss(sender);
    latestDrop.current(id);
    void reloadFresh();
  };

  const remove = async () => {
    if (!story || deleting) return;
    setDeleting(true);
    const sender = layer;
    try {
      await Api.deleteStory(story.id);
      toast(S.storyDeleted);
      latestDrop.current(story.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) gone(story.id, sender);
      else toast(e instanceof ApiError && e.message ? e.message : S.genericError);
    } finally {
      setDeleting(false);
      dismiss(sender);
    }
  };

  // One value from all the reasons to stop.
  const playing =
    !!story && !paused && !held && !layer && visible && !reducedMotion && (!story.image_url || settled === story.id);
  const progress = useStoryTimer({
    durationMs: story ? storyDurationMs(story) : 0,
    playing,
    key: story?.id ?? 0,
    onDone: () => go(true),
  });

  const togglePause = () => !reducedMotion && setPaused((on) => !on);

  // On window: an open dialog's Escape stops at the document, so it closes only that layer.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    if (layer || e.altKey || e.ctrlKey || e.metaKey) return;
    const actions: Record<string, () => void> = {
      Escape: close,
      ArrowLeft: () => go(true),
      ArrowRight: () => go(false),
      ArrowDown: () => goAuthor(true),
      ArrowUp: () => goAuthor(false),
      " ": togglePause,
    };
    // Space on a focused button presses that button.
    if (e.key === " " && (e.repeat || (e.target as Element).closest?.("button, a"))) return;
    if (!actions[e.key]) return;
    e.preventDefault();
    actions[e.key]();
  };
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const sample = (e: ReactPointerEvent): Sample => ({ time: e.timeStamp, x: e.clientX, y: e.clientY });
  const endGesture = () => {
    gesture.current = null;
    setHeld(false);
  };
  /** The press ended without closing: the page goes back into place. */
  const release = () => {
    endGesture();
    setDragY(0);
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (gesture.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const start = sample(e);
    gesture.current = { id: e.pointerId, start, axis: null, trail: [start] };
    setHeld(true);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const at = sample(e);
    g.trail = [...g.trail.filter((s) => at.time - s.time <= VELOCITY_WINDOW_MS), at];
    g.axis ??= lockAxis(at.x - g.start.x, at.y - g.start.y);
    if (g.axis === "y") setDragY(Math.max(0, at.y - g.start.y));
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    endGesture();
    const at = sample(e);
    const box = e.currentTarget.getBoundingClientRect();
    const dx = at.x - g.start.x;
    const dy = at.y - g.start.y;
    const from = g.trail.find((s) => at.time - s.time <= VELOCITY_WINDOW_MS) ?? at;
    const ms = at.time - from.time;
    const velocity = ms > 0 ? { x: (at.x - from.x) / ms, y: (at.y - from.y) / ms } : { x: 0, y: 0 };
    // Closing takes a moment: the page stays where it was dragged to instead of springing back.
    if (g.axis === "y" && dy > 0 && shouldDismiss(dy, velocity.y, box.height)) return close();
    setDragY(0);
    if (!g.axis) {
      if (at.time - g.start.time >= TAP_MS) return;
      const action = tapAction(at.x - box.left, box.width);
      if (action !== "none") go(action === "next");
    } else if (g.axis === "x") {
      const flung = Math.abs(velocity.x) > SWIPE_VELOCITY && Math.sign(velocity.x) === Math.sign(dx);
      // As the photo viewer pages: the finger moving right brings the next one, from the left.
      if (flung || Math.abs(dx) > SWIPE_DISTANCE * box.width) goAuthor(dx > 0);
    }
  };

  const canDelete = !!story?.can?.destroy;
  const canReport = !!story?.can?.report;
  const name = group?.author.name ?? "";
  const playLabel = paused || reducedMotion ? S.storyPlay : S.storyPause;

  return (
    <div className="fixed inset-0 z-40">
      <div
        className="flex size-full flex-col bg-black pt-safe pb-safe text-white select-none"
        style={dragY ? { transform: `translateY(${dragY}px)`, opacity: dismissAlpha(dragY, window.innerHeight) } : {}}
      >
        {!story || !group ? (
          <div className="relative grid flex-1 place-items-center">
            <button
              type="button"
              onClick={close}
              aria-label={S.storyClose}
              className={`absolute start-2 top-2 ${ICON_BUTTON}`}
            >
              <Icon name="close" />
            </button>
            <div
              role="status"
              aria-label={S.loading}
              className="size-8 animate-spin rounded-full border-[3px] border-white border-t-transparent"
            />
          </div>
        ) : (
          // A size container: the frame is the largest 9:16 box that leaves room for the bar above it.
          <div className="flex min-h-0 flex-1 items-center justify-center gap-4 [container-type:size]">
            <button
              type="button"
              onClick={() => go(false)}
              aria-label={S.storyPrevious}
              className={wide ? SIDE_BUTTON : "sr-only"}
            >
              <Icon name="chevronBack" />
            </button>
            <div
              className={wide ? "w-[min(100cqw-10rem,(100cqh-4rem)*9/16,420px)]" : "w-[min(100cqw,(100cqh-4rem)*9/16)]"}
            >
              <div className="h-16 px-2">
                <div className="flex gap-1 pt-1.5">
                  {group.stories.map((s, i) => (
                    <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
                      <div
                        data-testid="story-progress"
                        className="h-full bg-white"
                        style={{
                          width: `${i < view!.pos.story ? 100 : i > view!.pos.story ? 0 : reducedMotion ? 100 : progress * 100}%`,
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex h-[52px] items-center gap-1">
                  <button
                    type="button"
                    onClick={() => nav(`/users/${group.author.id}`)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-start"
                  >
                    <UserAvatar user={group.author} size={36} round />
                    <span className="min-w-0">
                      {/* The dark theme's colours: the bar is black in both themes. */}
                      <span className="dark block">
                        <UserName user={group.author} className="text-sm font-bold" />
                      </span>
                      <span className="block text-xs text-white/70">{relativeTime(story.created_at)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={togglePause}
                    aria-label={playLabel}
                    aria-disabled={reducedMotion || undefined}
                    className={ICON_BUTTON}
                  >
                    <Icon name={playLabel === S.storyPlay ? "playArrow" : "pause"} />
                  </button>
                  {(canDelete || canReport) && (
                    <button
                      type="button"
                      onClick={() => setLayer({ name: "menu" })}
                      aria-label={S.more}
                      className={ICON_BUTTON}
                    >
                      <Icon name="moreVert" />
                    </button>
                  )}
                  <button type="button" onClick={close} aria-label={S.storyClose} className={ICON_BUTTON}>
                    <Icon name="close" />
                  </button>
                </div>
              </div>
              <div
                ref={stage}
                tabIndex={-1}
                data-testid="story-stage"
                className="outline-hidden touch-none [-webkit-touch-callout:none]"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={release}
                onLostPointerCapture={() => gesture.current && release()}
                onContextMenu={(e) => e.preventDefault()}
              >
                <StoryFrame
                  key={story.id}
                  text={story.text}
                  background={story.background}
                  image={story.image_url}
                  className="w-full"
                  onImageSettled={() => setSettled(story.id)}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => go(true)}
              aria-label={S.storyNext}
              className={wide ? SIDE_BUTTON : "sr-only"}
            >
              <Icon name="chevron" />
            </button>
          </div>
        )}
      </div>

      {/* Outside the white-on-black page, so the sheets keep the theme's colours. */}
      {story && layer?.name === "menu" && (
        <Modal sheet labelledBy={menuTitle} onClose={() => setLayer(null)}>
          <h2 id={menuTitle} className="sr-only">
            {S.storyOf(name)}
          </h2>
          <div className="px-3 pb-4">
            {canDelete && (
              <button type="button" onClick={() => setLayer({ name: "delete" })} className={`${MENU_ITEM} text-bad`}>
                <Icon name="deleteForever" />
                {S.storyDelete}
              </button>
            )}
            {canReport && (
              <button type="button" onClick={() => setLayer({ name: "report" })} className={MENU_ITEM}>
                <Icon name="flag" />
                {S.storyReport}
              </button>
            )}
          </div>
        </Modal>
      )}
      {story && layer?.name === "delete" && (
        <Dialog
          title={S.storyDeleteTitle}
          // Who may post now (a super admin always may) has no wait to be warned about.
          body={feed?.meta.can_post ? S.storyDeleteBodyNoWait : S.storyDeleteBody}
          confirm={S.delete}
          danger
          busy={deleting}
          onConfirm={remove}
          onCancel={() => setLayer(null)}
        />
      )}
      {story && layer?.name === "report" && (
        <StoryReportSheet
          key={story.id}
          storyId={story.id}
          onClose={() => dismiss(layer)}
          onGone={() => gone(story.id, layer)}
        />
      )}
    </div>
  );
}
