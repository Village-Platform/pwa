import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { track } from "../../lib/analytics";
import { useSupport } from "../../lib/appConfig";
import { markSheetShown, useSupportSheetDue } from "../../lib/supportPrompt";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { GoldButton, Modal } from "../../components/ui.jsx";

/** The gentle ask after something went well (lib/supportPrompt decides when): support, or later. */
export default function SupportPromptSheet({ onOpen, onClose }) {
  return (
    <Modal
      sheet
      title={S.supportPromptTitle}
      onClose={onClose}
      className="text-center"
      lead={
        <div className="mx-auto mb-3 size-16 rounded-full bg-primary/12 grid place-items-center">
          <Icon name="volunteerActivism" size={32} className="text-brand" />
        </div>
      }
    >
      <p className="mt-2 text-sm text-muted leading-relaxed">{S.supportPromptBody}</p>
      <GoldButton className="w-full mt-4" onClick={onOpen}>
        {S.supportPromptAction}
      </GoldButton>
      <button onClick={onClose} className="mt-1 px-4 py-2.5 rounded-xl text-muted font-semibold active:bg-surface2">
        {S.supportPromptLater}
      </button>
    </Modal>
  );
}

/** Screens where the sheet would interrupt the person: it waits until they leave. */
const QUIET_PATHS = ["/login", "/register"];

/**
 * Mounted once in the app shell (Android AppNavigation): shows the sheet when it is due and support is
 * offered, never on top of another dialog (it waits for the next screen instead).
 */
export function SupportPromptHost() {
  const due = useSupportSheetDue();
  const supportOn = !!useSupport();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!due || !supportOn || open) return;
    if (QUIET_PATHS.includes(pathname) || document.querySelector('[role="dialog"]')) return;
    markSheetShown();
    track("support_prompt", { placement: "sheet", action: "shown" });
    setOpen(true);
  }, [due, supportOn, pathname, open]);

  if (!open) return null;
  return (
    <SupportPromptSheet
      onOpen={() => {
        setOpen(false);
        track("support_prompt", { placement: "sheet", action: "open" });
        nav("/support");
      }}
      onClose={() => {
        setOpen(false);
        track("support_prompt", { placement: "sheet", action: "close" });
      }}
    />
  );
}
