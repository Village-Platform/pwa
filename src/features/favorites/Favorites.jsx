import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { usePaged } from "../../lib/hooks";
import { S } from "../../lib/strings";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { FilterChipsRow, ScreenTitle } from "../../components/ui.jsx";
import FirmCard from "../../components/FirmCard.jsx";
import ListingCard, { gridSkeleton, LISTING_GRID } from "../market/ListingCard.jsx";

/**
 * Android reloads the open tab when the screen comes back into view (ReloadOnReturn). Returning
 * through the router remounts the tab; coming back to the browser tab or the installed app lands here.
 */
function useReloadOnReturn(refresh) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && latest.current();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
}

/** The firms the user saved, newest saved first (Android FavoritesScreen, «أماكن» tab). */
function SavedFirms() {
  const nav = useNavigate();
  const list = usePaged((page) => Api.favoriteFirms({ page }));
  useReloadOnReturn(list.refresh);
  return (
    <PullToRefresh onRefresh={() => list.refresh()}>
      {/* Unsaving keeps the row (its heart turns empty) until the next reload, like Android. */}
      <PagedList
        list={list}
        className="px-4 space-y-2.5"
        skeletons={[6, 2]}
        empty={S.favoritesEmptyFirms}
        renderItem={(f) => <FirmCard key={f.id} firm={f} onClick={() => nav(`/firms/${f.id}`)} />}
      />
    </PullToRefresh>
  );
}

/** The listings the user saved, newest saved first, in the market's grid («السوق» tab). */
function SavedListings() {
  const nav = useNavigate();
  const list = usePaged((page) => Api.favoriteListings({ page }));
  useReloadOnReturn(list.refresh);
  return (
    <PullToRefresh onRefresh={() => list.refresh()}>
      <PagedList
        list={list}
        className={LISTING_GRID}
        skeletons={[6, 2]}
        skeleton={gridSkeleton}
        empty={S.favoritesEmptyListings}
        renderItem={(l) => <ListingCard key={l.id} listing={l} onClick={() => nav(`/market/${l.id}`)} />}
      />
    </PullToRefresh>
  );
}

// One entry per chip; the chip row shows once there is more than one. The market's ⋮ menu opens
// /favorites?tab=listings; the profile opens the firms tab.
const TABS = [
  { value: "firms", label: S.favoritesTabFirms, Body: SavedFirms },
  { value: "listings", label: S.favoritesTabListings, Body: SavedListings },
];

/** «المفضلة», signed-in only. `?tab=` picks the chip (Android FavoritesRoute(tab)). */
export default function Favorites() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.value === params.get("tab")) ?? TABS[0];
  const Body = tab.Body;
  return (
    <div className="pb-6">
      <ScreenTitle title={S.favoritesTitle} />
      {TABS.length > 1 && (
        <FilterChipsRow items={TABS} selected={tab.value} onSelect={(v) => setParams({ tab: v }, { replace: true })} />
      )}
      <Body key={tab.value} />
    </div>
  );
}
