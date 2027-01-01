import { useEffect } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import type { SupporterPlan } from "../../api/types";
import { track } from "../../lib/analytics";
import { arabicNumber, longDate } from "../../lib/format";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { daysText, isSupporter } from "../../lib/supporter";
import { CheckLine, ErrorBanner, GoldButton, ScreenTitle, SkeletonRows } from "../../components/ui.jsx";
import { BottomBar, DeadEnd } from "./parts";
import { useSupporterPlans } from "./useSupporterPlans";

/** What the plan allows at the same time. A maximum of 0, or one an older server does not send, is left out. */
const maximums = (plan: SupporterPlan) =>
  (
    [
      [plan.max_promotions, S.supporter.maxPromotions],
      [plan.max_home_banners, S.supporter.maxHomeBanners],
      [plan.max_firm_banners, S.supporter.maxFirmBanners],
    ] as const
  ).flatMap(([max, text]) => (max ? [text(arabicNumber(max))] : []));

/** «ادعم أجهور الكبرى»: what a supporter can do, and the plans. The choice is kept in the address. */
export default function SupporterPlans() {
  const nav = useNavigate();
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const { data, error, reload, methods } = useSupporterPlans();
  const shown = !!data && !data.open;
  useEffect(() => {
    if (shown) track("support_opened");
  }, [shown]);
  // One open request at a time: show it instead.
  if (data?.open) return <Navigate to="/support/status" replace />;

  const plans = data?.plans ?? [];
  const picked = plans.find((p) => String(p.id) === params.get("plan")) ?? plans[0];
  const until = isSupporter(user) ? user?.supporter?.until : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <ScreenTitle title={S.supporter.plansTitle} />
      {!data ? (
        error ? (
          <ErrorBanner error={error} onRetry={reload} />
        ) : (
          <SkeletonRows count={4} />
        )
      ) : !picked || !methods.length ? (
        <DeadEnd text={picked ? S.supporter.noMethods : S.supporter.noPlans} action={S.backToHome} to="/" />
      ) : (
        <>
          <div className="flex-1 space-y-5 px-4 pt-1 pb-5">
            <section className="space-y-2">
              <h2 className="font-bold">{S.supporter.can}</h2>
              <CheckLine>{S.supporter.canPromote}</CheckLine>
              {plans.some((p) => p.max_home_banners || p.max_firm_banners) && (
                <CheckLine>{S.supporter.canBanners}</CheckLine>
              )}
              <CheckLine>{S.supporter.canPost}</CheckLine>
            </section>
            <fieldset className="space-y-2.5">
              <legend className="mb-2.5 font-bold">{S.supporter.pickPlan}</legend>
              {plans.map((plan) => (
                <label
                  key={plan.id}
                  className={`flex items-center gap-3 rounded-[14px] border bg-surface p-3.5 has-focus-visible:ring-2 has-focus-visible:ring-primary ${
                    plan === picked ? "border-primary ring-1 ring-primary" : "border-line"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{plan.name}</span>
                    <span className="block text-xs text-muted">{daysText(plan.days)}</span>
                    {maximums(plan).map((text) => (
                      <span key={text} className="mt-0.5 block text-xs text-muted">
                        {text}
                      </span>
                    ))}
                  </span>
                  <span className="text-[22px] font-black">
                    {arabicNumber(plan.price)}{" "}
                    <span className="text-xs font-normal text-muted">{S.supporter.pound}</span>
                  </span>
                  <input
                    type="radio"
                    name="plan"
                    className="size-5 shrink-0 accent-primary"
                    checked={plan === picked}
                    onChange={() => setParams({ plan: String(plan.id) }, { replace: true })}
                  />
                </label>
              ))}
            </fieldset>
            {until && <p className="text-sm">{S.supporter.renewNote(longDate(until))}</p>}
            <p className="text-xs text-muted">{S.supporter.freeNote}</p>
          </div>
          <BottomBar>
            <GoldButton className="w-full" onClick={() => nav(`/support/pay?plan=${picked.id}`)}>
              {S.supporter.toPay}
            </GoldButton>
          </BottomBar>
        </>
      )}
    </div>
  );
}
