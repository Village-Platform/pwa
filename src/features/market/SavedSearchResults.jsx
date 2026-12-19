import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { arabicNumber } from "../../lib/format";
import { useLoad, usePaged } from "../../lib/hooks";
import { S } from "../../lib/strings";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { MessageBox, ScreenTitle, SkeletonRows } from "../../components/ui.jsx";
import ListingCard, { gridSkeleton, LISTING_GRID } from "./ListingCard.jsx";

/**
 * One alert's results (a tap in «تنبيهاتي», or its push): GET /listings with the alert's category and
 * filters, newest first. Opening it tells the server (POST …/open), so its «جديد» count starts again.
 * The filters are sent as saved, so an alert made in the Android app's filter sheet shows the same
 * listings here.
 */
export default function SavedSearchResults() {
  const { id } = useParams();
  const nav = useNavigate();
  const searchId = Number(id);
  // There is no GET for one alert: the list holds at most 10.
  const alerts = useLoad(() => Api.savedSearches(), [searchId]);
  const search = alerts.data?.data.find((a) => a.id === searchId) ?? null;

  useEffect(() => {
    if (search) Api.openSavedSearch(search.id).catch(() => {});
  }, [search?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once per alert

  return (
    <div className="min-h-dvh pb-6">
      <ScreenTitle title={search?.label ?? S.alerts.results} subtitle={search?.summary || undefined} />
      {alerts.loading && !alerts.data ? (
        <SkeletonRows count={3} />
      ) : alerts.error && !alerts.data ? (
        <MessageBox text={alerts.error.message} onRetry={alerts.reload} />
      ) : !search ? (
        <MessageBox text={S.alerts.notFound} />
      ) : (
        <Results search={search} onOpen={(listingId) => nav(`/market/${listingId}`)} />
      )}
    </div>
  );
}

function Results({ search, onOpen }) {
  const list = usePaged(
    (page) => Api.listings({ categoryId: search.category.id, extra: search.filters, page }),
    [search.id],
  );
  return (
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
        empty={<p className="text-center text-muted py-12 px-6 whitespace-pre-line">{S.realEstate.empty}</p>}
        renderItem={(l) => <ListingCard key={l.id} listing={l} onClick={() => onOpen(l.id)} />}
      />
    </PullToRefresh>
  );
}
