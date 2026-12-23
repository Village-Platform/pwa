import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import ThemeDialog from "./ThemeDialog.jsx";
import MenuRow from "../../components/MenuRow.jsx";
import { AlertBox, BrandLogo, Dialog, ScreenTitle, SurfaceCard } from "../../components/ui.jsx";
import { track } from "../../lib/analytics";
import { useContact, useSupport } from "../../lib/appConfig";
import { whatsappUrl } from "../../lib/format";
import { detachPush } from "../../lib/push";
import { session } from "../../lib/session";
import { S } from "../../lib/strings";
import { APP_VERSION } from "../../lib/version";

export const PLAY_URL = "https://play.google.com/store/apps/details?id=com.aghourservices";

/**
 * «الإعدادات» (/settings), opened from the gear in حسابي: account, app and contact rows, then sign out
 * and, quieter, delete account. The user's own content (orders, listings, favorites) is on حسابي.
 */
export default function Settings() {
  const nav = useNavigate();
  const hasReachUs = useHasReachUs();
  const [about, setAbout] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const signingOut = useRef(false);

  const logout = async () => {
    setConfirmLogout(false);
    // Like Android: while the user's token still works, detach this device from them so it stops
    // getting their personal pushes. Does nothing when push is off.
    await detachPush();
    signingOut.current = true;
    nav("/account", { replace: true });
  };
  // Clear the session once this signed-in-only page is gone: while it shows, RequireUser would send the
  // user to Login. React Router navigates in a transition, which flushSync does not wait for.
  useLayoutEffect(
    () => () => {
      if (signingOut.current) session.clear();
    },
    [],
  );

  return (
    <div className="pb-10">
      <ScreenTitle title={S.settings} />
      <div className="px-5 pt-2 space-y-4">
        <Group title={S.sectionAccount}>
          <MenuRow icon="lock" label={S.changePassword} onClick={() => nav("/change-password")} />
        </Group>
        <Group title={S.sectionApp}>
          <MenuRow icon="bell" label={S.notifications} onClick={() => nav("/notifications")} />
          <MenuRow icon="palette" label={S.appearanceMenu} onClick={() => setThemeOpen(true)} />
          {/* Stands in for Android's «قيّم التطبيق» on the web. */}
          <MenuRow icon="android" label={S.androidApp} href={PLAY_URL} />
          <MenuRow icon="article" label={S.guideTitle} onClick={() => nav("/guide")} />
          <MenuRow icon="info" label={S.aboutApp} onClick={() => setAbout(true)} />
        </Group>
        {hasReachUs && (
          <Group title={S.sectionContact}>
            <ReachUsRows onSupport={() => nav("/support")} />
          </Group>
        )}
        <SurfaceCard className="overflow-hidden">
          <MenuRow icon="logout" label={S.logout} onClick={() => setConfirmLogout(true)} danger />
        </SurfaceCard>
        {/* Rare and irreversible: quieter than logout, but it has to stay reachable. */}
        <button
          type="button"
          onClick={() => nav("/delete-account")}
          className="px-3 py-2 rounded-lg text-sm text-bad active:bg-surface2"
        >
          {S.deleteAccount}
        </button>
      </div>

      {themeOpen && <ThemeDialog onClose={() => setThemeOpen(false)} />}
      {about && <AboutDialog onClose={() => setAbout(false)} />}
      {confirmLogout && (
        <Dialog
          danger
          title={S.logoutConfirmTitle}
          body={S.logoutConfirmBody}
          confirm={S.logout}
          onCancel={() => setConfirmLogout(false)}
          onConfirm={logout}
        />
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm text-muted ps-1">{title}</h2>
      <SurfaceCard className="overflow-hidden divide-y divide-line">{children}</SurfaceCard>
    </section>
  );
}

/** «عن التطبيق», with the version. Also opened from the guest's حسابي. */
export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <AlertBox body={`${S.aboutAppBody}\n${APP_VERSION}`} onClose={onClose}>
      <div className="flex justify-center mb-3">
        <BrandLogo className="h-[110px]" />
      </div>
    </AlertBox>
  );
}

/** The server sends at least one of the rows ReachUsRows shows. */
export function useHasReachUs() {
  const support = useSupport();
  const contact = useContact();
  return !!(support || contact?.facebook_url || contact?.whatsapp);
}

/**
 * Support, the Facebook page and WhatsApp (Android ReachUsRows), each only while the server sends its
 * value; nothing when none is set.
 */
export function ReachUsRows({ onSupport }: { onSupport: () => void }) {
  const support = useSupport();
  const contact = useContact();
  return (
    <>
      {support && <MenuRow icon="volunteerActivism" label={S.supportMenu} onClick={onSupport} />}
      {contact?.facebook_url && (
        <MenuRow
          icon="groups"
          label={S.contactFacebook}
          href={contact.facebook_url}
          onClick={() => track("contact_us", { channel: "facebook" })}
        />
      )}
      {contact?.whatsapp && (
        <MenuRow
          icon="chat"
          label={S.contactWhatsapp}
          href={whatsappUrl(contact.whatsapp)}
          onClick={() => track("contact_us", { channel: "whatsapp" })}
        />
      )}
    </>
  );
}
