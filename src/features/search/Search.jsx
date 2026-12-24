import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { track } from "../../lib/analytics";
import { useFoodFlags } from "../../lib/food/flags";
import { arabicNumber } from "../../lib/format";
import { useDebounced, useLoad, usePaged } from "../../lib/hooks";
import { S } from "../../lib/strings";
import CloseResultsNote from "../../components/CloseResultsNote.jsx";
import FirmCard from "../../components/FirmCard.jsx";
import PagedList from "../../components/PagedList.jsx";
import PostCard from "../../components/PostCard.jsx";
import {
  ErrorBanner,
  MessageBox,
  ScreenTitle,
  SearchPill,
  SectionHeader,
  SkeletonRows,
  SurfaceCard,
} from "../../components/ui.jsx";
import { ContactRow } from "../emergency/Emergency";
import { useEmergencyDirectory } from "../emergency/store";
import { RestaurantRow } from "../food/Restaurants.jsx";
import { useRestaurants } from "../food/useFood";
import ListingCard, { LISTING_GRID } from "../market/ListingCard.jsx";
import { matchingNumbers, matchingRestaurants } from "./localResults";

/**
 * One search over everything (Home's search box): a few firms, listings, restaurants, articles and
 * emergency numbers, each kind leading to its full list. `?type=articles` is the full list of articles,
 * which has no screen of its own to search in.
 */
export default function Search() {
  const [params] = useSearchParams();
  const articlesOnly = params.get("type") === "articles";
  // Keyed: Back from the articles starts again from the words in the URL it returns to.
  return <SearchScreen key={articlesOnly ? "articles" : "all"} articlesOnly={articlesOnly} />;
}

function SearchScreen({ articlesOnly }) {
  const [params, setParams] = useSearchParams();
  // The search lives in the URL (?q=), so Back from a result returns to the same results.
  const urlQuery = params.get("q") ?? "";
  const [q, setQ] = useState(urlQuery);
  const query = useDebounced(q.trim());
  // Opened to type in; with words already there (Back, a shared link) the keyboard would hide the results.
  const [autoFocus] = useState(urlQuery === "");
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

  return (
    <div className="min-h-dvh pb-6">
      <ScreenTitle title={articlesOnly ? S.searchNews : S.searchTitle} />
      <div className="sticky z-10 bg-page px-4 pt-1.5 pb-2 top-[calc(60px+env(safe-area-inset-top))]">
        <SearchPill
          value={q}
          onChange={setQ}
          placeholder={S.searchHint}
          aria-label={S.searchTitle}
          autoFocus={autoFocus}
        />
      </div>
      {query === "" ? (
        <MessageBox text={S.searchStart} />
      ) : articlesOnly ? (
        <ArticleResults query={query} />
      ) : (
        <AllResults query={query} />
      )}
    </div>
  );
}

function AllResults({ query }) {
  const nav = useNavigate();
  const search = useLoad(() => Api.search(query).then((r) => ({ query, ...r.data })), [query]);
  const foodOn = useFoodFlags().tab === true;
  const [restaurants, setRestaurants] = useState(null); // null until DorfSys answers
  const directory = useEmergencyDirectory();

  // While newer words load, the results on screen stay; if that fails they answer nothing, so they go,
  // and stay gone while a retry loads (useLoad keeps the last good data).
  const answered = search.data?.query === query;
  const [dropped, setDropped] = useState(null);
  useEffect(() => {
    if (search.error) setDropped(search.data);
  }, [search.error, search.data]);
  const server = answered || (!search.error && search.data !== dropped) ? search.data : null;
  const firms = server?.firms.items ?? [];
  const listings = server?.listings.items ?? [];
  const articles = server?.articles.items ?? [];
  const places = foodOn ? matchingRestaurants(restaurants ?? [], query) : [];
  const numbers = matchingNumbers(directory, query);

  const waiting = (!answered && !search.error) || (foodOn && restaurants === null);
  const nothing = [firms, listings, articles, places, numbers].every((items) => items.length === 0);
  const words = encodeURIComponent(query);

  return (
    <>
      {/* Mounted only while food is on, so DorfSys is not asked otherwise. */}
      {foodOn && <RestaurantsSource onLoad={setRestaurants} />}
      <Group title={S.searchFirms} group={server?.firms} onSeeAll={() => nav(`/explore?q=${words}`)}>
        <div className="px-4 space-y-2.5">
          {firms.map((f) => (
            <FirmCard key={f.id} firm={f} onClick={() => nav(`/firms/${f.id}`)} />
          ))}
        </div>
      </Group>
      <Group title={S.searchMarket} group={server?.listings} onSeeAll={() => nav(`/market?q=${words}`)}>
        <div className={LISTING_GRID}>
          {listings.map((l) => (
            <ListingCard key={l.id} listing={l} onClick={() => nav(`/market/${l.id}`)} />
          ))}
        </div>
      </Group>
      <Group title={S.searchRestaurants} group={{ items: places }}>
        <div className="compose-text px-4 space-y-2.5">
          {places.map((r) => (
            <RestaurantRow
              key={r.slug}
              restaurant={r}
              onClick={() => {
                track("food_opened", { entry: "search" });
                nav(`/food/restaurants/${encodeURIComponent(r.slug)}`);
              }}
            />
          ))}
        </div>
      </Group>
      <Group title={S.searchNews} group={server?.articles} onSeeAll={() => nav(`/search?q=${words}&type=articles`)}>
        <div className="px-4 space-y-2.5">
          {articles.map((a) => (
            <ArticleCard key={a.id} article={a} />
          ))}
        </div>
      </Group>
      <Group title={S.emergencyNumbers} group={{ items: numbers }}>
        <SurfaceCard className="mx-4 rounded-2xl divide-y divide-line overflow-hidden">
          {numbers.map((c) => (
            <ContactRow key={c.id} contact={c} />
          ))}
        </SurfaceCard>
      </Group>
      {search.error && <ErrorBanner error={search.error} onRetry={search.reload} />}
      {nothing && waiting && <SkeletonRows />}
      {nothing && !waiting && !search.error && <MessageBox text={S.searchNoResults(query)} />}
    </>
  );
}

/** One kind of result; nothing at all without items. `total` above what is shown adds «عرض الكل». */
function Group({ title, group, onSeeAll = undefined, children }) {
  if (!group?.items.length) return null;
  const more = onSeeAll && group.total > group.items.length;
  return (
    <section aria-label={title}>
      <SectionHeader
        title={title}
        onSeeAll={more ? onSeeAll : undefined}
        seeAllLabel={more ? S.searchAll(arabicNumber(group.total)) : undefined}
        className="px-4 mt-4 mb-2"
      />
      {group.approximate && <CloseResultsNote className="px-4 mb-2" />}
      {children}
    </section>
  );
}

/** Loads the restaurants and hands them over; a failure counts as none, never an error on this screen. */
function RestaurantsSource({ onLoad }) {
  const { data, error } = useRestaurants();
  useEffect(() => {
    if (data) onLoad(data);
    else if (error) onLoad([]);
  }, [data, error, onLoad]);
  return null;
}

function ArticleCard({ article }) {
  const nav = useNavigate();
  return <PostCard post={article} onClick={() => nav(`/news/${article.id}`)} onAuthor={(id) => nav(`/users/${id}`)} />;
}

function ArticleResults({ query }) {
  const list = usePaged((page) => Api.articles({ q: query, page }), [query]);
  return (
    <>
      {list.meta?.approximate && list.items.length > 0 && <CloseResultsNote className="px-4 mb-2" />}
      <PagedList
        list={list}
        className="px-4 space-y-2.5"
        empty={S.searchNoResults(query)}
        renderItem={(a) => <ArticleCard key={a.id} article={a} />}
      />
    </>
  );
}
