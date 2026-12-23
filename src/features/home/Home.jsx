import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { useLoad } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { firstName } from "../../lib/format";
import { S } from "../../lib/strings";
import InstallBanner from "../../components/InstallBanner.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { MessageBox } from "../../components/ui.jsx";
import EmergencyHomeCard from "../emergency/EmergencyHomeCard";
import { refreshEmergency } from "../emergency/store";
import HomeBanners from "./HomeBanners";
import NewInMarket from "./NewInMarket.jsx";
import StoriesRow from "../stories/StoriesRow";
import { reloadFresh, useStories } from "../../lib/stories/store";
import { loadHome, savedHome } from "./homeData";
import {
  AddFirmCard,
  CategoriesSkeleton,
  FeaturedFirms,
  HomeCategories,
  HomeHeader,
  HomeSearchPill,
  LatestNews,
  NewsSkeleton,
} from "./HomeSections.jsx";
import { track } from "../../lib/analytics";
import { useSupport } from "../../lib/appConfig";
import { hideHomeCard, useHomeSupportCardVisible } from "../../lib/supportPrompt";
import SupportCard from "../support/SupportCard.jsx";
import { useHomePlace } from "../../lib/homePlace";
import { useFoodFlags } from "../../lib/food/flags";
import { useCart } from "../../lib/food/cart";
import { HomeFoodSlide, HomeFoodStrip } from "./HomeFood.jsx";
import { foodStrip, useActiveFoodOrder } from "./homeFood";
import { useGuestFoodOnly } from "../../components/GuestGate.jsx";
import GuestFoodHome from "./GuestFoodHome.jsx";

/**
 * Home, as Android's HomeScreen + HomeViewModel: every section from one call, GET /home, with the copy
 * saved on this device shown until it answers. Order: header, search, stories, banners (food
 * ordering's slide first) with the food strip, categories, add-firm card, «جديد في السوق», featured firms, latest news,
 * support card, emergency numbers.
 *
 * Food has no tab: while the dashboard has it on, it opens from the carousel's first slide, and the
 * strip under it leads to the order on its way or the cart.
 *
 * A guest while guests may order sees stories and food only (GuestFoodHome, backend#372).
 */
export default function Home() {
  return useGuestFoodOnly() ? <GuestFoodHome /> : <MemberHome />;
}

function MemberHome() {
  const nav = useNavigate();
  const { user } = useSession();
  const support = useSupport();
  const supportCardVisible = useHomeSupportCardVisible();
  const place = useHomePlace();
  const food = useFoodFlags();
  const foodOn = food.tab === true;
  const ordering = foodOn && food.ordering === true;
  const cart = useCart();
  const order = useActiveFoodOrder(ordering && !!user);
  const strip = (standingEntry) =>
    foodOn ? foodStrip({ ordering, signedIn: !!user, order, cart, standingEntry }) : null;
  const openFood = (entry, path = "/food", state) => {
    track("food_opened", { entry });
    nav(path, state ? { state } : undefined);
  };

  const [saved] = useState(savedHome);
  const feed = useLoad(loadHome);
  const home = feed.data ?? saved;
  // Skeletons only while there is nothing at all to show; the error box only then too.
  const loading = !home && feed.loading;
  const error = !home && !feed.loading ? feed.error : null;
  // Banners load apart from the rest, like Android: while loading, when there are none or when the
  // call fails, Home shows no banners and never an error (a failed refresh keeps the last ones).
  const banners = useLoad(() => Api.homeBanners().then((r) => r.data));
  // The bell is shown to guests too: their install has its own broadcast inbox. Android reads it again
  // each time Home is shown; GET /home's user.unread_notifications_count fills in until it answers.
  const unread = useLoad(() => Api.notifications({ perPage: 1 }).then((r) => r.meta?.unread_count ?? 0), [user?.id]);

  // The stories store does not load by itself; its feed belongs to one account. A failure shows nothing.
  const { reload: reloadStories } = useStories();
  useEffect(() => {
    void reloadStories();
  }, [user?.id, reloadStories]);

  const refreshAll = () =>
    Promise.all([feed.reload(), banners.reload(), unread.reload(), reloadFresh(), refreshEmergency(true)]);

  const explore = () => nav("/explore");
  // Everyone goes to the new-firm form; RequireUser sends a guest to login first, then back here.
  const onAddFirm = () => nav("/firms/new");

  return (
    <PullToRefresh onRefresh={refreshAll}>
      <div className="pt-safe pb-10">
        <div className="px-4 pt-3 space-y-3.5">
          <HomeHeader
            user={user}
            firstName={firstName(user?.name) ?? (home?.user?.first_name || null)}
            unread={unread.data ?? home?.user?.unread_notifications_count ?? 0}
            onNotifications={() => nav("/notifications")}
            place={place.name}
            onPlace={place.request}
            onSupport={support ? () => nav("/support") : null}
          />
          <HomeSearchPill onClick={() => nav("/explore?focus=1")} />
        </div>

        <StoriesRow />

        <HomeBanners
          banners={banners.data ?? []}
          leading={foodOn ? <HomeFoodSlide onOpen={() => openFood("home_card")} /> : null}
        />
        {/* Alone in the carousel the food slide never leaves, so the strip would only repeat it. */}
        <HomeFoodStrip
          strip={strip((banners.data ?? []).length > 0)}
          onOpen={() => openFood("home_card")}
          onOrder={(o) =>
            openFood("home_order", `/food/orders/${encodeURIComponent(o.tracking_token)}`, {
              restaurantName: o.restaurant_name,
            })
          }
          onCart={() => openFood("home_cart", "/food/cart")}
        />

        <InstallBanner />

        {error && (
          <MessageBox
            text={error instanceof ApiError ? error.message || S.genericError : S.genericError}
            onRetry={feed.reload}
          />
        )}

        {loading ? (
          <CategoriesSkeleton />
        ) : (
          home?.categories.length > 0 && (
            <HomeCategories
              categories={home.categories}
              onCategory={(c) => nav(`/explore?category=${c.id}`)}
              onAll={explore}
            />
          )
        )}

        {!loading && <AddFirmCard onClick={onAddFirm} />}

        {(loading || home) && <NewInMarket listings={home?.new_in_market ?? []} loading={loading} />}

        {home?.featured_businesses.length > 0 && (
          <FeaturedFirms firms={home.featured_businesses} onFirm={(f) => nav(`/firms/${f.id}`)} onSeeAll={explore} />
        )}

        {loading ? (
          <NewsSkeleton />
        ) : (
          home?.latest_news.featured && (
            <LatestNews
              featured={home.latest_news.featured}
              items={home.latest_news.items}
              onArticle={(id) => nav(`/news/${id}`)}
              onAuthor={(id) => nav(`/users/${id}`)}
              onSeeAll={() => nav("/news")}
            />
          )
        )}

        {/* After the news, before the emergency card; closing it hides it for 30 days. */}
        {!loading && support && supportCardVisible && (
          <div className="px-4 mt-[22px]">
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
        {/* Last on Home; Android's card reads the emergency directory (GET emergency_numbers). */}
        {!loading && <EmergencyHomeCard />}
      </div>
    </PullToRefresh>
  );
}
