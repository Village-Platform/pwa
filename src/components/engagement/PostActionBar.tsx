import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import type { ReactionKind } from "../../api/types";
import { REACTIONS, reactionOf } from "../../lib/reactions";
import { S } from "../../lib/strings";
import Icon from "../Icon.jsx";

/** How long a press must last to open the reaction picker (Android's long click). */
export const LONG_PRESS_MS = 450;
/** A finger that moves farther than this is scrolling, not pressing. */
const MOVE_SLOP_PX = 10;

/**
 * React, comment and share (Android `PostActionBar`). A tap on react likes, or removes the reaction the
 * user has; a long press or a right click opens the picker of the three reactions. A cell whose
 * callback is missing is left out (share always shows).
 */
export default function PostActionBar({
  myReaction,
  onReact,
  onComment,
  onShare,
}: {
  myReaction?: ReactionKind | null;
  onReact?: (kind: ReactionKind | null) => void;
  onComment?: () => void;
  onShare: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const reactButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  // The click that ends a long press must not also like.
  const suppressClick = useRef(false);

  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancelPress, []);

  useEffect(() => {
    if (!picking) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: Event) => {
      if (!root.current?.querySelector('[role="menu"]')?.contains(e.target as Node)) setPicking(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPicking(false);
      reactButton.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [picking]);

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    cancelPress();
    press.current = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        press.current = null;
        suppressClick.current = true;
        setPicking(true);
      }, LONG_PRESS_MS),
    };
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_SLOP_PX) cancelPress();
  };

  const active = reactionOf(myReaction);
  const shown = active ?? REACTIONS[0];

  return (
    <div ref={root} className="relative">
      <div className="flex px-1.5">
        {onReact && (
          <button
            ref={reactButton}
            type="button"
            aria-haspopup="menu"
            aria-expanded={picking}
            aria-controls={picking ? menuId : undefined}
            aria-pressed={!!active}
            onClick={() => {
              if (suppressClick.current) {
                suppressClick.current = false;
                return;
              }
              onReact(active ? null : "like");
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              cancelPress();
              setPicking(true);
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            style={active ? { color: active.color } : undefined}
            className={`${CELL} select-none [-webkit-touch-callout:none] ${active ? "" : "text-muted"}`}
          >
            <Icon name={active ? active.icon : "thumbUpOutline"} size={20} />
            {shown.label}
          </button>
        )}
        {onComment && (
          <button type="button" onClick={onComment} className={`${CELL} text-muted`}>
            <Icon name="chatBubbleOutline" size={20} />
            {S.comment}
          </button>
        )}
        <button type="button" onClick={onShare} className={`${CELL} text-muted`}>
          <Icon name="shareOutline" size={20} />
          {S.share}
        </button>
      </div>
      {picking && onReact && (
        <div
          id={menuId}
          role="menu"
          aria-label={S.reactLike}
          className="absolute bottom-full start-3 z-30 mb-1 flex gap-1.5 rounded-full border border-line bg-surface p-1.5 shadow-lg"
        >
          {REACTIONS.map((r) => (
            <button
              key={r.key}
              type="button"
              role="menuitem"
              aria-label={r.label}
              title={r.label}
              onClick={() => {
                setPicking(false);
                onReact(r.key);
              }}
              style={{ backgroundColor: r.color }}
              className="grid size-10 place-items-center rounded-full text-white"
            >
              <Icon name={r.icon} size={20} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const CELL = "flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-sm font-bold active:bg-surface2";
