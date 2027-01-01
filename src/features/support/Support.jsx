import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { track } from "../../lib/analytics";
import { supportAvailable, useAppConfig, useRefreshFeatures } from "../../lib/appConfig";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { isSupporter } from "../../lib/supporter";
import CopyButton from "../../components/CopyButton";
import Icon from "../../components/Icon.jsx";
import { PalmMark } from "../../components/UserName";
import { MessageBox, ScreenTitle, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";

/**
 * ادعمنا: the InstaPay and Vodafone Cash accounts set in the dashboard, each with a copy button,
 * the way to the supporter plans, and the thank-you message (Android ui/support/SupportScreen.kt). Entry points show only while support is available; a link opened after it was switched off
 * shows a message. While the config is unknown the screen waits (only a known "off" closes it).
 */
export default function Support() {
  useRefreshFeatures();
  const config = useAppConfig();
  const support = config && supportAvailable(config.support);

  useEffect(() => {
    track("support_opened");
  }, []);

  return (
    <div className="pb-8">
      <ScreenTitle title={S.supportTitle} />
      {!config ? (
        <SkeletonRows count={3} />
      ) : !support ? (
        <MessageBox text={S.featureUnavailable} />
      ) : (
        <div className="px-5 py-3 space-y-3.5">
          <div className="mx-auto size-[72px] rounded-full bg-primary/12 flex items-center justify-center">
            <Icon name="favoriteBorder" size={36} className="text-primary" />
          </div>
          <h2 className="text-xl font-black text-center">{S.supportHeadline}</h2>
          {support.message && <p className="text-center text-lg">{support.message}</p>}
          <p className="text-center text-muted">{S.supportOptional}</p>
          <SupporterCard />
          {support.instapay && (
            <AccountCard icon="wallet" title={S.supportInstapay} account={support.instapay} method="instapay">
              {support.instapay_link && (
                <a
                  href={support.instapay_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track("support_action", { method: "instapay", action: "open" })}
                  className="mt-2.5 h-12 rounded-xl border border-line text-ink font-semibold px-5 active:bg-surface2 flex items-center justify-center"
                >
                  {S.supportOpenInstapay}
                </a>
              )}
            </AccountCard>
          )}
          {support.vodafone_cash && (
            <AccountCard
              icon="phoneAndroid"
              title={S.supportVodafoneCash}
              account={support.vodafone_cash}
              method="vodafone_cash"
            />
          )}
          <p className="pt-1 text-center text-lg font-bold text-brand">{S.supportThanks}</p>
        </div>
      )}
    </div>
  );
}

/** One account: its value isolated left-to-right, and a copy button. */
function AccountCard({ icon, title, account, method, children }) {
  return (
    <SurfaceCard className="p-4">
      <div className="flex items-center gap-2.5">
        <Icon name={icon} className="text-brand" />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-muted">{title}</p>
          <p className="font-bold text-lg break-all">
            <bdi dir="ltr">{account}</bdi>
          </p>
        </div>
        <CopyButton text={account} onCopy={() => track("support_action", { method, action: "copy" })} />
      </div>
      {children}
    </SurfaceCard>
  );
}

/** Being a supporter is its own thing: a plan and a proof of payment. A plain transfer to the accounts is a gift. */
function SupporterCard() {
  const nav = useNavigate();
  const mine = isSupporter(useSession().user);
  return (
    <SurfaceCard className="p-4 flex items-center gap-3">
      <PalmMark className="size-8 shrink-0 text-dates" />
      <div className="flex-1 min-w-0">
        <p className="font-bold">{mine ? S.supporter.active : S.supporter.joinTitle}</p>
        {!mine && <p className="text-sm text-muted">{S.supporter.joinBody}</p>}
      </div>
      <button
        type="button"
        onClick={() => nav(mine ? "/support/status" : "/support/plans")}
        className="shrink-0 rounded-lg px-2 py-2 font-semibold text-brand active:bg-surface2"
      >
        {mine ? S.supporter.mineAction : S.supporter.joinAction}
      </button>
    </SurfaceCard>
  );
}
