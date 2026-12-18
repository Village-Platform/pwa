import { useLayoutEffect, useRef, useState } from "react";
import { S } from "../../lib/strings";
import LinkifiedText from "../LinkifiedText";

/**
 * Text that folds after four lines (Android `ExpandableText`), with «عرض المزيد» / «عرض أقل» only
 * when it really is longer than that. Links and phone numbers stay tappable.
 */
export default function ExpandableText({ text, className = "" }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const box = useRef(null);

  useLayoutEffect(() => {
    const p = box.current?.firstElementChild;
    if (!p || expanded) return;
    // Arabic glyphs reach a few pixels past the last line box, so only a hidden line (24px) counts.
    const check = () => setOverflows((was) => was || p.scrollHeight - p.clientHeight > 12);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(p);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div ref={box} className={className}>
      <LinkifiedText
        text={text}
        className={`whitespace-pre-line break-words text-[15px] leading-6 text-ink ${expanded ? "" : "line-clamp-4"}`}
      />
      {overflows && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((x) => !x);
          }}
          className="mt-0.5 rounded-md py-1 text-sm font-bold text-muted active:bg-surface2"
        >
          {expanded ? S.showLess : S.showMore}
        </button>
      )}
    </div>
  );
}
