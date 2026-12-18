import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { usePaged } from "../../lib/hooks";
import { S } from "../../lib/strings";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { FilterChipsRow, FirmRow, ScreenTitle } from "../../components/ui.jsx";

/** The firms the user saved, newest saved first (Android FavoritesScreen, «أماكن» tab). */
function SavedFirms() {
  const nav = useNavigate();
  const list = usePaged((page) => Api.favoriteFirms({ page }));
  // Android reloads the open tab when the screen comes back into view (ReloadOnReturn). Returning
  // through the router remounts this; coming back to the browser tab or the installed app lands here.
  const refresh = useRef(list.refresh);
  refresh.current = list.refresh;
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && refresh.current();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return (
    <PullToRefresh onRefresh={() => list.refresh()}>
      {/* Unsaving keeps the row (its heart turns empty) until the next reload, like Android. */}
      <PagedList
        list={list}
        skeletons={[6, 2]}
        empty={S.favoritesEmptyFirms}
        renderItem={(f) => <FirmRow key={f.id} firm={f} favorite onClick={() => nav(`/firms/${f.id}`)} />}
      />
    </PullToRefresh>
  );
}

// One entry per chip; the chip row shows once there is more than one.
// TODO(feat/marketplace-browse): add { value: "listings", label: S.favoritesTabListings, Body: SavedListings }
// (2-column grid, empty S.favoritesEmptyListings); the market's favorites icon opens /favorites?tab=listings.
const TABS = [{ value: "firms", label: S.favoritesTabFirms, Body: SavedFirms }];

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
