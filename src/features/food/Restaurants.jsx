import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { toast } from "../../components/Toast.jsx";
import { FilterChipsRow, MessageBox, SearchPill, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";
import { itemCount, useCart } from "../../lib/food/cart";
import { useFoodFlags } from "../../lib/food/flags";
import { orderTypeTexts, restaurantName, restaurantOpen } from "../../lib/food/model";
import { PICKUP } from "../../lib/food/orderType";
import { foodSearchKey, restaurantMatches } from "../../lib/food/search";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { CartButton, OfflineBanner, OpenBadge, RestaurantLogo, errorText } from "./parts.jsx";
import { useRestaurants } from "./useFood";
import { useQrEntry } from "./useQrEntry";
import RestaurantRating from "./RestaurantRating";

/**
 * The restaurants: the DorfSys restaurants listed in Aghour, open ones first (Android FoodScreen).
 * Not a tab (it opens from Home and Explore), so it has a back button.
 */
export default function Restaurants() {
  useQrEntry();
  const nav = useNavigate();
  const list = useRestaurants();
  const orderingOn = useFoodFlags().mayOrder === true;
  const cart = useCart();
  const restaurants = list.data ?? [];
  const offersPickup = restaurants.some((r) => r.order_types?.includes(PICKUP));
  const [query, setQuery] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  // Narrowed on the device: the list is tens of rows, already loaded.
  const key = foodSearchKey(query);
  const shown = restaurants.filter((r) => (!openOnly || restaurantOpen(r)) && restaurantMatches(r, key));

  // A failed pull to refresh keeps the list on screen and says why.
  const { error, data } = list;
  useEffect(() => {
    if (error && data) toast(error.message || S.genericError);
  }, [error, data]);

  return (
    <div className="compose-text pb-6">
      <header className="sticky top-0 z-20 bg-page/95 backdrop-blur-sm pt-safe">
        <div className="flex items-center gap-2 ps-2 pe-3 pt-5 pb-2.5">
          <button
            type="button"
            onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}
            className="shrink-0 p-2 rounded-full active:bg-surface2"
            aria-label={S.back}
          >
            <Icon name="back" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-extrabold">{S.foodTitle}</h1>
            <p className="text-[13px] text-muted mt-0.5">{offersPickup ? S.foodSubtitlePickup : S.foodSubtitle}</p>
          </div>
          {orderingOn && <CartButton count={itemCount(cart)} onClick={() => nav("/food/cart")} />}
        </div>
        {restaurants.length > 0 && (
          <>
            <div className="px-4 pb-2">
              <SearchPill
                value={query}
                onChange={setQuery}
                placeholder={S.foodSearchHint}
                aria-label={S.foodSearchHint}
              />
            </div>
            <FilterChipsRow
              items={[
                { value: false, label: S.foodFilterAll },
                { value: true, label: S.foodOpenNow },
              ]}
              selected={openOnly}
              onSelect={setOpenOnly}
              minTouchTarget
            />
          </>
        )}
      </header>
      <PullToRefresh onRefresh={list.refresh}>
        {list.loading && !list.data ? (
          <SkeletonRows />
        ) : list.error && !list.data ? (
          <MessageBox text={errorText(list.error)} onRetry={list.reload} />
        ) : restaurants.length === 0 ? (
          <MessageBox text={S.foodEmpty} />
        ) : shown.length === 0 ? (
          // Nothing typed: the filter alone emptied the list, so say that, not "no match for the search".
          <MessageBox text={key === "" ? S.foodNoneOpen : S.foodNoMatch} />
        ) : (
          <div className="px-4 pt-1 space-y-2.5">
            {list.offline && <OfflineBanner />}
            {shown.map((r) => (
              <RestaurantRow
                key={r.slug}
                restaurant={r}
                onClick={() => nav(`/food/restaurants/${encodeURIComponent(r.slug)}`)}
              />
            ))}
          </div>
        )}
      </PullToRefresh>
    </div>
  );
}

/** One restaurant (also on the search screen). */
export function RestaurantRow({ restaurant, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full text-start">
      <SurfaceCard className="flex items-center gap-3 p-3 active:bg-surface2">
        <RestaurantLogo url={restaurant.logo_url} size={56} />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold truncate">{restaurantName(restaurant)}</p>
            <RestaurantRating rating={restaurant.rating} />
          </div>
          {restaurant.address?.trim() && (
            <p dir="auto" className="text-[13px] text-muted truncate">
              {restaurant.address}
            </p>
          )}
          <div className="flex items-center gap-2">
            <OpenBadge restaurant={restaurant} />
            <span className="text-xs text-muted">{orderTypeTexts(restaurant).join(" · ")}</span>
          </div>
        </div>
      </SurfaceCard>
    </button>
  );
}
