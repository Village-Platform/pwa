import { useState } from "react";
import { useFlag } from "../lib/features";
import { disablePush, enablePush, pushState } from "../lib/push";
import { S } from "../lib/strings";
import { toast } from "./Toast.jsx";
import { GhostButton, GoldButton, SurfaceCard } from "./ui.jsx";

/**
 * Turns web push on or off for this browser. Shown only when the server's `web_push` flag is on: until the
 * backend accepts web devices, registering would fail.
 */
export default function PushOnThisDevice() {
  const enabled = useFlag("web_push");
  const [state, setState] = useState(() => pushState());
  const [busy, setBusy] = useState(false);
  if (!enabled) return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      setState(await enablePush());
    } catch {
      toast(S.pushFailed);
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    await disablePush();
    setState(pushState());
    setBusy(false);
  };

  return (
    <SurfaceCard className="mx-4 mt-3 p-4 space-y-3">
      <h2 className="font-bold">{S.pushTitle}</h2>
      {state === "on" ? (
        <>
          <p className="text-sm text-goldInk font-semibold">{S.pushOn}</p>
          <GhostButton className="w-full" disabled={busy} onClick={turnOff}>
            {S.pushDisable}
          </GhostButton>
        </>
      ) : state === "denied" ? (
        <p className="text-sm text-bad">{S.pushDenied}</p>
      ) : state === "unsupported" ? (
        <p className="text-sm text-muted">{S.pushUnsupported}</p>
      ) : (
        <>
          <p className="text-sm text-muted">{S.pushHint}</p>
          <GoldButton className="w-full" disabled={busy} onClick={turnOn}>
            {busy ? S.loading : S.pushEnable}
          </GoldButton>
        </>
      )}
    </SurfaceCard>
  );
}
