import { useEffect, useState, type ChangeEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import type { SupportConfig, SupporterPlan, SupportMethod } from "../../api/types";
import { track } from "../../lib/analytics";
import { refreshAppConfig } from "../../lib/appConfig";
import { arabicNumber } from "../../lib/format";
import { encodeImage, loadImage } from "../../lib/images";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { requestError, validTransactionNumber } from "../../lib/supporter";
import { useForm } from "../../lib/useForm";
import CopyButton from "../../components/CopyButton";
import Icon from "../../components/Icon.jsx";
import SubmissionSent from "../../components/SubmissionSent.jsx";
import { toast } from "../../components/Toast.jsx";
import {
  ErrorBanner,
  FieldLabel,
  FilterChipsRow,
  FormField,
  GoldButton,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
} from "../../components/ui.jsx";
import { BottomBar, DeadEnd } from "./parts";
import { useSupporterPlans } from "./useSupporterPlans";

const METHOD_LABEL = { instapay: S.supportInstapay, vodafone_cash: S.supportVodafoneCash };
/** Long side of the screenshot: enough to read a phone's whole screen. The server takes 4MB at most. */
const SCREENSHOT_PX = 2400;
const SCREENSHOT_BYTES = 4 * 1024 * 1024;

/** «الدفع» (/support/pay?plan=2): where to transfer, then the proof. */
export default function SupporterPay() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { data, error, reload, support, methods } = useSupporterPlans();
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <SubmissionSent
        title={S.supporter.sentTitle}
        body={S.supporter.sentBody(S.supporter.sentPending)}
        highlight={S.supporter.sentPending}
        primaryLabel={S.supporter.sentView}
        onPrimary={() => nav("/support/status", { replace: true })}
        onClose={() => nav("/", { replace: true })}
      />
    );
  }
  if (data?.open) return <Navigate to="/support/status" replace />;

  const plan = data?.plans.find((p) => String(p.id) === params.get("plan"));
  return (
    <div className="flex min-h-dvh flex-col">
      <ScreenTitle title={S.supporter.payTitle} />
      {!data ? (
        error ? (
          <ErrorBanner error={error} onRetry={reload} />
        ) : (
          <SkeletonRows count={4} />
        )
      ) : !plan ? (
        <DeadEnd text={S.supporter.planGone} action={S.supporter.otherPlans} to="/support/plans" />
      ) : !support || !methods.length ? (
        <DeadEnd text={S.supporter.noMethods} action={S.backToHome} to="/" />
      ) : (
        <PayForm plan={plan} support={support} methods={methods} onSent={() => setSent(true)} />
      )}
    </div>
  );
}

interface PayValues {
  /** What the person tapped; the first method until then. */
  payment_method: SupportMethod | null;
  transaction_number: string;
  screenshot: Blob | null;
  supporter_plan: number;
}

function PayForm({
  plan,
  support,
  methods,
  onSent,
}: {
  plan: SupporterPlan;
  support: SupportConfig;
  methods: SupportMethod[];
  onSent: () => void;
}) {
  const nav = useNavigate();
  // The number survives a reload of the tab on the way back from the bank's app.
  const draftKey = `aghour.supporterNumber.${useSession().user?.id}`;
  const [progress, setProgress] = useState<number | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const chosen = (v: PayValues) =>
    v.payment_method && methods.includes(v.payment_method) ? v.payment_method : methods[0];

  const form = useForm<PayValues, "sent" | "open">({
    initial: {
      payment_method: null,
      transaction_number: sessionStorage.getItem(draftKey) ?? "",
      screenshot: null,
      supporter_plan: plan.id,
    },
    validate: (v) => ({
      ...(!v.transaction_number.trim()
        ? { transaction_number: S.errorRequired }
        : !validTransactionNumber(v.transaction_number)
          ? { transaction_number: S.supporter.errorNumber }
          : {}),
      ...(v.screenshot ? {} : { screenshot: S.supporter.errorNoScreenshot }),
    }),
    submit: async (v) => {
      try {
        await Api.sendSupporterRequest(
          {
            planId: plan.id,
            method: chosen(v),
            transactionNumber: v.transaction_number.trim(),
            screenshot: v.screenshot!,
          },
          setProgress,
        );
        return "sent";
      } catch (e) {
        // Also what a retry gets when the first answer was lost on the way: the request is in.
        if (e instanceof ApiError && e.code === "supporter_request_open") return "open";
        // The account may have just been switched off: get the methods that are on now.
        if (e instanceof ApiError && e.details?.payment_method) refreshAppConfig(true);
        throw requestError(e);
      } finally {
        setProgress(null);
      }
    },
    onSuccess: (result, v) => {
      sessionStorage.removeItem(draftKey);
      if (result === "open") {
        toast(S.supporter.errorOpen);
        return nav("/support/status", { replace: true });
      }
      track("support_action", { method: chosen(v), action: "request" });
      onSent();
    },
  });
  const { values: f, set, errors } = form;
  const method = chosen(f);
  const account = support[method] ?? "";

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    setUnreadable(false);
    const bitmap = await loadImage(file, SCREENSHOT_PX);
    try {
      if (!bitmap) throw new Error("unreadable");
      set({ screenshot: await encodeImage(bitmap, { maxPx: SCREENSHOT_PX, maxBytes: SCREENSHOT_BYTES }) });
    } catch {
      setUnreadable(true);
    } finally {
      bitmap?.close?.();
    }
  };

  const screenshotError = unreadable ? S.errorImageUnreadable : errors.screenshot;
  return (
    <form
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        form.save();
      }}
    >
      <div className="flex-1 space-y-4 px-4 pt-1 pb-5">
        <div role="group" aria-label={S.supporter.method} className="-mx-4">
          <FilterChipsRow
            items={methods.map((m) => ({ value: m, label: METHOD_LABEL[m] }))}
            selected={method}
            onSelect={(m: SupportMethod) => set({ payment_method: m })}
          />
        </div>
        <FieldError text={errors.payment_method || errors.supporter_plan} />

        <SurfaceCard className="p-3.5">
          <p className="text-xs text-muted">{S.supporter.transfer}</p>
          <p className="text-[22px] font-black">{S.supporter.pounds(arabicNumber(plan.price))}</p>
          <p className="mt-2.5 text-xs text-muted">{S.supporter.to}</p>
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 font-bold break-all">
              <bdi dir="ltr" className="select-all">
                {account}
              </bdi>
            </p>
            <CopyButton
              key={method}
              text={account}
              onCopy={() => track("support_action", { method, action: "copy" })}
            />
          </div>
          {method === "instapay" && support.instapay_link && (
            <a
              href={support.instapay_link}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("support_action", { method, action: "open" })}
              className="mt-2.5 flex h-12 items-center justify-center rounded-xl border border-line px-5 font-semibold text-ink active:bg-surface2"
            >
              {S.supportOpenInstapay}
            </a>
          )}
        </SurfaceCard>

        <div>
          <FormField
            label={S.supporter.number}
            dir="ltr"
            autoComplete="off"
            maxLength={100}
            value={f.transaction_number}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              sessionStorage.setItem(draftKey, e.target.value);
              set({ transaction_number: e.target.value });
            }}
            error={errors.transaction_number}
          />
          <p className="mt-1 px-1 text-xs text-muted">{S.supporter.numberHint}</p>
        </div>

        <div>
          <FieldLabel>{S.supporter.screenshot}</FieldLabel>
          {f.screenshot && <Preview image={f.screenshot} />}
          <label
            className={`flex h-12 items-center justify-center gap-2 rounded-xl border bg-surface font-semibold active:bg-surface2 has-focus-visible:ring-2 has-focus-visible:ring-primary ${
              screenshotError ? "border-bad" : "border-line"
            }`}
          >
            <Icon name="addPhoto" size={20} className="text-brand" />
            {f.screenshot ? S.supporter.changeScreenshot : S.supporter.addScreenshot}
            <input type="file" accept="image/*" className="sr-only" onChange={pick} disabled={form.busy} />
          </label>
          <FieldError text={screenshotError} />
        </div>

        <ErrorBanner error={form.error} />
      </div>
      <BottomBar>
        <GoldButton type="submit" disabled={form.busy} className="w-full">
          {!form.busy
            ? S.supporter.send
            : progress == null
              ? S.loading
              : S.listingFormUploading(arabicNumber(Math.round(progress * 100)))}
        </GoldButton>
      </BottomBar>
    </form>
  );
}

const FieldError = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" className="mt-1 text-xs text-bad">
      {text}
    </p>
  ) : null;

function Preview({ image }: { image: Blob }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(image);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image]);
  return (
    <img
      src={url}
      alt={S.supporter.screenshot}
      className="mx-auto mb-2 max-h-60 rounded-xl border border-line object-contain"
    />
  );
}
