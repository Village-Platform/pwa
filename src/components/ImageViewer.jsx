import { useEffect, useRef, useState } from "react";
import { assetUrl } from "../api/client";
import { S } from "../lib/strings";
import { useModal } from "../lib/useModal";
import Icon from "./Icon.jsx";

/**
 * Full-screen pictures on black (Android SingleImageViewer / the marketplace photo viewer): swipe
 * between them, pinch to zoom with the browser's own zoom, Escape or ✕ closes, ← / → on a keyboard.
 * `urls` may be relative to the API host.
 */
export default function ImageViewer({ urls, start = 0, onClose }) {
  const ref = useModal(onClose);
  const pager = useRef(null);
  const [index, setIndex] = useState(start);
  const n = urls.length;

  useEffect(() => {
    pager.current?.children[start]?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [start]);

  // Physical arrows, whatever the direction: each moves the pager one page that way.
  const onKeyDown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const el = pager.current;
    if (!el) return;
    e.preventDefault();
    el.scrollBy?.({ left: e.key === "ArrowLeft" ? -el.clientWidth : el.clientWidth, behavior: "smooth" });
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={S.viewPhoto}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-50 bg-black text-white flex flex-col outline-hidden"
    >
      <div className="flex items-center gap-2 px-2 pt-safe h-14 shrink-0">
        <button type="button" onClick={onClose} aria-label={S.close} className="size-12 grid place-items-center">
          <Icon name="close" />
        </button>
        {n > 1 && <span className="text-sm">{S.imageCounter(index + 1, n)}</span>}
      </div>
      <div
        ref={pager}
        className="flex-1 min-h-0 flex overflow-x-auto snap-x snap-mandatory"
        style={{ touchAction: "pan-x pinch-zoom", scrollbarWidth: "none" }}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth) setIndex(Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
        }}
      >
        {urls.map((u, i) => (
          <div key={`${i}-${u}`} className="w-full h-full shrink-0 snap-center grid place-items-center">
            <img src={assetUrl(u) ?? undefined} alt="" className="max-w-full max-h-full object-contain" />
          </div>
        ))}
      </div>
    </div>
  );
}
