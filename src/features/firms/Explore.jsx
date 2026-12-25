import { useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import Icon from "../../components/Icon.jsx";
import { Api } from "../../api/endpoints";
import { useDebounced, useLoad, usePaged } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import CloseResultsNote from "../../components/CloseResultsNote.jsx";
import PagedList from "../../components/PagedList.jsx";
import { ProfileAvatar } from "../../components/UserAvatar.jsx";
import { CategoryImage, FilterChipsRow, ScreenTitle, SearchPill } from "../../components/ui.jsx";
import FirmCard from "../../components/FirmCard.jsx";
import FirmGridCard from "../../components/FirmGridCard.jsx";
import ViewLayoutToggle from "../../components/ViewLayoutToggle";
import { useViewLayout } from "../../lib/viewLayout";
import { gridSkeleton, LISTING_GRID } from "../market/ListingCard.jsx";
import { arabicNumber } from "../../lib/format";
import FilterSheet from "./FilterSheet.jsx";
import { formatCategoryIds, parseCategoryIds } from "./categoryIds";
import { useFoodFlags } from "../../lib/food/flags";
import { track } from "../../lib/analytics";

export default function Explore() {
  const nav = useNavigate();
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  // The category filter lives in the URL too (?category=3,7, sorted), like Android's multi-select.
  const categoryKey = formatCategoryIds(parseCategoryIds(params.get("category")));
  const categoryIds = parseCategoryIds(categoryKey);
  const [sheetOpen, setSheetOpen] = useState(false);
  const grid = useViewLayout("firms") === "grid";
  const Card = grid ? FirmGridCard : FirmCard;
  const foodOn = useFoodFlags().tab === true;
  // The search lives in the URL (?q=), so Back from a firm returns to the same results.
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const query = useDebounced(q.trim());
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

  const cats = useLoad(() => Api.categories().then((r) => r.data));
  const list = usePaged(
    (page) => Api.firms({ q: query, categoryIds: parseCategoryIds(categoryKey), page }),
    [query, categoryKey],
  );

  // «الكل» leads with a grid icon, every category with its image (Android CategoryRow). While food is
  // on, «اطلب أكل» follows «الكل»: a link to the restaurants, not a filter (food has no tab).
  const openFood = () => {
    track("food_opened", { entry: "explore" });
    nav("/food");
  };
  const chips = [
    { value: null, label: S.all, icon: <Icon name="gridView" size={18} /> },
    ...(foodOn ? [{ key: "food", node: <FoodTile onClick={openFood} /> }] : []),
    ...(cats.data || []).map((c) => ({
      value: c.id,
      label: c.name,
      icon: <CategoryImage url={c.icon_url} size={22} className="rounded-md" />,
    })),
  ];
  const setCategories = (ids) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        const value = formatCategoryIds(ids);
        if (value) next.set("category", value);
        else next.delete("category");
        next.delete("focus");
        return next;
      },
      { replace: true },
    );

  return (
    <div className="pb-6">
      <ScreenTitle title={S.tabExplore} back={false} lead={<ProfileAvatar user={user} />} />
      <div className="px-4 pt-3 flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <SearchPill
            value={q}
            onChange={setQ}
            placeholder={S.exploreHint}
            aria-label={S.exploreSearchLabel}
            autoFocus={params.get("focus") === "1"}
          />
        </div>
        <FilterButton count={categoryIds.length} onClick={() => setSheetOpen(true)} />
      </div>
      <FilterChipsRow
        items={chips}
        // «الكل» is on when no category is picked; a chip picks its category alone.
        selected={categoryIds.length ? categoryIds : [null]}
        onSelect={(v) => setCategories(v ? [v] : [])}
        scrollToSelected
      />
      {!list.loading && !list.error && list.items.length > 0 && (
        <div className="flex items-center justify-between px-4 mb-1">
          <p className="text-sm text-muted">{S.exploreCount(arabicNumber(list.total))}</p>
          <ViewLayoutToggle section="firms" />
        </div>
      )}
      {list.meta?.approximate && list.items.length > 0 && <CloseResultsNote className="px-4 mb-2" />}
      <PagedList
        list={list}
        className={grid ? LISTING_GRID : "px-4 space-y-2.5"}
        skeletons={[6, 2]}
        skeleton={grid ? gridSkeleton : undefined}
        empty={<p className="text-center text-muted py-12 px-6 whitespace-pre-line">{S.exploreEmpty}</p>}
        renderItem={(f) => <Card key={f.id} firm={f} onClick={() => nav(`/firms/${f.id}`)} />}
      />
      {sheetOpen && (
        <FilterSheet
          categories={cats.data || []}
          selected={categoryIds}
          onClose={() => setSheetOpen(false)}
          onApply={(ids) => {
            setSheetOpen(false);
            setCategories(ids);
          }}
        />
      )}
    </div>
  );
}

/** «اطلب أكل» among the chips: a green outline pill with the restaurant icon (Android FoodTile). */
function FoodTile({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 h-9 px-3.5 rounded-full border border-primary text-brand text-[13px] font-bold flex items-center gap-1.5"
    >
      <Icon name="restaurant" size={18} />
      {S.foodTitle}
    </button>
  );
}

/** Round «فلتر» button beside the search; filled with a gold count badge while categories are picked. */
function FilterButton({ count, onClick }) {
  const on = count > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={on ? `${S.exploreFilters} (${count})` : S.exploreFilters}
      className={`relative shrink-0 w-[52px] h-[52px] rounded-full grid place-items-center border ${
        on ? "bg-primary text-onPrimary border-primary" : "bg-surface text-ink border-line"
      }`}
    >
      <Icon name="tune" />
      {on && (
        <span
          aria-hidden="true"
          className="absolute top-1 end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gold text-onGold text-[11px] font-bold grid place-items-center"
        >
          {arabicNumber(count)}
        </span>
      )}
    </button>
  );
}
