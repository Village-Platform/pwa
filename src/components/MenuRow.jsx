import Icon from "./Icon.jsx";

/**
 * One menu row (Android MenuRow): icon, label, an optional trailing value and a chevron. A button, or an
 * external link when `href` is set (`onClick` then only tracks). `danger` paints it red without the chevron (logout).
 * @param {{ icon: string, label: string, onClick?: () => void, href?: string, trailing?: import("react").ReactNode, danger?: boolean, dot?: string | false }} props
 */
export default function MenuRow({ icon, label, onClick, href, trailing, danger = false, dot = undefined }) {
  const inner = (
    <>
      <Icon name={icon} className={danger ? "text-bad" : "text-brand"} />
      <span className={`flex-1 font-semibold ${danger ? "text-bad" : ""}`}>
        {label}
        {/* Something waits behind the row: `dot` says what, for screen readers. */}
        {dot && (
          <>
            <span aria-hidden="true" className="ms-2 inline-block h-2 w-2 rounded-full bg-bad align-middle" />
            <span className="sr-only">، {dot}</span>
          </>
        )}
      </span>
      {trailing && <span className="text-muted">{trailing}</span>}
      {!danger && <Icon name="chevron" className="text-muted" />}
    </>
  );
  const cls = "w-full flex items-center gap-3 px-3.5 py-3.5 text-start active:bg-surface2";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" onClick={onClick} className={cls}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}
