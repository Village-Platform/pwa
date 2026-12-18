import { useState } from "react";
import ThemeDialog from "./ThemeDialog.jsx";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { isReviewer } from "../../components/RequireReviewer.jsx";
import { track } from "../../lib/analytics";
import { useContact, useSupport } from "../../lib/appConfig";
import { whatsappUrl } from "../../lib/format";
import { useLoad } from "../../lib/hooks";
import { detachPush } from "../../lib/push";
import { session, useSession } from "../../lib/session";
import { useFoodFlags } from "../../lib/food/flags";
import { APP_VERSION } from "../../lib/version";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import InstallBanner from "../../components/InstallBanner.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import SupportCard from "../support/SupportCard.jsx";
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
      <ProfileSupportCard />
      <InstallBanner />
      <SurfaceCard className="overflow-hidden divide-y divide-line">
        <Row icon="bell" label={S.notifications} onClick={() => nav("/notifications")} />
        <Row icon="palette" label={S.appearanceMenu} onClick={onAppearance} />
        <Row icon="android" label={S.androidApp} href={PLAY_URL} />
        <Row icon="info" label={S.aboutApp} onClick={onAbout} />
      </SurfaceCard>
      <ReachUs />
    </div>
  );
}

/** Signed-in menu; reviewers get an extra row, so the list differs per user. */
function Profile({ user, onAbout, onAppearance }) {
  const nav = useNavigate();
  const foodOrderingOn = useFoodFlags().ordering === true;
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Each time the profile is shown: role / firms may have changed on the server.
  // A failure shows a retry instead of a wrong "0 firms".
  const profile = useLoad(async () => {
    Api.me()
      .then((r) => session.setUser(r.data))
      .catch(() => {});
    const firms = await Api.myFirms({ perPage: 1 });
    return {
      firmCount: firms.meta?.total ?? firms.data.length,
      firstFirmName: firms.data[0]?.name ?? null,
    };
  }, [user.id]);
  const data = profile.data;

  return (
    <>
      <div className="flex items-center gap-3 px-5 pt-3 pb-3.5 border-b border-line">
        <UserAvatar user={user} />
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="font-bold text-lg truncate">{user.name}</p>
            {/* From GET /me (refreshed above). */}
            <VerifiedBadge verified={user.verified} size={22} />
          </div>
          <p className="text-sm text-muted" dir="ltr" style={{ textAlign: "right" }}>
            {user.email || user.phone}
          </p>
          {user.role === "super_admin" && <Badge tone="brand">{S.roleSuperAdmin}</Badge>}
        </div>
      </div>

      <div className="p-4 space-y-3.5">
        {!data && profile.error && <ErrorBanner error={profile.error} onRetry={profile.reload} />}
        <ProfileSupportCard />
        <InstallBanner />
        <SurfaceCard className="overflow-hidden divide-y divide-line">
          {foodOrderingOn && <Row icon="receipt" label={S.foodMyOrders} onClick={() => nav("/food/orders")} />}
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
          <Row icon="bell" label={S.notifications} onClick={() => nav("/notifications")} />
          <Row icon="palette" label={S.appearanceMenu} onClick={onAppearance} />
          <Row icon="person" label={S.editProfile} onClick={() => nav("/edit-profile")} />
          <Row icon="lock" label={S.changePassword} onClick={() => nav("/change-password")} />
          <Row icon="android" label={S.androidApp} href={PLAY_URL} />
          <Row icon="info" label={S.aboutApp} onClick={onAbout} />
          <Row icon="deleteForever" label={S.deleteAccount} onClick={() => nav("/delete-account")} />
        </SurfaceCard>
        <ReachUs />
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

/** «ادعم أجهور الكبرى» under the profile header or the sign-in buttons, while support is offered. */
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

/**
 * الدعم والتواصل (Android's ReachUsRows): support, the Facebook page and WhatsApp, each shown only
 * while the server sends its value. Hidden as a whole when none is set. The Play row above stands in
 * for "rate the app" on the web.
 */
function ReachUs() {
  const nav = useNavigate();
  const support = useSupport();
  const contact = useContact();
  if (!support && !contact) return null;
  return (
    <section className="space-y-2">
      <h2 className="px-1 text-sm font-bold text-muted">{S.sectionSupport}</h2>
      <SurfaceCard className="overflow-hidden divide-y divide-line">
        {support && <Row icon="volunteerActivism" label={S.supportMenu} onClick={() => nav("/support")} />}
        {contact?.facebook_url && (
          <Row
            icon="groups"
            label={S.contactFacebook}
            href={contact.facebook_url}
            onClick={() => track("contact_us", { channel: "facebook" })}
          />
        )}
        {contact?.whatsapp && (
          <Row
            icon="chat"
            label={S.contactWhatsapp}
            href={whatsappUrl(contact.whatsapp)}
            onClick={() => track("contact_us", { channel: "whatsapp" })}
          />
        )}
      </SurfaceCard>
    </section>
  );
}

/** One menu row: a button, or an external link when `href` is set (`onClick` then only tracks). */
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
    <a href={href} target="_blank" rel="noreferrer" onClick={onClick} className={cls}>
      {inner}
    </a>
  ) : (
    <button onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}
