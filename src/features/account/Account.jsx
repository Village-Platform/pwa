import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ThemeDialog from "./ThemeDialog.jsx";
import SettingsSheet, { PLAY_URL, ReachUsRows } from "./SettingsSheet.jsx";
import { Api } from "../../api/endpoints";
import { track } from "../../lib/analytics";
import { useContact, useSupport } from "../../lib/appConfig";
import { useLoad } from "../../lib/hooks";
import { firmStatusLabel, firmStatusTone, relativeTime } from "../../lib/format";
import { detachPush } from "../../lib/push";
import { session, useSession } from "../../lib/session";
import { useFoodFlags } from "../../lib/food/flags";
import { APP_VERSION } from "../../lib/version";
import { S } from "../../lib/strings";
import { openAddSheet } from "../../components/AddSheet.jsx";
import FirmTile from "../../components/FirmTile.jsx";
import Icon from "../../components/Icon.jsx";
import ImageViewer from "../../components/ImageViewer.jsx";
import InstallBanner from "../../components/InstallBanner.jsx";
import MenuRow from "../../components/MenuRow.jsx";
import ProfileCover from "../../components/ProfileCover.jsx";
import { ProfileStat, ProfileTab } from "../../components/ProfileParts.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import SupportCard from "../support/SupportCard.jsx";
import {
  AlertBox,
  Badge,
  BrandLogo,
  CheckLine,
  Dialog,
  ErrorBanner,
  GhostButton,
  GoldButton,
  NewsRow,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
  VerifiedBadge,
} from "../../components/ui.jsx";

/** The tabs preview the newest items; «إدارة» opens the full, paged list (Android PROFILE_PREVIEW). */
const PREVIEW = 10;
const AVATAR = 100;

/** حسابي: the social profile or the guest sign-in prompt, plus the dialogs both share. */
export default function Account() {
  const { user } = useSession();
  const [about, setAbout] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  return (
    <div className="pb-8">
      {user ? (
        <Profile user={user} onAbout={() => setAbout(true)} onAppearance={() => setThemeOpen(true)} />
      ) : (
        <GuestProfile onAbout={() => setAbout(true)} onAppearance={() => setThemeOpen(true)} />
      )}
      {themeOpen && <ThemeDialog onClose={() => setThemeOpen(false)} />}
      {about && (
        <AlertBox body={`${S.aboutAppBody}\n${APP_VERSION}`} onClose={() => setAbout(false)}>
          <div className="flex justify-center mb-3">
            <BrandLogo className="h-[110px]" />
          </div>
        </AlertBox>
      )}
    </div>
  );
}

/** What a guest sees: why to sign in, and the settings that work without an account. */
function GuestProfile({ onAbout, onAppearance }) {
  const nav = useNavigate();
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
        <section className="space-y-2">
          <h3 className="text-sm text-muted ps-1">{S.sectionApp}</h3>
          <SurfaceCard className="overflow-hidden divide-y divide-line">
            <MenuRow icon="bell" label={S.notifications} onClick={() => nav("/notifications")} />
            <MenuRow icon="palette" label={S.appearanceMenu} onClick={onAppearance} />
            <MenuRow icon="android" label={S.androidApp} href={PLAY_URL} />
            <MenuRow icon="info" label={S.aboutApp} onClick={onAbout} />
          </SurfaceCard>
        </section>
        <GuestReachUs />
      </div>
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
 * The signed-in profile (Android SocialProfile): cover, picture, name, counts, then tabs for the
 * user's firms, the firms they saved and their posts. Settings live behind the gear.
 */
function Profile({ user, onAbout, onAppearance }) {
  const nav = useNavigate();
  const foodOrderingOn = useFoodFlags().ordering === true;
  const [tab, setTab] = useState("firms");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const back = () => (history.length > 1 ? nav(-1) : nav("/"));

  // Each time the profile is shown: role, picture and counts may have changed on the server. Each list
  // that fails shows as empty; only when all three fail is there a retry instead of zeros.
  const profile = useLoad(async () => {
    Api.me()
      .then((r) => session.setUser(r.data))
      .catch(() => {});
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
        onBack={back}
        actions={
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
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
          <div className="bg-page p-1 rounded-full">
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
        <div className="flex items-center gap-1.5 mt-2 min-w-0">
          <h1 className="text-2xl font-extrabold truncate">{user.name}</h1>
          {/* From GET /me (refreshed above). */}
          <VerifiedBadge verified={user.verified} size={22} />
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

      {settingsOpen && (
        <SettingsSheet
          user={user}
          foodOrderingOn={foodOrderingOn}
          onClose={() => setSettingsOpen(false)}
          onAppearance={onAppearance}
          onAbout={onAbout}
          onLogout={() => setConfirmLogout(true)}
        />
      )}
      {viewing && user.avatar_url && <ImageViewer urls={[user.avatar_url]} onClose={() => setViewing(false)} />}
      {confirmLogout && (
        <Dialog
          danger
          title={S.logoutConfirmTitle}
          body={S.logoutConfirmBody}
          confirm={S.logout}
          onCancel={() => setConfirmLogout(false)}
          onConfirm={async () => {
            setConfirmLogout(false);
            // Like Android: while the user's token still works, detach this device from them so it stops
            // getting their personal pushes. Does nothing when push is off.
            await detachPush();
            session.clear();
          }}
        />
      )}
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
  const support = useSupport();
  const contact = useContact();
  if (!support && !contact?.facebook_url && !contact?.whatsapp) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm text-muted ps-1">{S.sectionSupport}</h3>
      <SurfaceCard className="overflow-hidden divide-y divide-line">
        <ReachUsRows onSupport={() => nav("/support")} />
      </SurfaceCard>
    </section>
  );
}
