import { useState } from "react";
import Icon from "../../components/Icon.jsx";
import MapPickerDialog from "../../components/map/MapPicker";
import MapPreview from "../../components/map/MapPreview";
import { SurfaceCard } from "../../components/ui.jsx";
import { useCurrentLocation } from "../../lib/geolocation";
import { S } from "../../lib/strings";

/**
 * The optional delivery pin (Android CheckoutScreen DeliveryPin): "my location", or the shared
 * full-screen map picker, where the user drags the map or the pin to the door. Once set, the pin shows
 * on a small map whose tap reopens the picker. A location error shows under the buttons (Android shows
 * a toast).
 */
export default function DeliveryPin({ lat, lng, enabled, onPin, onClear }) {
  const [picking, setPicking] = useState(false);
  const here = useCurrentLocation((at) => enabled && onPin(at.lat, at.lng));
  const hasPin = lat != null && lng != null;
  const button =
    "flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line px-2.5 text-[13px] font-semibold active:bg-surface2 disabled:opacity-50";

  return (
    <SurfaceCard className="p-3.5 space-y-2.5">
      <div className="flex items-center gap-2">
        <Icon name="place" size={20} className={hasPin ? "text-brand" : "text-muted"} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold">{hasPin ? S.foodPinSet : S.foodPin}</p>
          <p className="text-xs text-muted">{S.foodPinNote}</p>
        </div>
        {hasPin && enabled && (
          <button
            type="button"
            onClick={onClear}
            className="h-10 px-2 rounded-full text-sm font-semibold text-bad active:bg-surface2"
          >
            {S.foodPinRemove}
          </button>
        )}
      </div>
      {hasPin && (
        <MapPreview
          latitude={lat}
          longitude={lng}
          title={S.foodPinSet}
          onOpen={() => enabled && setPicking(true)}
          height={130}
          actionLabel={S.foodPinChange}
          actionIcon="map"
          showStyleButton={false}
        />
      )}
      <div className="flex gap-2">
        <button type="button" onClick={here.request} disabled={!enabled || here.fetching} className={button}>
          {here.fetching ? (
            <span
              aria-hidden="true"
              className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-brand border-t-transparent"
            />
          ) : (
            <Icon name="myLocation" size={18} className="text-brand" />
          )}
          <span className="truncate">{S.foodMyLocation}</span>
        </button>
        <button type="button" onClick={() => setPicking(true)} disabled={!enabled} className={button}>
          <Icon name="map" size={18} className="text-brand" />
          <span className="truncate">{S.foodPickOnMap}</span>
        </button>
      </div>
      {here.error && (
        <p className="text-sm text-bad" role="alert">
          {here.error}
        </p>
      )}
      {picking && (
        <MapPickerDialog
          initial={hasPin ? { lat, lng } : null}
          title={S.foodPickOnMap}
          hint={S.foodPinTapHint}
          confirmLabel={S.foodPinConfirm}
          onDismiss={() => setPicking(false)}
          onConfirm={(la, ln) => {
            setPicking(false);
            onPin(la, ln);
          }}
        />
      )}
    </SurfaceCard>
  );
}
