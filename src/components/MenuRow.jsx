import Icon from "./Icon.jsx";

/**
 * One menu row (Android MenuRow): icon, label, an optional trailing value and a chevron. A button, or an
 * external link when `href` is set (`onClick` then only tracks). `danger` paints it red without the chevron (logout).
 */
export default function MenuRow({ icon, label, onClick, href, trailing, danger = false }) {
  const inner = (
    <>
      <Icon name={icon} className={danger ? "text-bad" : "text-brand"} />
      <span className={`flex-1 font-semibold ${danger ? "text-bad" : ""}`}>{label}</span>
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
