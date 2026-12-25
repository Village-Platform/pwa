import { useEffect, useId, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { track } from "../../lib/analytics";
import { useDebounced, useLoad, useOnline, usePaged } from "../../lib/hooks";
import { arabicNumber } from "../../lib/format";
import { MY_LISTINGS_PATH, REAL_ESTATE_KEY, WANTED_PATH } from "../../lib/market";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import CloseResultsNote from "../../components/CloseResultsNote.jsx";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { FilterChipsRow, SearchPill } from "../../components/ui.jsx";
import ViewLayoutToggle from "../../components/ViewLayoutToggle";
import { useViewLayout } from "../../lib/viewLayout";
import { toast } from "../../components/Toast.jsx";
import ListingCard, { gridSkeleton, LISTING_GRID, ListingRow } from "./ListingCard.jsx";
import { marketSearch } from "./wanted";

/**
 * «سوق أجهور» (Android MarketScreen): search, category chips and the active listings as a
 * 2-column grid or a list, newest first, or best match first with words typed. The search, the category and the deal live in the URL (?q=, ?category=, ?deal=) so
 * Back from a listing returns to the same results. عقارات وأراضي comes first; picking it opens a row
 * of its sub-types (شقة، بيت، أرض…) and one of sale / rent, «نبهني» (save this search as an alert) and
 * the way into طلبات الشراء والإيجار and the user's alerts.
 */
export default function Market() {
  const nav = useNavigate();
  const { user } = useSession();
  const online = useOnline();
  const grid = useViewLayout("market") === "grid";
  const Item = grid ? ListingCard : ListingRow;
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

  const dealParam = params.get("deal");
  const cats = useLoad(() => Api.listingCategories());
  const roots = [...(cats.data || [])].sort(
    (a, b) => Number(b.key === REAL_ESTATE_KEY) - Number(a.key === REAL_ESTATE_KEY),
  );
  const realEstate = roots.find((c) => c.key === REAL_ESTATE_KEY) ?? null;
  const subTypes = realEstate?.sub_types ?? [];
  const inRealEstate = !!realEstate && (categoryId === realEstate.id || subTypes.some((t) => t.id === categoryId));
  const dealType = inRealEstate && (dealParam === "sale" || dealParam === "rent") ? dealParam : undefined;
  const list = usePaged(
    (page) => Api.listings({ q: query, categoryId, dealType, page }),
    [query, categoryId, dealType],
  );
  const chips = [{ value: null, label: S.all }, ...roots.map((c) => ({ value: c.id, label: c.name }))];
  const typeChips = [
    { value: realEstate?.id ?? null, label: S.realEstate.allTypes },
    ...subTypes.map((t) => ({ value: t.id, label: t.name })),
  ];
  const dealChips = [
    { value: null, label: S.realEstate.allDeals },
    { value: "sale", label: S.realEstate.saleShort },
    { value: "rent", label: S.realEstate.rentShort },
  ];
  const setParam = (key, value) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, String(value));
        else next.delete(key);
        // The deal belongs to the real estate section only.
        if (key === "category" && !(realEstate && (value === realEstate.id || subTypes.some((t) => t.id === value))))
          next.delete("deal");
        return next;
      },
      { replace: true },
    );

  // A guest goes to Login first, then comes back here.
  const signedIn = (to) => (user ? nav(to) : nav("/login", { state: { from: "/market" } }));

  // «نبهني»: the type, the deal and the search words as an alert (Android MarketViewModel.saveSearch).
  const [savingSearch, setSavingSearch] = useState(false);
  const saveSearch = async () => {
    if (!user) {
      toast(S.realEstate.loginToNotify);
      nav("/login", { state: { from: `/market?${params}` } });
      return;
    }
    if (savingSearch || !inRealEstate) return;
    setSavingSearch(true);
    try {
      const { categoryId: id, filters } = marketSearch({ categoryId, dealType, q: query });
      const { data } = await Api.saveSearch(id, filters);
      toast(S.realEstate.searchSaved(data.label));
    } catch (e) {
      toast(e.message);
    } finally {
      setSavingSearch(false);
    }
  };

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
        selected={inRealEstate ? realEstate.id : categoryId}
        onSelect={(v) => setParam("category", v)}
      />
      {inRealEstate && (
        <div aria-label={realEstate.name} role="group">
          {subTypes.length > 0 && (
            <FilterChipsRow items={typeChips} selected={categoryId} onSelect={(v) => setParam("category", v)} />
          )}
          <FilterChipsRow items={dealChips} selected={dealType ?? null} onSelect={(v) => setParam("deal", v)} />
          <div className="flex gap-2 px-4 pb-3">
            <button
              type="button"
              onClick={() => nav(WANTED_PATH)}
              className="flex-1 min-w-0 min-h-12 flex items-center gap-2.5 rounded-[14px] border border-gold/35 bg-highlight px-3 text-start text-sm font-bold text-goldInk"
            >
              <Icon name="campaign" size={20} className="shrink-0" />
              <span className="flex-1 min-w-0">{S.realEstate.wantedBanner}</span>
              <Icon name="chevron" size={18} className="shrink-0" />
            </button>
            <button
              type="button"
              onClick={saveSearch}
              disabled={savingSearch}
              aria-busy={savingSearch || undefined}
              className="shrink-0 min-h-12 flex items-center gap-1.5 rounded-[14px] border border-line bg-surface px-3.5 text-sm font-extrabold text-brand active:bg-surface2 disabled:opacity-60"
            >
              <Icon name="bell" size={20} />
              {S.realEstate.notifyMe}
            </button>
          </div>
        </div>
      )}
      {!online && list.items.length > 0 && (
        <div role="status" className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-surface2 p-3 text-sm text-muted">
          <Icon name="cloudOff" size={20} />
          {S.marketOffline}
        </div>
      )}
      <PullToRefresh onRefresh={() => list.refresh()}>
        {list.items.length > 0 && (
          <div className="flex items-center gap-2.5 px-4 pb-1 text-sm">
            <span className="flex-1 font-bold">{S.marketCount(arabicNumber(list.total))}</span>
            {/* With words typed, the best match comes first. */}
            {!query && <span className="text-muted">{S.marketNewestFirst}</span>}
            <ViewLayoutToggle section="market" />
          </div>
        )}
        {list.meta?.approximate && list.items.length > 0 && <CloseResultsNote className="px-4 pb-2" />}
        <PagedList
          list={list}
          className={grid ? LISTING_GRID : "px-4 space-y-2.5"}
          skeletons={[6, 2]}
          skeleton={grid ? gridSkeleton : undefined}
          empty={
            <p className="text-center text-muted py-12 px-6 whitespace-pre-line">
              {inRealEstate ? S.realEstate.empty : S.marketEmpty}
            </p>
          }
          renderItem={(l) => <Item key={l.id} listing={l} onClick={() => nav(`/market/${l.id}`)} />}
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
