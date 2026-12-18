import { useState, type ChangeEvent } from "react";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { FormField } from "../../components/ui.jsx";
import MapPreview from "../../components/map/MapPreview";
import MapPickerDialog from "../../components/map/MapPicker";
import { formatCoordinate, parseCoordinates, validCoordinates } from "../../lib/coordinates";
import { useCurrentLocation } from "../../lib/geolocation";

type Props = {
  latitude: string;
  longitude: string;
  onChange: (latitude: string, longitude: string) => void;
  error?: string | null;
};

/**
 * Where a firm is, for the firm form (Android LocationPicker). Every route but typing ends in
 * six-decimal strings (formatCoordinate):
 * 1. a map preview of the chosen spot; tapping it, or "pick on the map", opens the full-screen picker;
 * 2. "my location" (the browser's geolocation);
 * 3. pasting a Google Maps link or raw coordinates;
 * 4. typing the numbers by hand (folded away).
 */
export default function LocationPicker({ latitude, longitude, onChange, error }: Props) {
  const [pasted, setPasted] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [picking, setPicking] = useState(false);
  const set = (lat: number, lng: number) => onChange(formatCoordinate(lat), formatCoordinate(lng));
  const gps = useCurrentLocation(({ lat, lng }) => set(lat, lng));

  const has = latitude.trim() !== "" && longitude.trim() !== "" && validCoordinates(latitude, longitude);
  const lat = Number(latitude);
  const lng = Number(longitude);

  const applyPaste = (text: string) => {
    setPasted(text);
    setPasteError(null);
    if (!text.trim()) return;
    const c = parseCoordinates(text);
    if (!c) return setPasteError(S.invalidLocationPasted);
    set(c.lat, c.lng);
    setPasted("");
  };

  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-muted">{S.firmLocation}</p>
      <div className={`space-y-3 rounded-2xl border bg-surface p-3.5 ${error ? "border-bad" : "border-line"}`}>
        {has ? (
          <>
            <div className="flex items-center gap-2">
              <Icon name="checkCircle" className="text-ok" />
              <div className="min-w-0 flex-1">
                <p className="font-bold">{S.locationSet}</p>
                <p dir="ltr" className="text-end text-xs text-muted">
                  {lat.toFixed(5)}, {lng.toFixed(5)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChange("", "")}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-bad active:bg-bad/10"
              >
                {S.clearLocation}
              </button>
            </div>
            <MapPreview
              latitude={lat}
              longitude={lng}
              title={S.firmPlaceLabel}
              onOpen={() => setPicking(true)}
              height={150}
              actionLabel={S.editOnMap}
              actionIcon="editLocation"
            />
          </>
        ) : (
          <div className="flex items-center gap-2 text-muted">
            <Icon name="place" />
            <p className="text-sm">{S.locationNotSet}</p>
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={gps.request}
            disabled={gps.fetching}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-surface2 px-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {gps.fetching ? (
              <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            ) : (
              <Icon name="myLocation" size={16} className="text-brand" />
            )}
            <span className="truncate">{gps.fetching ? S.fetchingLocation : S.useCurrentLocation}</span>
          </button>
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line px-2.5 text-sm font-semibold active:bg-surface2"
          >
            <Icon name="map" size={16} className="text-brand" />
            <span className="truncate">{S.openMapPicker}</span>
          </button>
        </div>
        {gps.error && <p className="text-sm text-bad">{gps.error}</p>}

        <FormField
          label={S.pasteLocationLink}
          placeholder={S.pasteLocationPlaceholder}
          dir="ltr"
          inputMode="url"
          value={pasted}
          onChange={(e: ChangeEvent<HTMLInputElement>) => applyPaste(e.target.value)}
          error={pasteError}
        />

        <button
          type="button"
          aria-expanded={manual}
          onClick={() => setManual((m) => !m)}
          className="text-xs font-semibold text-muted"
        >
          {S.manualCoordinates}
        </button>
        {manual && (
          <div className="grid grid-cols-2 gap-2">
            <FormField
              label={S.latitude}
              inputMode="decimal"
              dir="ltr"
              value={latitude}
              onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value, longitude)}
              error={null}
            />
            <FormField
              label={S.longitude}
              inputMode="decimal"
              dir="ltr"
              value={longitude}
              onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(latitude, e.target.value)}
              error={null}
            />
          </div>
        )}
      </div>
      {error && <p className="mt-1 text-sm text-bad">{error}</p>}

      {picking && (
        <MapPickerDialog
          initial={has ? { lat, lng } : null}
          onConfirm={(a, b) => {
            set(a, b);
            setPicking(false);
          }}
          onDismiss={() => setPicking(false)}
        />
      )}
    </div>
  );
}
