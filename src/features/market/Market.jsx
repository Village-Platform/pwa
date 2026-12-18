import { useEffect, useId, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { track } from "../../lib/analytics";
import { useDebounced, useLoad, useOnline, usePaged } from "../../lib/hooks";
import { arabicNumber } from "../../lib/format";
import { MY_LISTINGS_PATH } from "../../lib/market";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { FilterChipsRow, SearchPill } from "../../components/ui.jsx";
import ListingCard, { gridSkeleton, LISTING_GRID } from "./ListingCard.jsx";

/**
 * «سوق أجهور» (Android MarketScreen): search, category chips and a 2-column grid of active listings,
 * newest first. The search and the category live in the URL (?q=, ?category=) so Back from a listing
 * returns to the same results.
 */
export default function Market() {
  const nav = useNavigate();
  const { user } = useSession();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const categoryParam = Number(params.get("category"));
  const categoryId = Number.isInteger(categoryParam) && categoryParam > 0 ? categoryParam : null;
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const query = useDebounced(q.trim(), 400);
  const urlQuery = params.get("q") ?? "";
  useEffect(() => {
    if (urlQuery === query) return;
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (query) next.set("q", query);
        else next.delete("q");
        return next;
      },
      { replace: true },
    );
  }, [query, urlQuery, setParams]);

  useEffect(() => {
    track("market_opened");
  }, []);

  const cats = useLoad(() => Api.listingCategories());
  const list = usePaged((page) => Api.listings({ q: query, categoryId, page }), [query, categoryId]);
  const chips = [{ value: null, label: S.all }, ...(cats.data || []).map((c) => ({ value: c.id, label: c.name }))];

  // A guest goes to Login first, then comes back here.
  const signedIn = (to) => (user ? nav(to) : nav("/login", { state: { from: "/market" } }));

  return (
    <div className="pb-6">
      <header className="pt-safe">
        <div className="flex items-start gap-2 px-4 pt-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold">{S.marketTitle}</h1>
            <p className="text-sm text-muted mt-0.5">{S.marketSubtitle}</p>
          </div>
          <MarketMenu onFavorites={() => signedIn("/favorites?tab=listings")} />
          <button
            type="button"
            onClick={() => signedIn(MY_LISTINGS_PATH)}
            aria-label={S.marketMyListings}
            title={S.marketMyListings}
            className="w-12 h-12 shrink-0 rounded-full bg-surface border border-line text-brand grid place-items-center active:bg-surface2"
          >
            <Icon name="shoppingBag" />
          </button>
        </div>
        <div className="px-4 pt-3">
          <SearchPill value={q} onChange={setQ} placeholder={S.marketSearchHint} />
        </div>
      </header>
      <FilterChipsRow
        items={chips}
        selected={categoryId}
        onSelect={(v) =>
          setParams(
            (p) => {
              const next = new URLSearchParams(p);
              if (v) next.set("category", String(v));
              else next.delete("category");
              return next;
            },
            { replace: true },
          )
        }
      />
      {!online && list.items.length > 0 && (
        <div role="status" className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-surface2 p-3 text-sm text-muted">
          <Icon name="cloudOff" size={20} />
          {S.marketOffline}
        </div>
      )}
      <PullToRefresh onRefresh={() => list.refresh()}>
        {list.items.length > 0 && (
          <div className="flex items-center justify-between px-4 pb-2 text-sm">
            <span className="font-bold">{S.marketCount(arabicNumber(list.total))}</span>
            <span className="text-muted">{S.marketNewestFirst}</span>
          </div>
        )}
        <PagedList
          list={list}
          className={LISTING_GRID}
          skeletons={[6, 2]}
          skeleton={gridSkeleton}
          empty={<p className="text-center text-muted py-12 px-6 whitespace-pre-line">{S.marketEmpty}</p>}
          renderItem={(l) => <ListingCard key={l.id} listing={l} onClick={() => nav(`/market/${l.id}`)} />}
        />
      </PullToRefresh>
    </div>
  );
}

/** The ⋮ menu beside the title, with one item: «المفضلة» on its market tab. */
function MarketMenu({ onFavorites }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector('[role="menuitem"]')?.focus();
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label={S.marketMore}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="w-12 h-12 rounded-full text-muted grid place-items-center active:bg-surface2"
      >
        <Icon name="moreVert" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={S.marketMore}
          className="absolute top-full inset-e-0 z-30 mt-1 min-w-40 rounded-xl border border-line bg-surface py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onFavorites();
            }}
            className="flex w-full items-center gap-3 px-4 h-12 text-start text-ink active:bg-surface2"
          >
            <Icon name="favoriteBorder" size={20} />
            {S.favoritesTitle}
          </button>
        </div>
      )}
    </div>
  );
}
