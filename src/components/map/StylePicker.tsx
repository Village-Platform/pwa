import { useEffect, useRef, useState } from "react";
import Icon from "../Icon.jsx";
import { S } from "../../lib/strings";
import { MAP_STYLES, useMapStyle, type MapStyle } from "../../lib/mapStyles";

const LABEL: Record<MapStyle, string> = {
  streets: S.mapStyleStreets,
  light: S.mapStyleLight,
  dark: S.mapStyleDark,
  satellite: S.mapStyleSatellite,
};
const ICON: Record<MapStyle, string> = { streets: "map", light: "lightMode", dark: "darkMode", satellite: "satellite" };

/**
 * The layers button and its menu of map looks. The pick is saved for every map in the app.
 * `className` must position the box (absolute over a map, or relative). The menu opens below the
 * button from its start edge; `menuClassName` places it elsewhere (above, from the end edge…).
 */
export default function StylePicker({
  className = "relative",
  menuClassName = "top-12 start-0",
}: {
  className?: string;
  menuClassName?: string;
}) {
  const [style, setStyle] = useMapStyle();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // close the menu, not the dialog around it
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  return (
    <div ref={box} className={className}>
      <button
        type="button"
        aria-label={S.mapStylePick}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="grid h-10 w-10 place-items-center rounded-xl bg-surface text-brand shadow-md active:bg-surface2"
      >
        <Icon name="layers" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={S.mapStylePick}
          className={`absolute ${menuClassName} z-10 min-w-40 rounded-xl border border-line bg-surface py-1 shadow-lg`}
        >
          {MAP_STYLES.map((s) => {
            const on = s === style;
            return (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => {
                  setOpen(false);
                  setStyle(s);
                }}
                className={`flex w-full items-center gap-3 px-4 h-11 text-start active:bg-surface2 ${on ? "font-bold" : ""}`}
              >
                <Icon name={ICON[s]} size={20} className={on ? "text-brand" : "text-muted"} />
                <span className="flex-1">{LABEL[s]}</span>
                {on && <Icon name="check" size={20} className="text-brand" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
