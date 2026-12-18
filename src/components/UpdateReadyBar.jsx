import { useEffect } from "react";
import Icon from "./Icon.jsx";
import { S } from "../lib/strings";
import { track } from "../lib/analytics";
import { applyUpdate, useUpdateReady } from "../lib/swUpdate";

// Shown once a new build has installed and is waiting (src/lib/swUpdate.ts). Same bar as Android's
// UpdateReadyBar: the tap swaps to the new build and reloads, so the user picks the moment.
let offered = false;

export default function UpdateReadyBar({ aboveTabs = false }) {
  const ready = useUpdateReady();
  useEffect(() => {
    if (!ready || offered) return;
    offered = true;
    track("update_offered", { type: "flexible" });
  }, [ready]);
  if (!ready) return null;

  return (
    <div
      className={`fixed inset-x-0 z-40 px-3 ${
        aboveTabs
          ? // Above the 68px tab bar and its hairline.
            "bottom-[calc(69px+0.5rem+env(safe-area-inset-bottom))]"
          : "bottom-[calc(0.75rem+env(safe-area-inset-bottom))]"
      }`}
    >
      <div className="max-w-xl mx-auto flex items-center gap-2.5 rounded-[14px] bg-ink text-page ps-3.5 pe-1.5 py-1.5 shadow-lg">
        <Icon name="systemUpdate" size={20} />
        <span className="flex-1 text-sm">{S.updateReady}</span>
        {/* Android draws a green text button; green text on the light theme's dark bar is too faint (2.7:1),
            so the web bar uses a filled primary button, readable in both themes. */}
        <button onClick={applyUpdate} className="rounded-[10px] bg-primary text-onPrimary px-3 py-2 text-sm font-bold">
          {S.updateRestart}
        </button>
      </div>
    </div>
  );
}
