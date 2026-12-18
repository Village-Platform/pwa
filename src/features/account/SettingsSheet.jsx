import { useId } from "react";
import { useNavigate } from "react-router-dom";
import { isReviewer } from "../../components/RequireReviewer.jsx";
import Icon from "../../components/Icon.jsx";
import MenuRow from "../../components/MenuRow.jsx";
import { Modal } from "../../components/ui.jsx";
import { track } from "../../lib/analytics";
import { useContact, useSupport } from "../../lib/appConfig";
import { whatsappUrl } from "../../lib/format";
import { MY_LISTINGS_PATH } from "../../lib/market";
import { S } from "../../lib/strings";

export const PLAY_URL = "https://play.google.com/store/apps/details?id=com.aghourservices";

/**
 * «الإعدادات» (Android SettingsSheet): everything that used to be حسابي's long menu, grouped. The
 * review queue (reviewers) and the Play Store row are web-only. Each row closes the sheet first; the
 * dialogs it opens (appearance, about, logout) belong to حسابي.
 */
export default function SettingsSheet({ user, foodOrderingOn, onClose, onAppearance, onAbout, onLogout }) {
  const nav = useNavigate();
  const titleId = useId();
  const go = (to) => () => {
    onClose();
    nav(to);
  };
  const then = (fn) => () => {
    onClose();
    fn();
  };
  return (
    <Modal sheet labelledBy={titleId} onClose={onClose}>
      <div className="overflow-y-auto pt-4 pb-4">
        <div className="flex items-center gap-2 px-5 pb-2">
          <h3 id={titleId} className="flex-1 text-lg font-bold">
            {S.settings}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={S.close}
            className="w-10 h-10 shrink-0 rounded-full bg-surface2 grid place-items-center active:opacity-80"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        {foodOrderingOn && <MenuRow icon="receipt" label={S.foodMyOrders} onClick={go("/food/orders")} />}
        <MenuRow icon="shoppingBag" label={S.marketMyListings} onClick={go(MY_LISTINGS_PATH)} />
        <MenuRow icon="favoriteBorder" label={S.favoritesTitle} onClick={go("/favorites")} />
        {isReviewer(user) && <MenuRow icon="verified" label={S.reviewQueue} onClick={go("/review")} />}
        <Divider />
        <MenuRow icon="bell" label={S.notifications} onClick={go("/notifications")} />
        <MenuRow icon="palette" label={S.appearanceMenu} onClick={then(onAppearance)} />
        <MenuRow icon="lock" label={S.changePassword} onClick={go("/change-password")} />
        <Divider />
        <ReachUsRows onSupport={go("/support")} />
        {/* Stands in for Android's «قيّم التطبيق» on the web. */}
        <MenuRow icon="android" label={S.androidApp} href={PLAY_URL} />
        <Divider />
        <MenuRow icon="info" label={S.aboutApp} onClick={then(onAbout)} />
        <MenuRow icon="logout" label={S.logout} onClick={then(onLogout)} danger />
        {/* Rare and irreversible: quieter than logout, but it has to stay reachable. */}
        <button
          type="button"
          onClick={go("/delete-account")}
          className="mx-2 mt-1 px-3 py-2 rounded-lg text-sm text-bad active:bg-surface2"
        >
          {S.deleteAccount}
        </button>
      </div>
    </Modal>
  );
}

function Divider() {
  return <div className="h-px bg-line mx-5 my-1" />;
}

/**
 * Support, the Facebook page and WhatsApp (Android ReachUsRows), each only while the server sends its
 * value; nothing when none is set.
 */
export function ReachUsRows({ onSupport }) {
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
