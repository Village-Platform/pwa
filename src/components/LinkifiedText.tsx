import { useMemo, type ReactNode } from "react";
import { findTextLinks } from "../lib/textLinks";

/**
 * Text people wrote (article bodies, firm descriptions…) with its web links and Egyptian mobile numbers
 * tappable: a link opens in a new tab, a number opens the dialer. Always rendered as text, never as HTML.
 */
export default function LinkifiedText({ text, className }: { text: string; className?: string }) {
  const parts = useMemo(() => {
    const out: ReactNode[] = [];
    let at = 0;
    for (const link of findTextLinks(text)) {
      if (link.start > at) out.push(text.slice(at, link.start));
      const web = !link.target.startsWith("tel:");
      out.push(
        <a
          key={link.start}
          href={link.target}
          {...(web ? { target: "_blank", rel: "noopener noreferrer" } : { dir: "ltr" })}
          className="text-brand underline break-words"
          // A link inside a tappable card must not also open the card.
          onClick={(e) => e.stopPropagation()}
        >
          {text.slice(link.start, link.end)}
        </a>,
      );
      at = link.end;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  }, [text]);

  return (
    <p className={className} dir="auto">
      {parts}
    </p>
  );
}
