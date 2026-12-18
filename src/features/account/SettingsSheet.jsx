import { useId } from "react";
import { useNavigate } from "react-router-dom";
import { isReviewer } from "../../components/RequireReviewer.jsx";
import Icon from "../../components/Icon.jsx";
import MenuRow from "../../components/MenuRow.jsx";
import { Badge, GoldButton, Modal, SurfaceCard } from "../../components/ui.jsx";
import { MY_LISTINGS_PATH } from "../../lib/market";
import { S } from "../../lib/strings";

export const PLAY_URL = "https://play.google.com/store/apps/details?id=com.aghourservices";

/**
 * «الإعدادات» (Android SettingsSheet): everything that used to be حسابي's long menu, grouped. The
 * subscription card and the plans rows (plans flag), the review queue (reviewers) and the Play Store
 * row are web-only. Each row closes the sheet first; the dialogs it opens (appearance, about, logout)
 * belong to حسابي.
 */
export default function SettingsSheet({ user, plansOn, plan, onClose, onAppearance, onAbout, onLogout }) {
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

        {plansOn && (
          <div className="px-4 pb-2">
            {plan.loading ? (
              <div className="h-24 rounded-2xl bg-surface2 animate-pulse" aria-label={S.loading} />
            ) : plan.data ? (
              <SubscriptionCard data={plan.data} onPlans={go("/plans")} />
            ) : null}
          </div>
        )}

        {/* TODO(feat/food-orders): «طلباتي» first, while food ordering is on. */}
        <MenuRow icon="shoppingBag" label={S.marketMyListings} onClick={go(MY_LISTINGS_PATH)} />
        <MenuRow icon="favoriteBorder" label={S.favoritesTitle} onClick={go("/favorites")} />
        {plansOn && <MenuRow icon="card" label={S.subscriptionAndPlans} onClick={go("/plans")} />}
        {plansOn && <MenuRow icon="payments" label={S.paymentsHistory} onClick={go("/payments")} />}
        {isReviewer(user) && <MenuRow icon="verified" label={S.reviewQueue} onClick={go("/review")} />}
        <Divider />
        <MenuRow icon="bell" label={S.notifications} onClick={go("/notifications")} />
        <MenuRow icon="palette" label={S.appearanceMenu} onClick={then(onAppearance)} />
        <MenuRow icon="lock" label={S.changePassword} onClick={go("/change-password")} />
        <Divider />
        {/* TODO(feat/support-contact-us): support, Facebook, WhatsApp and rate-the-app rows go here. */}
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
