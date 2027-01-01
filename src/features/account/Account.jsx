import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ThemeDialog from "./ThemeDialog.jsx";
import { AboutDialog, PLAY_URL, ReachUsRows, useHasReachUs } from "./Settings";
import { Api } from "../../api/endpoints";
import { track } from "../../lib/analytics";
import { useSupport } from "../../lib/appConfig";
import { useLoad } from "../../lib/hooks";
import { firmStatusLabel, firmStatusTone, relativeTime } from "../../lib/format";
import { useSession } from "../../lib/session";
import { useFoodFlags } from "../../lib/food/flags";
import { MY_LISTINGS_PATH } from "../../lib/market";
import { S } from "../../lib/strings";
import { refreshMe, shownSupporter } from "../../lib/supporter";
import { openAddSheet } from "../../components/AddSheet.jsx";
import FirmTile from "../../components/FirmTile.jsx";
import Icon from "../../components/Icon.jsx";
import ImageViewer from "../../components/ImageViewer";
import InstallBanner from "../../components/InstallBanner.jsx";
import MenuRow from "../../components/MenuRow.jsx";
import { isReviewer } from "../../components/RequireReviewer.jsx";
import ProfileCover from "../../components/ProfileCover.jsx";
import { ProfileStat, ProfileTab } from "../../components/ProfileParts.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import UserName, { supporterRing, SupporterTag } from "../../components/UserName";
import { useToRateDot } from "../food/useToRateDot";
import SupportCard from "../support/SupportCard.jsx";
import {
  Badge,
  BrandLogo,
  CheckLine,
  ErrorBanner,
  GhostButton,
  GoldButton,
  NewsRow,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
} from "../../components/ui.jsx";

/** The tabs preview the newest items; «إدارة» opens the full, paged list (Android PROFILE_PREVIEW). */
const PREVIEW = 10;
const AVATAR = 100;

/** حسابي: the social profile or the guest sign-in prompt. */
export default function Account() {
  const { user } = useSession();
  return <div className="pb-8">{user ? <Profile user={user} /> : <GuestProfile />}</div>;
}

/** What a guest sees: why to sign in, and the settings that work without an account. */
function GuestProfile() {
  const nav = useNavigate();
  const guestOrdering = useFoodFlags().guestOrdering === true;
  const [about, setAbout] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const toRate = useToRateDot(guestOrdering, null);
  return (
    <>
      {/* A pushed screen (opened from the Home / Explore avatar), so it has a back button. */}
      <ScreenTitle title={S.tabAccount} />
      <div className="px-5 pt-2 space-y-4">
        <div className="flex justify-center">
          <BrandLogo className="h-28" />
        </div>
        <h2 className="text-2xl font-black">{S.guestProfileTitle}</h2>
        <p className="text-muted">{S.guestProfileBodyFull}</p>
        <div className="space-y-2">
          <CheckLine>{S.benefitFirms}</CheckLine>
          <CheckLine>{S.benefitNotifications}</CheckLine>
          <CheckLine>{S.benefitFree}</CheckLine>
        </div>
        <GoldButton className="w-full" onClick={() => nav("/login", { state: { from: "/account" } })}>
          {S.login}
        </GoldButton>
        <GhostButton className="w-full" onClick={() => nav("/register", { state: { from: "/account" } })}>
          {S.register}
        </GhostButton>
        <ProfileSupportCard />
        <InstallBanner />
        {guestOrdering && (
          <SurfaceCard className="overflow-hidden">
            <MenuRow
              icon="receipt"
              label={S.foodMyOrders}
              dot={toRate && S.foodToRate}
              onClick={() => nav("/food/orders")}
            />
          </SurfaceCard>
        )}
        <section className="space-y-2">
          <h3 className="text-sm text-muted ps-1">{S.sectionApp}</h3>
          <SurfaceCard className="overflow-hidden divide-y divide-line">
            <MenuRow icon="bell" label={S.notifications} onClick={() => nav("/notifications")} />
            <MenuRow icon="palette" label={S.appearanceMenu} onClick={() => setThemeOpen(true)} />
            <MenuRow icon="android" label={S.androidApp} href={PLAY_URL} />
            <MenuRow icon="article" label={S.guideTitle} onClick={() => nav("/guide")} />
            <MenuRow icon="info" label={S.aboutApp} onClick={() => setAbout(true)} />
          </SurfaceCard>
        </section>
        <GuestReachUs />
      </div>
      {themeOpen && <ThemeDialog onClose={() => setThemeOpen(false)} />}
      {about && <AboutDialog onClose={() => setAbout(false)} />}
    </>
  );
}

/** A tolerated call (Android: a failed list shows as empty / 0): `{ page }` or `{ error }`. */
const settle = (p) =>
  p.then(
    (page) => ({ page }),
    (error) => ({ error }),
  );

/**
 * The signed-in profile (Android SocialProfile): cover, picture, name, counts, shortcuts to the user's
 * own content, then tabs for their firms, the firms they saved and their posts. The gear opens /settings.
 */
function Profile({ user }) {
  const nav = useNavigate();
  const foodOrderingOn = useFoodFlags().ordering === true;
  const toRate = useToRateDot(foodOrderingOn, user.id);
  const supportOn = !!useSupport();
  const [tab, setTab] = useState("firms");
  const [viewing, setViewing] = useState(false);
  const back = () => (history.length > 1 ? nav(-1) : nav("/"));

  // Each time the profile is shown: role, picture and counts may have changed on the server. Each list
  // that fails shows as empty; only when all three fail is there a retry instead of zeros.
  const profile = useLoad(async () => {
    refreshMe().catch(() => {});
    const results = await Promise.all([
      settle(Api.myFirms({ perPage: 50 })),
      settle(Api.myArticles({ perPage: 50 })),
      settle(Api.favoriteFirms({ perPage: PREVIEW })),
    ]);
    if (results.every((r) => r.error)) throw results[0].error;
    const [firms, posts, favorites] = results.map((r) => r.page);
    const total = (page) => page?.meta?.total ?? page?.data.length ?? 0;
    return {
      firms: firms?.data ?? [],
      firmsTotal: total(firms),
      posts: posts?.data ?? [],
      postsTotal: total(posts),
      favorites: favorites?.data ?? [],
      favoritesTotal: total(favorites),
    };
  }, [user.id]);

  const data = profile.data;
  const count = (n) => (data ? n : "–");

  return (
    <>
      <ProfileCover
        height={170}
        supporter={!!shownSupporter(user)}
        onBack={back}
        actions={
          <button
            type="button"
            onClick={() => nav("/settings")}
            aria-label={S.settings}
            className="w-10 h-10 rounded-full bg-black/35 text-white grid place-items-center backdrop-blur-sm"
          >
            <Icon name="settings" />
          </button>
        }
      />

      <div className="px-4 -mt-[50px] relative">
        <div className="relative inline-block">
          {/* A circle in a 4 px ring of the page colour (Android AccountScreen). */}
          <div className={`bg-page p-1 rounded-full ${supporterRing(user)}`}>
            <button
              type="button"
              // With a picture it opens full screen; without one, Edit profile (where it is set).
              onClick={user.avatar_url ? () => setViewing(true) : () => nav("/edit-profile")}
              aria-label={user.avatar_url ? S.viewPhoto : S.changePhoto}
              className="block rounded-full"
            >
              <UserAvatar user={user} size={AVATAR - 8} round />
            </button>
          </div>
          <button
            type="button"
            onClick={() => nav("/edit-profile")}
            aria-label={S.changePhoto}
            className="absolute bottom-0 end-0 size-[30px] rounded-full bg-surface border border-line grid place-items-center active:bg-surface2"
          >
            <Icon name="camera" size={16} />
          </button>
        </div>
        <div className="mt-2">
          {/* From GET /me (refreshed above). */}
          <UserName user={user} as="h1" size={22} explain className="text-2xl font-extrabold" />
          <SupporterTag user={user} />
        </div>
        <p className="text-sm text-muted">
          <span dir="ltr" style={{ unicodeBidi: "isolate" }}>
            {user.phone || user.email}
          </span>
        </p>
        {user.role === "super_admin" && (
          <div className="mt-1">
            <Badge tone="brand">{S.roleSuperAdmin}</Badge>
          </div>
        )}
      </div>

      <div className="px-4 mt-3 space-y-3">
        <SurfaceCard className="flex items-center py-3">
          <ProfileStat count={count(data?.firmsTotal)} label={S.statFirms} onClick={() => setTab("firms")} />
          <div className="w-px h-8 bg-line" />
          <ProfileStat
            count={count(data?.favoritesTotal)}
            label={S.statFavorites}
            onClick={() => setTab("favorites")}
          />
          <div className="w-px h-8 bg-line" />
          <ProfileStat count={count(data?.postsTotal)} label={S.statPosts} onClick={() => setTab("posts")} />
        </SurfaceCard>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => nav("/edit-profile")}
            className="flex-[1.2] h-11 rounded-xl bg-primary text-onPrimary font-bold flex items-center justify-center gap-1.5 active:opacity-90"
          >
            <Icon name="edit" size={18} />
            {S.editProfile}
          </button>
          <button
            type="button"
            onClick={openAddSheet}
            className="flex-1 h-11 rounded-xl bg-surface border border-line font-bold flex items-center justify-center gap-1.5 active:bg-surface2"
          >
            <Icon name="addCircle" size={18} className="text-brand" />
            {S.addNew}
          </button>
        </div>
        <SurfaceCard className="overflow-hidden divide-y divide-line">
          {foodOrderingOn && (
            <MenuRow
              icon="receipt"
              label={S.foodMyOrders}
              dot={toRate && S.foodToRate}
              onClick={() => nav("/food/orders")}
            />
          )}
          <MenuRow icon="shoppingBag" label={S.marketMyListings} onClick={() => nav(MY_LISTINGS_PATH)} />
          <MenuRow icon="favoriteBorder" label={S.favoritesTitle} onClick={() => nav("/favorites")} />
          {(supportOn || user.supporter) && (
            <MenuRow icon="volunteerActivism" label={S.supporter.statusTitle} onClick={() => nav("/support/status")} />
          )}
          {isReviewer(user) && <MenuRow icon="verifiedOutline" label={S.reviewQueue} onClick={() => nav("/review")} />}
        </SurfaceCard>
        <ProfileSupportCard />
        <InstallBanner />
      </div>

      <div role="tablist" className="flex mx-4 mt-3 border-b border-line">
        <ProfileTab on={tab === "firms"} icon="storefront" label={S.tabMyFirms} onSelect={() => setTab("firms")} />
        <ProfileTab
          on={tab === "favorites"}
          icon="favoriteBorder"
          label={S.tabFavorites}
          onSelect={() => setTab("favorites")}
        />
        <ProfileTab on={tab === "posts"} icon="article" label={S.tabMyPosts} onSelect={() => setTab("posts")} />
      </div>

      <div role="tabpanel" className="px-4 pt-3">
        {!data && profile.error ? (
          <ErrorBanner error={profile.error} onRetry={profile.reload} />
        ) : !data ? (
          <SkeletonRows count={3} />
        ) : tab === "firms" ? (
          <>
            {data.firms.length ? <ManageLink onClick={() => nav("/my-firms")} /> : <EmptyTab text={S.emptyMyFirms} />}
            <div className="grid grid-cols-2 gap-2.5">
              {data.firms.slice(0, PREVIEW).map((f) => (
                <FirmTile
                  key={f.id}
                  firm={f}
                  imageHeight={104}
                  onClick={() => nav(`/firms/${f.id}`)}
                  badge={<Badge tone={firmStatusTone(f.status)}>{firmStatusLabel(f, S)}</Badge>}
                />
              ))}
              <button
                type="button"
                onClick={() => nav("/firms/new")}
                className="min-h-[166px] rounded-2xl border-[1.5px] border-dashed border-line text-brand font-bold flex flex-col items-center justify-center gap-1 active:bg-surface2"
              >
                <Icon name="addCircle" size={30} />
                {S.addYourFirm}
              </button>
            </div>
          </>
        ) : tab === "favorites" ? (
          data.favorites.length ? (
            <>
              {/* Saved posts and listings are on the Favorites screen, beside the firms. */}
              <ManageLink onClick={() => nav("/favorites?tab=firms")} />
              <div className="grid grid-cols-2 gap-2.5">
                {data.favorites.map((f) => (
                  <FirmTile key={f.id} firm={f} imageHeight={104} onClick={() => nav(`/firms/${f.id}`)} />
                ))}
              </div>
            </>
          ) : (
            <EmptyTab text={S.emptyFavorites} />
          )
        ) : data.posts.length ? (
          <>
            <ManageLink onClick={() => nav("/my-articles")} />
            <div className="space-y-2.5">
              {data.posts.slice(0, PREVIEW).map((a) => (
                <NewsRow
                  key={a.id}
                  article={a}
                  relative={relativeTime(a.published_at)}
                  onClick={() => nav(`/news/${a.id}`)}
                />
              ))}
            </div>
          </>
        ) : (
          <EmptyTab text={S.emptyMyPosts} />
        )}
      </div>

      {viewing && user.avatar_url && <ImageViewer urls={[user.avatar_url]} onClose={() => setViewing(false)} />}
    </>
  );
}

function ManageLink({ onClick }) {
  return (
    <div className="flex justify-end mb-2">
      <button type="button" onClick={onClick} className="px-1.5 py-0.5 rounded-lg text-brand font-bold text-sm">
        {S.manage}
      </button>
    </div>
  );
}

function EmptyTab({ text }) {
  return <p className="text-muted text-center py-7">{text}</p>;
}

/** «ادعم أجهور الكبرى» on the profile and the guest screen, while support is offered. */
function ProfileSupportCard() {
  const nav = useNavigate();
  if (!useSupport()) return null;
  return (
    <SupportCard
      onOpen={() => {
        track("support_prompt", { placement: "profile", action: "open" });
        nav("/support");
      }}
    />
  );
}

/** The guest's «الدعم والتواصل» group (Android GuestProfile), hidden while the server sets none of it. */
function GuestReachUs() {
  const nav = useNavigate();
  if (!useHasReachUs()) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm text-muted ps-1">{S.sectionSupport}</h3>
      <SurfaceCard className="overflow-hidden divide-y divide-line">
        <ReachUsRows onSupport={() => nav("/support")} />
      </SurfaceCard>
    </section>
  );
}
