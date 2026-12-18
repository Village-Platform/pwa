import Icon from "./Icon.jsx";

/** A count over its label in a profile's stats card; a button that picks its tab when `onClick` is set. */
export function ProfileStat({ count, label, onClick }) {
  const body = (
    <>
      <span className="block text-xl font-extrabold">{count}</span>
      <span className="block text-xs text-muted">{label}</span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="flex-1 text-center rounded-lg py-0.5 active:bg-surface2">
      {body}
    </button>
  ) : (
    <div className="flex-1 text-center">{body}</div>
  );
}

/** A profile tab: icon + label with a 3px green underline when selected. */
export function ProfileTab({ on, icon, label, onSelect }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onSelect}
      className={`flex-1 flex flex-col items-center pt-2.5 rounded-t-lg font-bold text-sm ${on ? "text-brand" : "text-muted"}`}
    >
      <span className="flex items-center gap-1.5">
        <Icon name={icon} size={18} />
        {label}
      </span>
      <span className={`mt-2 h-[3px] w-full rounded-full ${on ? "bg-primary" : "bg-transparent"}`} />
    </button>
  );
}
