import { useTheme } from "../../lib/theme";
import { S } from "../../lib/strings";
import { GoldButton, Modal } from "../../components/ui.jsx";

const OPTIONS = [
  { value: "light", label: S.themeLight },
  { value: "dark", label: S.themeDark },
  { value: "system", label: S.themeSystem },
];

/**
 * Light / dark / follow the phone, opened from the appearance row in Settings, or in حسابي for a guest. A choice applies at once
 * (useTheme saves it), so the button only closes the dialog: there is nothing to confirm or cancel.
 */
export default function ThemeDialog({ onClose }) {
  const [theme, setTheme] = useTheme();
  return (
    <Modal title={S.appearance} onClose={onClose}>
      <div
        role="radiogroup"
        aria-label={S.appearance}
        className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-surface2 border border-line p-0.5"
      >
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={theme === o.value}
            onClick={() => setTheme(o.value)}
            className={`h-10 rounded-lg text-sm font-bold ${theme === o.value ? "bg-primary text-onPrimary" : "text-muted"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">{S.themeSystemHint}</p>
      <GoldButton className="w-full mt-5" onClick={onClose}>
        {S.ok}
      </GoldButton>
    </Modal>
  );
}
