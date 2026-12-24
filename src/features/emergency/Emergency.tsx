import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { toast } from "../../components/Toast.jsx";
import { FilterChipsRow, MessageBox, ScreenTitle, SearchPill, SurfaceCard } from "../../components/ui.jsx";
import { categoriesFor, homeShortcuts, type EmergencyContact } from "./directory";
import EmergencyIcon from "./EmergencyIcon";
import { refreshEmergency, useEmergencyDirectory } from "./store";

// Android's EmergencyContactsScreen (#71, #89): urgent tiles, a pinned search with filter chips, and
// the sections, every number one tap from the dialer (tel: opens it; nothing calls directly).

/**
 * Long press (Android Chrome) or right click copies the number. iOS Safari fires no contextmenu on
 * touch, but its own long-press menu on a tel: link already offers Copy, so it is left alone.
 */
function copyOnContextMenu(number: string) {
  return (e: MouseEvent) => {
    if (!navigator.clipboard) return; // no clipboard: keep the browser's own menu
    e.preventDefault();
    navigator.clipboard.writeText(number).then(
      () => toast(S.copied),
      () => {},
    );
  };
}

export default function Emergency() {
  const dir = useEmergencyDirectory();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const filterParam = params.get("filter");
  // A filter the server no longer sends falls back to «الكل».
  const filter = filterParam && dir.filters.some((f) => f.key === filterParam) ? filterParam : null;

  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  useEffect(() => {
    refreshEmergency();
  }, []);

  const searching = q.trim() !== "";
  const shortcuts = useMemo(() => (searching ? [] : homeShortcuts(dir)), [dir, searching]);
  // The urgent tiles' numbers are not repeated in the sections below them.
  const sections = useMemo(
    () => categoriesFor(dir, filter, q, new Set(shortcuts.map((c) => c.id))),
    [dir, filter, q, shortcuts],
  );

  // Changing the filter or the search brings the first result just under the pinned bar, but only
  // when the list is scrolled past it (otherwise the page stays where it is).
  const anchor = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const barTop = () => (bar.current ? parseFloat(getComputedStyle(bar.current).top) || 0 : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!anchor.current) return;
    const target = anchor.current.getBoundingClientRect().top + window.scrollY - barTop();
    if (window.scrollY > target) window.scrollTo({ top: target });
  }, [filter, q]);

  // ?section=<key> opens the screen at that section, under the bar (Android's initialCategory).
  const section = params.get("section");
  useEffect(() => {
    if (!section) return;
    // After the shell's own scroll-to-top for a new screen.
    const id = requestAnimationFrame(() => {
      const el = document.getElementById(`section-${section}`);
      if (!el || !bar.current) return;
      const offset = barTop() + bar.current.offsetHeight;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset });
    });
    return () => cancelAnimationFrame(id);
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chips = [{ value: null, label: S.all }, ...dir.filters.map((f) => ({ value: f.key, label: f.label }))];

  return (
    <div className="pb-6">
      <ScreenTitle title={S.emergencyTitle} subtitle={S.emergencySubtitle} />

      {shortcuts.length > 0 && (
        <div className="grid grid-flow-col auto-cols-fr gap-2.5 px-4 pt-2">
          {shortcuts.map((c) => (
            <UrgentTile key={c.id} contact={c} />
          ))}
        </div>
      )}

      <div ref={anchor} />
      <div ref={bar} className="sticky z-10 bg-page pt-1.5 top-[calc(68px+env(safe-area-inset-top))]">
        <div className="px-4">
          <SearchPill
            value={q}
            onChange={(v: string) => setParam("q", v)}
            placeholder={S.emergencySearchHint}
            aria-label={S.emergencySearchLabel}
          />
        </div>
        {dir.filters.length > 0 ? (
          <FilterChipsRow items={chips} selected={filter} onSelect={(v: string | null) => setParam("filter", v)} />
        ) : (
          <div className="h-1.5" />
        )}
      </div>

      {sections.length === 0 ? (
        <MessageBox text={S.emergencyNoResults} />
      ) : (
        <div className="px-4 space-y-4 pt-2">
          {sections.map((cat) => (
            <section key={cat.key} id={`section-${cat.key}`} aria-labelledby={`section-title-${cat.key}`}>
              <h2
                id={`section-title-${cat.key}`}
                className={`text-base font-bold mb-2 px-1 ${cat.critical ? "text-bad" : ""}`}
              >
                {cat.name}
              </h2>
              <SurfaceCard className="rounded-2xl divide-y divide-line overflow-hidden">
                {cat.contacts.map((c) => (
                  <ContactRow key={c.id} contact={c} />
                ))}
              </SurfaceCard>
            </section>
          ))}
        </div>
      )}

      <p className="text-xs text-muted text-center px-4 pt-5 pb-safe">{S.emergencyCopyHint}</p>
    </div>
  );
}

function UrgentTile({ contact: c }: { contact: EmergencyContact }) {
  return (
    <a
      href={`tel:${c.number}`}
      aria-label={S.emergencyCallLabel(c.name, c.number)}
      onContextMenu={copyOnContextMenu(c.number)}
      className="min-w-0 min-h-28 rounded-[18px] bg-bad/8 border border-bad/22 flex flex-col items-center justify-center gap-1 px-1.5 py-3 active:bg-bad/14"
    >
      <span className="w-10 h-10 rounded-full bg-bad/14 text-bad grid place-items-center">
        <EmergencyIcon icon={c.icon} />
      </span>
      <span className="font-bold truncate max-w-full">{c.homeLabel}</span>
      <span dir="ltr" className="text-2xl font-black text-bad">
        {c.number}
      </span>
    </a>
  );
}

/** One number, a tap from the dialer (also on the search screen). */
export function ContactRow({ contact: c }: { contact: EmergencyContact }) {
  const tone = c.critical ? "bg-bad/10 text-bad" : "bg-brand/10 text-brand";
  return (
    <div className="px-3 py-2.5">
      <a
        href={`tel:${c.number}`}
        aria-label={S.emergencyCallLabel(c.name, c.number)}
        onContextMenu={copyOnContextMenu(c.number)}
        className="flex items-center gap-3"
      >
        <span className={`w-[42px] h-[42px] shrink-0 rounded-full grid place-items-center ${tone}`}>
          <EmergencyIcon icon={c.icon} />
        </span>
        <span className="flex-1 min-w-0">
          {/* bodyMedium semibold ink over a titleMedium bold number in muted (Android EmergencyContactRow). */}
          <span className="block text-sm font-semibold truncate">{c.name}</span>
          <span dir="ltr" className="block mt-0.5 text-end font-bold text-muted">
            {c.number}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="w-12 h-12 shrink-0 rounded-full bg-primary text-onPrimary grid place-items-center"
        >
          <Icon name="phone" />
        </span>
      </a>
      {c.alternative && (
        <div className="flex items-center ps-[54px] text-muted">
          <span className="text-[11px] me-1">{S.emergencyAlternative}</span>
          <span dir="ltr" className="text-sm font-semibold me-1.5" onContextMenu={copyOnContextMenu(c.alternative)}>
            {c.alternative}
          </span>
          <a
            href={`tel:${c.alternative}`}
            aria-label={S.emergencyCallLabel(c.name, c.alternative)}
            className="min-h-10 px-2 rounded-full text-brand text-xs font-bold flex items-center gap-[3px] active:bg-brand/10"
          >
            <Icon name="phone" size={16} />
            {S.emergencyCallAction}
          </a>
        </div>
      )}
    </div>
  );
}
