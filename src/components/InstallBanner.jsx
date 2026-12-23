import { useEffect, useState } from "react";
import Icon from "./Icon.jsx";
import { GoldButton } from "./ui.jsx";
import { toast } from "./Toast.jsx";
import { S } from "../lib/strings";
import { iosBrowser, isIosUa } from "../lib/install";

// iOS has no install prompt: the user adds the page from the browser's Share sheet → "Add to Home
// Screen" (Safari always; Chrome, Edge and Firefox since iOS 16.4), and only an installed web app can
// receive push on iOS (16.4+). Android Chrome fires beforeinstallprompt.
const ua = navigator.userAgent;
export const isIos = isIosUa(ua, navigator.maxTouchPoints);
export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const DISMISS_KEY = "aghour.installDismissedAt";
const recentlyDismissed = () => Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < 7 * 864e5;

let deferredPrompt = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  dispatchEvent(new Event("aghour:installable"));
});

const SHARE = { name: "iosShare", className: "text-[#0A84FF]" };
const ADD = { text: S.installStep2, icon: { name: "addBox" }, hint: S.installStep2Hint };
const OPEN = { text: S.installStep3 };

/** The steps for each iOS browser that can add to the Home Screen (see lib/install.ts). */
export const IOS_STEPS = {
  safari: [{ text: S.installStep1, icon: SHARE, hint: S.installStep1b }, ADD, OPEN],
  chrome: [{ text: S.installStep1Chrome, icon: SHARE, hint: S.installStep1ChromeB }, ADD, OPEN],
  edge: [
    { text: S.installStepMenuEdge, icon: { name: "moreHoriz" } },
    { text: S.installStepShare, icon: SHARE },
    ADD,
    OPEN,
  ],
  firefox: [
    { text: S.installStepMenuFirefox, icon: { name: "menu" }, hint: S.installStepMenuFirefoxB },
    { text: S.installStepShare, icon: SHARE },
    ADD,
    OPEN,
  ],
  other: [{ text: S.installStep1Other, icon: SHARE }, ADD, OPEN],
};

export default function InstallBanner({ force = false, userAgent = ua }) {
  const ios = userAgent === ua ? isIos : isIosUa(userAgent);
  const [canPrompt, setCanPrompt] = useState(!!deferredPrompt);
  const [hidden, setHidden] = useState(() => !force && recentlyDismissed());

  useEffect(() => {
    const on = () => setCanPrompt(true);
    addEventListener("aghour:installable", on);
    return () => removeEventListener("aghour:installable", on);
  }, []);

  if (isStandalone() || hidden) return null;
  if (!ios && !canPrompt) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setHidden(true);
  };

  return (
    <div className="mx-4 mt-4 rounded-2xl border border-primary/50 bg-primary/10 p-4 relative">
      {!force && (
        <button onClick={dismiss} className="absolute top-2 inset-e-2 p-1 text-muted" aria-label={S.installLater}>
          <Icon name="close" size={20} />
        </button>
      )}
      <div className="flex items-center gap-2 font-bold">
        <Icon name="download" className="text-brand" />
        {S.installTitle}
      </div>

      {ios ? (
        <IosInstall browser={iosBrowser(userAgent)} />
      ) : (
        <GoldButton
          className="mt-3 w-full"
          onClick={async () => {
            deferredPrompt?.prompt();
            await deferredPrompt?.userChoice;
            deferredPrompt = null;
            setCanPrompt(false);
          }}
        >
          {S.installButton}
        </GoldButton>
      )}
    </div>
  );
}

/** The steps for this iPhone browser. `url`: what «copy link» copies, when it is not this page. */
export function IosInstall({ browser, url }) {
  const steps = IOS_STEPS[browser];
  if (!steps) {
    // In-app browsers and old iOS: only Safari can install, so hand the link over.
    return (
      <>
        <p className="text-sm mt-2">{browser === "inapp" ? S.installInApp : S.installOldIos}</p>
        {browser === "inapp" && <p className="text-xs text-muted mt-1">{S.installInAppTip}</p>}
        <GoldButton className="mt-3 w-full flex items-center justify-center gap-2" onClick={() => copyLink(url)}>
          <Icon name="copy" size={18} /> {S.copyLink}
        </GoldButton>
      </>
    );
  }
  return (
    <>
      <p className="text-sm text-muted mt-1">{S.installBodyIos}</p>
      <ol className="mt-3 space-y-2 text-sm">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-2">
            <Step n={i + 1} />
            <span className="min-w-0">
              <span className="inline-flex flex-wrap items-center gap-x-1.5">
                {s.text}
                {s.icon && <Icon name={s.icon.name} size={20} className={s.icon.className || ""} />}
              </span>
              {s.hint && <span className="block text-xs text-muted">{s.hint}</span>}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

async function copyLink(url = location.href) {
  try {
    await navigator.clipboard.writeText(url);
    toast(S.linkCopied);
  } catch {
    // Some in-app browsers block the clipboard: fall back to the share sheet, which has "Copy".
    navigator.share?.({ url }).catch(() => {});
  }
}

const Step = ({ n }) => (
  <span className="w-6 h-6 rounded-full bg-primary text-onPrimary text-xs font-bold grid place-items-center shrink-0">
    {n}
  </span>
);
