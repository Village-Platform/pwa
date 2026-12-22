import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { assetUrl } from "../api/client";
import { prefersReducedMotion } from "../lib/motion";
import { S } from "../lib/strings";
import { useBackToClose } from "../lib/useBackToClose";
import { useModal } from "../lib/useModal";
import {
  atHorizontalEdge,
  clampPan,
  dismissAlpha,
  doubleTap,
  fittedSize,
  isZoomed,
  lockAxis,
  pageDrag,
  shouldDismiss,
  zoomAround,
  type Point,
} from "../lib/viewerGeometry";
import Icon from "./Icon.jsx";

const SETTLE_MS = 180;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 40;
/** A release turns the page past this much of the width, or on a fling. */
const PAGE_DISTANCE = 0.25;
const PAGE_VELOCITY = 0.5; // px/ms
/** Only the end of a drag counts for its speed: a finger that rested before lifting is not a fling. */
const VELOCITY_WINDOW_MS = 100;
const WHEEL_LINE_PX = 16;

const CENTRED: Point = { x: 0, y: 0 };

type Move = "page" | "dismiss" | "pan" | "pinch";

type View = {
  index: number;
  zoom: number;
  pan: Point;
  /** How far the finger has pulled the row of photos sideways, and the photo up or down. */
  dragX: number;
  dragY: number;
  backdrop: number;
  /** What follows the fingers right now; everything else animates to its place. */
  active: Move | null;
  /** The closing animation is running. */
  leaving: boolean;
};

const AT_REST = { active: null, dragX: 0, dragY: 0, backdrop: 1 } as const;

type Sample = { time: number; at: Point };
type Drag = {
  /** "undecided" until the finger has moved enough to tell; "ignored" is a finger left from a pinch. */
  kind: "undecided" | "ignored" | "page" | "dismiss" | "pan";
  origin: Point;
  startPan: Point;
  secondTap: boolean;
  /** Set when the axis locks: the way a page drag started (1 right, -1 left). */
  side: number;
  trail: Sample[];
};
type Pinch = { kind: "pinch"; centre: Point; distance: number };

const pointOf = (e: { clientX: number; clientY: number }): Point => ({ x: e.clientX, y: e.clientY });

function pinchOf(pointers: Map<number, Point>): Pinch {
  const [a, b] = [...pointers.values()];
  return {
    kind: "pinch",
    centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

const recent = (trail: Sample[], now: number) => trail.filter((s) => now - s.time <= VELOCITY_WINDOW_MS);

/** Speed at the moment of release, in px/ms. */
function releaseVelocity(trail: Sample[], now: number, at: Point): Point {
  const from = recent(trail, now)[0];
  const elapsed = from ? now - from.time : 0;
  if (elapsed <= 0) return CENTRED;
  return { x: (at.x - from.at.x) / elapsed, y: (at.y - from.at.y) / elapsed };
}

type Props = {
  /** May be relative to the API host. */
  urls: string[];
  start?: number;
  onClose: () => void;
};

/**
 * Full-screen pictures on black, the same gestures as Android's viewer: swipe sideways between them,
 * up or down to close; pinch or double-tap to zoom, then drag to look around; a tap hides the controls.
 * Escape, ✕ and the phone's back button close it too (it adds a history entry while open), and ← / →
 * page on a keyboard.
 */
export default function ImageViewer({ urls, start = 0, onClose }: Props) {
  const n = urls.length;
  const goBack = useBackToClose("imageViewer", onClose);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const close = () => {
    clearTimeout(leaveTimer.current);
    goBack();
  };
  const dialog = useModal(close);
  const stage = useRef<HTMLDivElement>(null);
  const images = useRef<(HTMLImageElement | null)[]>([]);

  const [reducedMotion] = useState(prefersReducedMotion);
  const [controls, setControls] = useState(true);
  const [view, setView] = useState<View>(() => ({
    ...AT_REST,
    index: Math.max(0, Math.min(start, n - 1)),
    zoom: 1,
    pan: CENTRED,
    leaving: false,
  }));
  // Several pointer events can arrive between two renders: gestures read and write this one.
  const live = useRef(view);
  const show = useCallback((change: Partial<View>) => {
    live.current = { ...live.current, ...change };
    setView(live.current);
  }, []);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Drag | Pinch | null>(null);
  const lastTap = useRef<Sample | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const measure = useCallback(() => {
    const box = stage.current?.getBoundingClientRect();
    const image = images.current[live.current.index];
    const container = { width: box?.width ?? 0, height: box?.height ?? 0 };
    return {
      container,
      fitted: fittedSize(container, { width: image?.naturalWidth ?? 0, height: image?.naturalHeight ?? 0 }),
      inStage: (p: Point): Point => ({ x: p.x - (box?.left ?? 0), y: p.y - (box?.top ?? 0) }),
    };
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(leaveTimer.current);
      clearTimeout(tapTimer.current);
    };
  }, []);

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    // The whole dialog, so that the close button is covered too.
    const el = dialog.current;
    if (!el) return;
    // A trackpad pinch arrives as ctrl + wheel. React's own wheel listener is passive, so it could not
    // stop the browser from zooming the page.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const { zoom, pan, leaving } = live.current;
      if (leaving) return;
      const { container, fitted, inStage } = measure();
      const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * WHEEL_LINE_PX : e.deltaY;
      const factor = Math.exp(-pixels / 100);
      show({ active: "pinch", ...zoomAround(zoom, pan, factor, inStage(pointOf(e)), container, fitted) });
    };
    // Turning the phone moves the photo's edges.
    const onResize = () => {
      const { container, fitted } = measure();
      show({ pan: clampPan(live.current.pan, live.current.zoom, container, fitted) });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    addEventListener("resize", onResize);
    return () => {
      el.removeEventListener("wheel", onWheel);
      removeEventListener("resize", onResize);
    };
  }, [dialog, measure, show]);

  /** The page one step to that side (1 = the finger moves right). Right to left: the next is on the left. */
  const neighbour = (direction: number): number | null => {
    const target = live.current.index + Math.sign(direction);
    return target >= 0 && target < n ? target : null;
  };

  const goTo = (index: number) => show({ ...AT_REST, index, zoom: 1, pan: CENTRED });

  const leave = (direction: number, height: number) => {
    show({ ...AT_REST, leaving: true, dragY: direction * height, backdrop: 0 });
    if (reducedMotion) close();
    else leaveTimer.current = setTimeout(close, SETTLE_MS);
  };

  const onTap = (at: Point, time: number, second: boolean) => {
    if (second) {
      const { container, fitted, inStage } = measure();
      show({ active: null, ...doubleTap(live.current.zoom, live.current.pan, inStage(at), container, fitted) });
      return;
    }
    lastTap.current = { time, at };
    // Wait: it may be the first half of a double tap.
    tapTimer.current = setTimeout(() => setControls((on) => !on), DOUBLE_TAP_MS);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (live.current.leaving || pointers.current.size >= 2) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = pointOf(e);
    pointers.current.set(e.pointerId, at);
    const tap = lastTap.current;
    lastTap.current = null;
    if (pointers.current.size === 2) {
      clearTimeout(tapTimer.current);
      gesture.current = pinchOf(pointers.current);
      show({ ...AT_REST, active: "pinch" });
      return;
    }
    const secondTap =
      !!tap && e.timeStamp - tap.time < DOUBLE_TAP_MS && Math.hypot(at.x - tap.at.x, at.y - tap.at.y) < DOUBLE_TAP_PX;
    if (secondTap) clearTimeout(tapTimer.current);
    gesture.current = {
      kind: "undecided",
      origin: at,
      startPan: live.current.pan,
      secondTap,
      side: 0,
      trail: [{ time: e.timeStamp, at }],
    };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    const at = pointOf(e);
    pointers.current.set(e.pointerId, at);
    const { zoom, pan } = live.current;
    const { container, fitted, inStage } = measure();

    if (g.kind === "pinch") {
      const next = pinchOf(pointers.current);
      const moved = { x: pan.x + next.centre.x - g.centre.x, y: pan.y + next.centre.y - g.centre.y };
      const factor = next.distance / g.distance;
      gesture.current = next;
      show(zoomAround(zoom, moved, factor, inStage(next.centre), container, fitted));
      return;
    }

    g.trail = [...recent(g.trail, e.timeStamp), { time: e.timeStamp, at }];
    const dx = at.x - g.origin.x;
    const dy = at.y - g.origin.y;
    if (g.kind === "undecided") {
      const axis = lockAxis(dx, dy);
      if (!axis) return;
      clearTimeout(tapTimer.current);
      g.side = Math.sign(dx);
      if (!isZoomed(zoom)) g.kind = axis === "x" ? "page" : "dismiss";
      else {
        const pages = axis === "x" && neighbour(dx) != null && atHorizontalEdge(pan, dx, zoom, container, fitted);
        g.kind = pages ? "page" : "pan";
      }
    }
    // With no photo on that side the row gives a little, then springs back.
    if (g.kind === "page") {
      const along = pageDrag(dx, g.side);
      show({ active: "page", dragX: neighbour(g.side) == null ? along / 3 : along });
    } else if (g.kind === "dismiss")
      show({ active: "dismiss", dragY: dy, backdrop: dismissAlpha(dy, container.height) });
    else if (g.kind === "pan") {
      const wanted = { x: g.startPan.x + dx, y: g.startPan.y + dy };
      show({ active: "pan", pan: clampPan(wanted, zoom, container, fitted) });
    }
  };

  /** One finger of a pinch is gone: the other may go on moving a zoomed photo, but starts nothing else. */
  const endPinch = (time: number) => {
    const [at] = pointers.current.values();
    const { zoom, pan } = live.current;
    gesture.current = {
      kind: isZoomed(zoom) ? "pan" : "ignored",
      origin: at,
      startPan: pan,
      secondTap: false,
      side: 0,
      trail: [{ time, at }],
    };
    show(AT_REST);
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!pointers.current.delete(e.pointerId) || !g) return;
    if (g.kind === "pinch") {
      endPinch(e.timeStamp);
      return;
    }
    gesture.current = null;
    const at = pointOf(e);
    if (g.kind === "undecided") {
      onTap(at, e.timeStamp, g.secondTap);
      return;
    }
    const velocity = releaseVelocity(g.trail, e.timeStamp, at);
    const { width, height } = measure().container;
    if (g.kind === "page") {
      const dx = pageDrag(at.x - g.origin.x, g.side);
      const target = neighbour(g.side);
      const flung = Math.abs(velocity.x) > PAGE_VELOCITY && Math.sign(velocity.x) === Math.sign(dx);
      if (target != null && (flung || Math.abs(dx) > PAGE_DISTANCE * width)) {
        goTo(target);
        return;
      }
    }
    if (g.kind === "dismiss") {
      const dy = at.y - g.origin.y;
      if (shouldDismiss(dy, velocity.y, height)) {
        leave(Math.sign(dy), height);
        return;
      }
    }
    show(AT_REST);
  };

  // The system took the pointer over (or its capture was lost): nothing was decided, so all goes back.
  const onPointerCancel = (e: ReactPointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (gesture.current?.kind === "pinch") {
      endPinch(e.timeStamp);
      return;
    }
    gesture.current = null;
    show(AT_REST);
  };

  // Physical arrows: ← shows the photo on the left, which is the next one.
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const target = neighbour(e.key === "ArrowLeft" ? 1 : -1);
    if (target != null && !live.current.leaving) goTo(target);
  };

  const settle = (property: string, following = false) =>
    reducedMotion || following ? "none" : `${property} ${SETTLE_MS}ms ease-out`;
  const { index, zoom, pan, dragX, dragY, backdrop, active, leaving } = view;

  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={S.viewPhoto}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      // Events cross the portal to the React ancestors: a PullToRefresh there must not take these.
      onTouchStart={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 touch-none text-white outline-hidden select-none"
    >
      <div
        className="absolute inset-0 bg-black"
        style={{ opacity: backdrop, transition: settle("opacity", active === "dismiss") }}
      />
      <div
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
        className="absolute inset-0 overflow-hidden touch-none overscroll-contain"
      >
        <div
          className="h-full"
          style={{
            transform: `translateY(${dragY}px)`,
            transition: settle("transform", active === "dismiss"),
          }}
        >
          <div
            dir="rtl"
            className="flex h-full"
            style={{
              transform: `translateX(calc(${index * 100}% + ${dragX}px))`,
              transition: settle("transform", active === "page"),
            }}
          >
            {urls.map((u, i) => (
              <div key={`${i}-${u}`} className="h-full w-full shrink-0 overflow-hidden">
                <img
                  ref={(el) => {
                    images.current[i] = el;
                  }}
                  src={assetUrl(u) ?? undefined}
                  alt=""
                  draggable={false}
                  className="h-full w-full object-contain"
                  style={{
                    transform:
                      i === index ? `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` : "translate(0px, 0px) scale(1)",
                    transition: settle("transform", active === "pan" || active === "pinch"),
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Hidden controls stay in the accessibility tree, and show again when the keyboard reaches them. */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-linear-to-b from-black/60 to-transparent px-2 pb-4 pt-safe has-focus-visible:opacity-100 ${
          controls && !leaving ? "" : "opacity-0"
        }`}
        style={{ transition: settle("opacity") }}
      >
        <button
          type="button"
          onClick={close}
          aria-label={S.close}
          className={`grid size-12 place-items-center ${controls ? "pointer-events-auto" : ""}`}
        >
          <Icon name="close" />
        </button>
        {n > 1 && <span className="text-sm">{S.imageCounter(index + 1, n)}</span>}
      </div>
    </div>,
    document.body,
  );
}
