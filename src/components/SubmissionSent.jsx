import { useId } from "react";
import { useNavigate } from "react-router-dom";
import Icon from "./Icon.jsx";
import { GhostButton, GoldButton } from "./ui.jsx";
import { S } from "../lib/strings";

/**
 * Full screen shown in place of a form once a new firm, post or listing is sent and waits for review
 * (Android `SubmissionSentScreen`), so the user sees what happened instead of a toast. `highlight` is
 * the part of `body` painted gold (the "under review" words). Ways out: `onPrimary` (open what was
 * sent), `onSecondary` (another one, optional), «الرجوع للرئيسية», and ✕ (`onClose`).
 */
export default function SubmissionSent({
  title,
  body,
  highlight = "",
  primaryLabel,
  onPrimary,
  secondaryLabel = "",
  onSecondary = undefined,
  onClose,
}) {
  const nav = useNavigate();
  const titleId = useId();
  const at = highlight ? body.indexOf(highlight) : -1;
  return (
    <section aria-labelledby={titleId} className="min-h-dvh flex flex-col bg-page pt-safe pb-safe">
      <div className="px-1 py-1">
        <button onClick={onClose} className="p-3 rounded-full active:bg-surface2" aria-label={S.close}>
          <Icon name="close" />
        </button>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-5 text-center">
        <div className="w-[88px] h-[88px] rounded-full bg-primary text-onPrimary grid place-items-center">
          <Icon name="check" size={48} />
        </div>
        <h1 id={titleId} className="text-2xl font-extrabold">
          {title}
        </h1>
        <p className="text-muted text-[15px] leading-[27px] whitespace-pre-line">
          {at < 0 ? (
            body
          ) : (
            <>
              {body.slice(0, at)}
              <span className="text-goldInk font-bold">{highlight}</span>
              {body.slice(at + highlight.length)}
            </>
          )}
        </p>
      </div>
      <div className="flex flex-col items-center gap-2.5 px-5 pt-3 pb-5">
        <GoldButton className="w-full" onClick={onPrimary}>
          {primaryLabel}
        </GoldButton>
        {secondaryLabel && (
          <GhostButton className="w-full" onClick={onSecondary}>
            {secondaryLabel}
          </GhostButton>
        )}
        <button
          onClick={() => nav("/", { replace: true })}
          className="flex items-center gap-1.5 h-12 px-4 rounded-xl text-brand font-semibold active:bg-surface2"
        >
          <Icon name="home" size={18} />
          {S.backToHome}
        </button>
      </div>
    </section>
  );
}
