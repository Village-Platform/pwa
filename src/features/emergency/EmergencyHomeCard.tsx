import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { S } from "../../lib/strings";
import { homeShortcuts } from "./directory";
import EmergencyIcon from "./EmergencyIcon";
import { refreshEmergency, useEmergencyDirectory } from "./store";

// Home's last section (Android HomeScreen EmergencyContacts): up to 3 urgent numbers. The whole card is
// one button that opens the directory; the tiles do not dial here.
export default function EmergencyHomeCard() {
  const nav = useNavigate();
  const shortcuts = homeShortcuts(useEmergencyDirectory()).slice(0, 3);

  useEffect(() => {
    refreshEmergency();
  }, []);

  return (
    <div className="px-4 mt-[22px]">
      <button
        type="button"
        onClick={() => nav("/emergency")}
        className="block w-full text-start rounded-[14px] bg-surface border border-line p-3.5 space-y-3 active:bg-surface2"
      >
        <span className="flex items-center justify-between gap-2">
          <span className="text-base font-bold">{S.emergencyNumbers}</span>
          <span className="text-sm font-semibold text-brand">{S.emergencyAll}</span>
        </span>
        {shortcuts.length > 0 && (
          <span className="grid grid-flow-col auto-cols-fr gap-2">
            {shortcuts.map((c) => (
              <span
                key={c.id}
                className="min-w-0 rounded-xl bg-surface2 flex flex-col items-center gap-1 px-1.5 py-2.5 text-center"
              >
                <span className="text-brand">
                  <EmergencyIcon icon={c.icon} />
                </span>
                <span className="text-sm font-semibold line-clamp-2">{c.homeLabel}</span>
                <span dir="ltr" className="text-xl font-bold text-brand">
                  {c.number}
                </span>
              </span>
            ))}
          </span>
        )}
      </button>
    </div>
  );
}
