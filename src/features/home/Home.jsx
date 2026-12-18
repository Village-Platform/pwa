import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { useLoad } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { greeting } from "../../lib/format";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import InstallBanner from "../../components/InstallBanner.jsx";
import PostCard from "../../components/PostCard.jsx";
import NewInMarket from "./NewInMarket.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { ProfileAvatar } from "../../components/UserAvatar.jsx";
import { ErrorBanner, FirmRow, IconTile, SearchPill, SectionHeader, SkeletonRows } from "../../components/ui.jsx";
import { asset } from "../../lib/asset";
import EmergencyHomeCard from "../emergency/EmergencyHomeCard";
import { refreshEmergency } from "../emergency/store";
import HomeBanners from "./HomeBanners";
import { track } from "../../lib/analytics";
import { useSupport } from "../../lib/appConfig";
import { hideHomeCard, useHomeSupportCardVisible } from "../../lib/supportPrompt";
import SupportCard from "../support/SupportCard.jsx";

export default function Home() {
  const nav = useNavigate();
  const { user } = useSession();
  const support = useSupport();
  const supportCardVisible = useHomeSupportCardVisible();

  const cats = useLoad(() => Api.categories().then((r) => r.data));
  // Featured firms and news are bonus sections: the page still works if they fail.
  const firms = useLoad(() => Api.firms({ perPage: 4 }).then((r) => r.data));
  // The featured article and two more, as GET /home's latest_news (Home::Feed::NEWS_ITEMS + 1).
  const news = useLoad(() => Api.articles({ perPage: 3 }).then((r) => r.data));
  // Banners load apart from the rest, like Android: while loading, when there are none or when the
  // call fails, Home shows no banners and never an error (a failed refresh keeps the last ones).
  const banners = useLoad(() => Api.homeBanners().then((r) => r.data));
  // «جديد في السوق»: the six newest listings (Android falls back to this without GET /home).
  const market = useLoad(() => Api.listings({ perPage: 6 }).then((r) => r.data));
  // The bell is shown to guests too: their install has its own broadcast inbox.
  const unread = useLoad(() => Api.notifications({ perPage: 1 }).then((r) => r.meta?.unread_count ?? 0), [user?.id]);

  const refreshAll = () =>
    Promise.all([
      cats.reload(),
      banners.reload(),
      firms.reload(),
      news.reload(),
      market.reload(),
      unread.reload(),
      refreshEmergency(true),
    ]);

  // Everyone goes to the new-firm form; RequireUser sends a guest to login first, then back here.
  const onAddFirm = () => nav("/firms/new");

  return (
    <PullToRefresh onRefresh={refreshAll}>
      <div className="pb-6 pt-safe">
        <div className="px-5 pt-3">
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-muted">{greeting(S)}</p>
              <p className="text-lg font-bold truncate">{user ? `${user.name.split(" ")[0]} 👋` : S.heyGuest}</p>
            </div>
            <button
              onClick={() => nav("/notifications")}
              className="relative w-[42px] h-[42px] rounded-full bg-surface border border-line grid place-items-center"
              aria-label={S.notifications}
            >
              <Icon name="bell" />
              {unread.data > 0 && (
                <span className="absolute -top-1.5 -inset-e-1.5 w-5 h-5 rounded-full bg-gold text-onGold text-[10px] font-black grid place-items-center border-[1.5px] border-surface">
                  {unread.data > 9 ? "9+" : unread.data}
                </span>
              )}
            </button>
            <ProfileAvatar user={user} />
          </div>
          <div className="mt-3" onClick={() => nav("/explore?focus=1")}>
            <SearchPill placeholder={S.searchHint} readOnly />
          </div>
        </div>

        <HomeBanners banners={banners.data ?? []} />

        <InstallBanner />

        <div className="mt-4">
          <ErrorBanner error={!cats.data && cats.error} onRetry={cats.reload} />
          {cats.loading && !cats.data ? (
            <div className="flex gap-3 px-4">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="w-[50px] h-[50px] rounded-2xl bg-surface2 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="flex gap-3 overflow-x-auto no-scrollbar px-4">
              {(cats.data || []).map((c) => (
                <button
                  key={c.id}
                  onClick={() => nav(`/explore?category=${c.id}`)}
                  className="w-[62px] shrink-0 flex flex-col items-center"
                >
                  <IconTile url={c.icon_url} size={50} />
                  <span className="mt-1 text-[11px] font-bold text-center w-full truncate">{c.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 mt-4">
          <button onClick={onAddFirm} className="block w-full" aria-label={S.addYourFirm}>
            <img src={asset("brand/cover_banner.jpg")} alt="" className="w-full aspect-2/1 object-cover rounded-2xl" />
          </button>
        </div>

        <NewInMarket market={market} />

        {firms.data?.length > 0 && (
          <>
            <SectionHeader title={S.featuredFirms} onSeeAll={() => nav("/explore")} />
            <div className="px-4 space-y-2">
              {firms.data.map((f) => (
                <FirmRow key={f.id} firm={f} onClick={() => nav(`/firms/${f.id}`)} />
              ))}
            </div>
          </>
        )}

        {news.data?.length > 0 && (
          <>
            <SectionHeader title={S.homeLatestNews} seeAllLabel={S.homeAllNews} onSeeAll={() => nav("/news")} />
            <div className="px-4 space-y-2.5">
              {news.data.map((a) => (
                <PostCard
                  key={a.id}
                  post={a}
                  onClick={() => nav(`/news/${a.id}`)}
                  onAuthor={(id) => nav(`/users/${id}`)}
                />
              ))}
            </div>
          </>
        )}

        {(firms.loading || news.loading) && !firms.data && (
          <div className="mt-4">
            <SkeletonRows count={3} />
          </div>
        )}

        {/* After the news, before the emergency card; closing it hides it for 30 days. */}
        {support && supportCardVisible && !(firms.loading && !firms.data) && !(news.loading && !news.data) && (
          <div className="px-4 mt-6">
            <SupportCard
              onOpen={() => {
                track("support_prompt", { placement: "home", action: "open" });
                nav("/support");
              }}
              onClose={() => {
                hideHomeCard();
                track("support_prompt", { placement: "home", action: "close" });
              }}
            />
          </div>
        )}
        {/* Last on Home, like Android; hidden while Home is still loading. */}
        {!(cats.loading && !cats.data) && <EmergencyHomeCard />}
      </div>
    </PullToRefresh>
  );
}
