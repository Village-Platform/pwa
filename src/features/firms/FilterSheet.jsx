import { useId, useState } from "react";
import { S } from "../../lib/strings";
import { useModal } from "../../lib/useModal";
import { GoldButton, IconTile } from "../../components/ui.jsx";

/**
 * Explore's filter (Android ExploreFilterSheet): a bottom sheet with a checklist of categories.
 * The picks are local until «عرض النتايج» applies them; closing the sheet any other way discards them.
 */
export default function FilterSheet({ categories, selected, onApply, onClose }) {
  const [picked, setPicked] = useState(() => new Set(selected));
  const ref = useModal(onClose);
  const titleId = useId();
  const toggle = (id) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-lg rounded-t-3xl bg-surface px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h3 id={titleId} className="text-lg font-bold">
            {S.exploreFilters}
          </h3>
          <button
            type="button"
            disabled={picked.size === 0}
            onClick={() => setPicked(new Set())}
            className="h-9 px-3 rounded-full font-bold text-brand disabled:text-muted disabled:opacity-60"
          >
            {S.exploreFiltersClear}
          </button>
        </div>
        <p className="text-sm font-bold text-muted mt-3 mb-2">{S.exploreFilterCategories}</p>
        <ul className="max-h-[420px] overflow-y-auto -mx-2">
          {categories.map((c) => (
            <li key={c.id}>
              <label className="flex items-center gap-3 px-2 py-2 rounded-xl active:bg-surface2 cursor-pointer">
                <IconTile url={c.icon_url} size={32} />
                <span className="flex-1 min-w-0 truncate font-semibold">{c.name}</span>
                <input
                  type="checkbox"
                  checked={picked.has(c.id)}
                  onChange={() => toggle(c.id)}
                  className="w-5 h-5 accent-primary"
                />
              </label>
            </li>
          ))}
        </ul>
        <GoldButton className="w-full mt-4" onClick={() => onApply([...picked])}>
          {S.exploreFiltersApply}
        </GoldButton>
      </div>
    </div>
  );
}
