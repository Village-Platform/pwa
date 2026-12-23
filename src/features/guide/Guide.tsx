import { useRef, useState, type TouchEvent } from "react";
import { useNavigate } from "react-router-dom";
import { IosInstall, isStandalone } from "../../components/InstallBanner.jsx";
import { GoldButton } from "../../components/ui.jsx";
import { track } from "../../lib/analytics";
import { backOr } from "../../lib/backOr";
import { arabicNumber } from "../../lib/format";
import { useFoodFlags } from "../../lib/food/flags";
import { guideIndex, guidePages, markGuideSeen, needsInstallPage, type GuidePageId } from "../../lib/guide";
import { iosBrowser } from "../../lib/install";
import { S } from "../../lib/strings";
import { useModal } from "../../lib/useModal";
import GuideArt from "./GuideArt";

const SWIPE_PX = 50;

/**
 * «دليل الاستخدام» (Android GuideScreen): a few pages with one picture and one sentence each. App.jsx shows
 * it once at a normal start; /guide opens it again. Finishing and skipping both count as seen.
 */
export default function Guide({ source, onDone }: { source: "start" | "settings"; onDone: () => void }) {
  const food = useFoodFlags().tab === true;
  const pages = guidePages({ food, install: needsInstallPage(navigator.userAgent, isStandalone()) });
  const [current, setCurrent] = useState<GuidePageId>("firms");
  const index = guideIndex(pages, current);
  const page = pages[index];
  const last = index === pages.length - 1;
  const closed = useRef(false);

  const close = (result: "finished" | "skipped") => {
    if (closed.current) return; // a double tap is one answer
    closed.current = true;
    markGuideSeen();
    track("guide_closed", { result, page, source });
    onDone();
  };
  const go = (to: number) => pages[to] && setCurrent(pages[to]);
  const next = () => (last ? close("finished") : go(index + 1));

  const panel = useModal(() => close("skipped"));
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchEnd = (e: TouchEvent) => {
    const from = touch.current;
    touch.current = null;
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from.x;
    const dy = e.changedTouches[0].clientY - from.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return;
    // Right to left: the next page comes in from the left, so the finger moves right.
    go(dx > 0 ? index + 1 : index - 1);
  };

  return (
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={S.guideTitle}
      tabIndex={-1}
      className="fixed inset-0 z-50 bg-page outline-none"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(index + 1);
        if (e.key === "ArrowRight") go(index - 1);
      }}
      onTouchStart={(e) => {
        touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      }}
      onTouchEnd={onTouchEnd}
    >
      <div className="h-full max-w-xl mx-auto flex flex-col pt-safe pb-safe">
        <div className="flex justify-end px-3 pt-2">
          <button
            type="button"
            onClick={() => close("skipped")}
            className="min-h-12 px-4 rounded-xl font-bold text-muted active:bg-surface2"
          >
            {S.guideSkip}
          </button>
        </div>
        {/* key: a new page starts at its top. It scrolls when large text does not fit. */}
        <div key={page} className="flex-1 min-h-0 overflow-y-auto px-6">
          <div className="min-h-full flex flex-col justify-center gap-8 py-4">
            {page === "install" ? (
              <div className="rounded-3xl bg-surface border border-line p-5">
                <IosInstall
                  browser={iosBrowser(navigator.userAgent)}
                  url={location.origin + import.meta.env.BASE_URL}
                />
              </div>
            ) : (
              <GuideArt page={page} />
            )}
            <h2 className="text-2xl font-black text-center text-balance leading-relaxed">{S.guidePages[page]}</h2>
          </div>
        </div>
        <div className="px-6 pt-3 pb-5 space-y-5">
          <div aria-hidden="true" className="flex justify-center gap-2">
            {pages.map((p, i) => (
              <span
                key={p}
                className={`h-2 rounded-full transition-[width] motion-reduce:transition-none ${i === index ? "w-6 bg-primary" : "w-2 bg-line"}`}
              />
            ))}
          </div>
          {/* Focus stays on the button while the page changes, so say what is on it now. */}
          <p className="sr-only" role="status">
            {`${S.guidePageOf(arabicNumber(index + 1), arabicNumber(pages.length))}. ${S.guidePages[page]}`}
          </p>
          <GoldButton type="button" className="w-full" onClick={next}>
            {last ? S.startNow : S.guideNext}
          </GoldButton>
        </div>
      </div>
    </div>
  );
}

/** /guide, opened from the settings. */
export function GuidePage() {
  const nav = useNavigate();
  return <Guide source="settings" onDone={() => backOr(nav)} />;
}
