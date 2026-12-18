import type { CSSProperties } from "react";
import Icon from "../Icon.jsx";
import { S } from "../../lib/strings";
import { MAP_PIN_COLOR } from "./markers";

/** The "place" glyph's tip is at 22/24 of its height: this far below the icon's centre. */
export const PIN_TIP_FROM_CENTER = 22 / 24 - 0.5;

/**
 * The red pin, drawn so its tip (not its centre) is on the centre of the box it is centred in.
 * `style` is merged, for the picker's drag offset.
 */
export function MapPin({ size, className = "", style }: { size: number; className?: string; style?: CSSProperties }) {
  return (
    <span
      className={`pointer-events-none block ${className}`}
      style={{
        width: size,
        height: size,
        color: MAP_PIN_COLOR,
        translate: `0 ${-size * PIN_TIP_FROM_CENTER}px`,
        ...style,
      }}
    >
      <Icon name="place" size={size} />
    </span>
  );
}

/** The map's credits (OpenStreetMap's ODbL licence), required wherever a map picture shows. */
export function MapAttribution({ className = "" }: { className?: string }) {
  return (
    <span dir="ltr" className={`bg-white/75 px-1.5 py-px text-[9px] text-[#333] ${className}`}>
      {S.mapAttribution}
    </span>
  );
}
