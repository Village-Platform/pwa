import { useState } from "react";
import ThemeDialog from "./ThemeDialog.jsx";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { isReviewer } from "../../components/RequireReviewer.jsx";
import { useLoad } from "../../lib/hooks";
import { detachPush } from "../../lib/push";
import { session, useSession } from "../../lib/session";
import { useFlag } from "../../lib/features";
import { APP_VERSION } from "../../lib/version";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import InstallBanner from "../../components/InstallBanner.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import {
  AlertBox,
  Badge,
  VerifiedBadge,
  BrandMark,
  CheckLine,
  DangerButton,
  Dialog,
  ErrorBanner,
  GhostButton,
  GoldButton,
  ScreenTitle,
  SurfaceCard,
} from "../../components/ui.jsx";

const PLAY_URL = "https://play.google.com/store/apps/details?id=com.aghourservices";

/** حسابي: the profile or the guest sign-in prompt, plus the dialogs both share (about, appearance). */
export default function Account() {
  const { user } = useSession();
  const [about, setAbout] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  return (
    <div className="pb-8">
      {/* A pushed screen now (opened from the Home / Explore avatar), so it has a back button. */}
      <ScreenTitle title={S.tabAccount} />
      {user ? (
        <Profile user={user} onAbout={() => setAbout(true)} onAppearance={() => setThemeOpen(true)} />
      ) : (
        <GuestProfile onAbout={() => setAbout(true)} onAppearance={() => setThemeOpen(true)} />
      )}
      {themeOpen && <ThemeDialog onClose={() => setThemeOpen(false)} />}
      {about && (
        <AlertBox body={`${S.aboutAppBody}\n${APP_VERSION}`} onClose={() => setAbout(false)}>
          <div className="flex justify-center mb-3">
            <BrandMark className="h-24" />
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
    <div className="px-5 pt-2 space-y-4">
      <div className="flex justify-center">
        <BrandMark className="h-28" />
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
      <InstallBanner />
      <SurfaceCard className="overflow-hidden divide-y divide-line">
        <Row icon="bell" label={S.notifications} onClick={() => nav("/notifications")} />
        <Row icon="palette" label={S.appearanceMenu} onClick={onAppearance} />
        <Row icon="android" label={S.androidApp} href={PLAY_URL} />
        <Row icon="info" label={S.aboutApp} onClick={onAbout} />
      </SurfaceCard>
    </div>
  );
}

/** Signed-in menu; reviewers and the plans flag add rows, so the list differs per user. */
function Profile({ user, onAbout, onAppearance }) {
  const nav = useNavigate();
  const plansOn = useFlag("plans");
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Each time the profile is shown: role / subscription / firms may have changed on the server.
  // A failure shows a retry instead of zeros: "0 firms" and "Subscribe now" would be wrong for an owner
  // with an active plan.
  const profile = useLoad(async () => {
    Api.me()
      .then((r) => session.setUser(r.data))
      .catch(() => {});
    const [firms, subs] = await Promise.all([
      Api.myFirms({ perPage: 1 }),
      plansOn ? Api.subscriptions({ perPage: 50 }).then((r) => r.data) : [],
    ]);
    return {
      firmCount: firms.meta?.total ?? firms.data.length,
      firstFirmName: firms.data[0]?.name ?? null,
      current: subs.find((s) => s.state === "current") || null,
      // `status` is what is stored; `state` is derived from dates and may not say "pending".
      pending: subs.find((s) => s.status === "pending" || s.state === "pending") || null,
    };
  }, [user.id, plansOn]);
  const data = profile.data;

  return (
    <>
      <div className="flex items-center gap-3 px-5 pt-3 pb-3.5 border-b border-line">
        <UserAvatar user={user} />
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="font-bold text-lg truncate">{user.name}</p>
            {/* From GET /me (refreshed above), never from the subscription. */}
            <VerifiedBadge verified={user.verified} size={22} />
          </div>
          <p className="text-sm text-muted" dir="ltr" style={{ textAlign: "right" }}>
            {user.email || user.phone}
          </p>
          {user.role === "super_admin" && <Badge tone="brand">{S.roleSuperAdmin}</Badge>}
        </div>
      </div>

      <div className="p-4 space-y-3.5">
        {!data && profile.error ? (
          <ErrorBanner error={profile.error} onRetry={profile.reload} />
        ) : plansOn && !data ? (
          <div className="h-24 rounded-2xl bg-surface2 animate-pulse" aria-label={S.loading} />
        ) : plansOn ? (
          <SubscriptionCard data={data} onPlans={() => nav("/plans")} />
        ) : null}
        <InstallBanner />
        <SurfaceCard className="overflow-hidden divide-y divide-line">
          <Row
            icon="storefront"
            label={S.myFirms}
            trailing={data ? String(data.firmCount) : null}
            onClick={() => nav("/my-firms")}
          />
          <Row icon="favorite" label={S.favoritesTitle} onClick={() => nav("/favorites")} />
          {isReviewer(user) && <Row icon="verified" label={S.reviewQueue} onClick={() => nav("/review")} />}
          <Row icon="addBusiness" label={S.addFirm} onClick={() => nav("/firms/new")} />
          <Row icon="news" label={S.myArticles} onClick={() => nav("/my-articles")} />
          <Row icon="postAdd" label={S.addArticle} onClick={() => nav("/articles/new")} />
          {plansOn && <Row icon="card" label={S.subscriptionAndPlans} onClick={() => nav("/plans")} />}
          {plansOn && <Row icon="payments" label={S.paymentsHistory} onClick={() => nav("/payments")} />}
          <Row icon="bell" label={S.notifications} onClick={() => nav("/notifications")} />
          <Row icon="palette" label={S.appearanceMenu} onClick={onAppearance} />
          <Row icon="person" label={S.editProfile} onClick={() => nav("/edit-profile")} />
          <Row icon="lock" label={S.changePassword} onClick={() => nav("/change-password")} />
          <Row icon="android" label={S.androidApp} href={PLAY_URL} />
          <Row icon="info" label={S.aboutApp} onClick={onAbout} />
          <Row icon="deleteForever" label={S.deleteAccount} onClick={() => nav("/delete-account")} />
        </SurfaceCard>
        <DangerButton className="w-full" onClick={() => setConfirmLogout(true)}>
          {S.logout}
        </DangerButton>
      </div>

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

/** Current plan with days left, a pending request, or a call to subscribe (Android SubscriptionCard). */
function SubscriptionCard({ data, onPlans }) {
  const { current, pending, firstFirmName } = data;
  const total = Math.max(current?.plan.duration_days || 1, 1);
  const left = Math.min(Math.max(current?.days_left ?? 0, 0), total);
  return (
    <SurfaceCard className="p-4">
      <div className="flex items-center gap-2">
        <p className="font-bold flex-1 truncate">{firstFirmName || S.subscriptionAndPlans}</p>
        {current ? <Badge>{S.subscriptionActive}</Badge> : pending ? <Badge tone="gold">{S.underReview}</Badge> : null}
      </div>
      <div className="mt-2.5">
        {current ? (
          <div className="rounded-[10px] bg-primary/10 p-3">
            <div className="flex text-sm font-bold">
              <span className="flex-1">{S.planNamed(current.plan.name)}</span>
              <span className="font-normal">{S.daysLeft(left)}</span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-line overflow-hidden">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(left / total) * 100}%` }} />
            </div>
          </div>
        ) : pending ? (
          <p className="text-muted text-sm">{S.paymentSentBody}</p>
        ) : (
          <>
            <p className="text-muted text-sm">{S.noSubscription}</p>
            <GoldButton className="w-full mt-2.5" onClick={onPlans}>
              {S.subscribeNow}
            </GoldButton>
          </>
        )}
      </div>
    </SurfaceCard>
  );
}

/** One menu row: a button, or an external link when `href` is set (Play Store). */
function Row({ icon, label, onClick, href, trailing }) {
  const inner = (
    <>
      <Icon name={icon} className="text-brand" />
      <span className="flex-1 font-semibold">{label}</span>
      {trailing && <span className="text-muted">{trailing}</span>}
      <Icon name="chevron" className="text-muted" />
    </>
  );
  const cls = "w-full flex items-center gap-3 px-3.5 py-3.5 text-start active:bg-surface2";
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {inner}
    </a>
  ) : (
    <button onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}
