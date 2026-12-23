import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import InstallBanner from "../../components/InstallBanner.jsx";
import { ProfileAvatar } from "../../components/UserAvatar.jsx";
import { GhostButton, GoldButton, SurfaceCard } from "../../components/ui.jsx";
import { track } from "../../lib/analytics";
import { useCart } from "../../lib/food/cart";
import { greeting } from "../../lib/format";
import { useStories } from "../../lib/stories/store";
import { S } from "../../lib/strings";
import StoriesRow from "../stories/StoriesRow";
import { HomeFoodSlide, HomeFoodStrip } from "./HomeFood.jsx";
import { foodStrip } from "./homeFood";

/**
 * Home for a guest while guests may order (backend#372, Android GuestFoodHome): stories and food.
 * The rest of Home (firms, news, the market, notifications) needs an account, so it is not loaded: a
 * card says so and leads to signing in.
 */
export default function GuestFoodHome() {
  const nav = useNavigate();
  const cart = useCart();
  // The stories store does not load by itself. A failure shows nothing.
  const { reload: reloadStories } = useStories();
  useEffect(() => {
    void reloadStories();
  }, [reloadStories]);
  const openFood = (entry, path = "/food") => {
    track("food_opened", { entry });
    nav(path);
  };
  const from = { state: { from: "/" } };
  return (
    <div className="pt-safe pb-10">
      <div className="px-4 pt-3 flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-muted">{greeting(S)}</p>
          <h1 className="text-[30px] leading-10 font-extrabold text-ink truncate">{S.heyGuest}</h1>
        </div>
        <ProfileAvatar user={null} size={42} />
      </div>

      <StoriesRow />

      {/* HomeBanners' slide frame. */}
      <div className="px-4 pt-3.5">
        <div className="w-full aspect-2/1 rounded-2xl overflow-hidden relative">
          <HomeFoodSlide onOpen={() => openFood("home_card")} />
        </div>
      </div>
      <HomeFoodStrip
        strip={foodStrip({ ordering: true, signedIn: false, order: null, cart })}
        onOpen={() => openFood("home_card")}
        onOrder={() => {}}
        onCart={() => openFood("home_cart", "/food/cart")}
      />

      <div className="px-4 pt-4 space-y-4">
        <SurfaceCard className="p-4 space-y-3">
          <h2 className="text-lg font-extrabold">{S.guestHomeTitle}</h2>
          <p className="text-sm text-muted">{S.guestHomeBody}</p>
          <GoldButton className="w-full" onClick={() => nav("/login", from)}>
            {S.login}
          </GoldButton>
          <GhostButton className="w-full" onClick={() => nav("/register", from)}>
            {S.register}
          </GhostButton>
        </SurfaceCard>
      </div>
      <InstallBanner />
    </div>
  );
}
