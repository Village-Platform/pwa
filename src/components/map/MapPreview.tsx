import { useEffect, useRef, useState } from "react";
import Icon from "../Icon.jsx";
import { S } from "../../lib/strings";
import MapView from "./MapView";
import StylePicker from "./StylePicker";
import { MapAttribution, MapPin } from "./parts";

type Props = {
  latitude: number;
  longitude: number;
  /** The card's accessible name (the place). */
  title: string;
  /** Any tap: the firm page opens Google Maps, the firm form reopens the map picker. */
  onOpen: () => void;
  /** px; Android uses 170 on the firm page and 150 on the form. */
  height?: number;
  actionLabel?: string;
  actionIcon?: string;
  /** The layers button (streets / satellite …) in the corner; its pick applies to every map. */
  showStyleButton?: boolean;
};

/**
 * A place's location as a small still map with a red pin (Android MapPreview), in the user's map style,
 * with the layers button to change that style. The button sits beside the card's tap target, not in it.
 * The map mounts only once the card scrolls into view (browsers allow only a few WebGL contexts); until
 * it draws, or with no WebGL or network, a plain tinted card with the pin shows instead.
 */
export default function MapPreview({
  latitude,
  longitude,
  title,
  onOpen,
  height = 170,
  actionLabel = S.openInMaps,
  actionIcon = "openInNew",
  showStyleButton = true,
}: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setVisible(true), {
      rootMargin: "200px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  const placeholder = <div className="w-full h-full bg-primary/8" />;
  return (
    // The menu opens above the button and may reach past the card, so only the button clips.
    <div className="relative" style={{ height }}>
      <button
        ref={ref}
        type="button"
        onClick={onOpen}
        aria-label={title}
        className="absolute inset-0 block overflow-hidden rounded-[18px] border border-line bg-surface text-start"
      >
        {visible ? (
          // A new point remounts the map: a still picture has no camera to move.
          <MapView
            key={`${latitude},${longitude}`}
            center={{ lat: latitude, lng: longitude }}
            zoom={16}
            interactive={false}
            fallback={placeholder}
            className="absolute inset-0"
          />
        ) : (
          <div className="absolute inset-0">{placeholder}</div>
        )}
        <MapPin size={36} className="absolute inset-0 m-auto" />
        <span className="absolute bottom-2.5 start-2.5 flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-bold text-ink shadow-sm">
          <Icon name={actionIcon} size={16} className="text-brand" />
          {actionLabel}
        </span>
        <MapAttribution className="absolute top-0 end-0 rounded-es-md" />
      </button>
      {showStyleButton && <StylePicker className="absolute bottom-2 end-2" menuClassName="bottom-12 end-0" />}
    </div>
  );
}
