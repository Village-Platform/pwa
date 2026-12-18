import { useRef, useState } from "react";
import { assetUrl } from "../../api/client";
import { arabicNumber } from "../../lib/market";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { GhostButton, Modal } from "../../components/ui.jsx";
import { MAX_LISTING_PHOTOS } from "./listingDraft";

/**
 * The form's photos (Android ListingPhotosEditor): an add tile «n/5», then 84px tiles in order. The
 * first is the cover. Each has ✕ and «قدّم / أخّر» buttons, the web's stand-in for Android's
 * long-press drag. The add tile offers the photo library or the camera (`capture`).
 * `onPick(files)` gets the chosen files; the form resizes them.
 */
export default function ListingPhotosEditor({ photos, onPick, onRemove, onMove, busy }) {
  const [choosing, setChoosing] = useState(false);
  const gallery = useRef(null);
  const camera = useRef(null);
  const full = photos.length >= MAX_LISTING_PHOTOS;
  const last = photos.length - 1;

  const picked = (e) => {
    const files = [...(e.target.files ?? [])];
    // The same file can be picked again later.
    e.target.value = "";
    if (files.length) onPick(files);
  };
  const open = (input) => {
    setChoosing(false);
    input.current?.click();
  };

  return (
    <>
      <ul className="flex gap-2.5 overflow-x-auto no-scrollbar -mx-5 px-5 py-1">
        {!full && (
          <li className="shrink-0">
            <button
              type="button"
              onClick={() => setChoosing(true)}
              disabled={busy}
              aria-label={S.listingFormAddPhoto}
              className="w-[84px] h-[84px] rounded-xl border-2 border-dashed border-primary/60 bg-brand/5 text-brand grid place-content-center justify-items-center gap-1 active:bg-brand/10 disabled:opacity-50"
            >
              {busy ? (
                <span className="w-6 h-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              ) : (
                <Icon name="addPhoto" size={26} />
              )}
              <span className="text-xs font-bold">
                {S.listingFormPhotoCount(arabicNumber(photos.length), arabicNumber(MAX_LISTING_PHOTOS))}
              </span>
            </button>
          </li>
        )}
        {photos.map((photo, i) => {
          const n = arabicNumber(i + 1);
          return (
            <li
              key={photo.kind === "existing" ? `e${photo.id}` : photo.key}
              aria-label={S.listingFormPhotoLabel(n)}
              className="shrink-0 w-[84px] space-y-1"
            >
              <div className="relative w-[84px] h-[84px] rounded-xl overflow-hidden bg-surface2 border border-line">
                <img
                  src={photo.kind === "existing" ? (assetUrl(photo.url) ?? undefined) : photo.preview}
                  alt=""
                  className="w-full h-full object-cover"
                />
                {i === 0 && (
                  <span className="absolute bottom-1 inset-s-1 rounded-full bg-primary text-onPrimary text-[11px] font-bold px-2 py-px">
                    {S.listingFormCover}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onRemove(i)}
                  aria-label={S.listingFormRemovePhoto(n)}
                  className="absolute top-1 inset-e-1 w-7 h-7 rounded-full bg-black/55 text-white grid place-items-center"
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
              {photos.length > 1 && (
                <div className="flex justify-between">
                  <button
                    type="button"
                    onClick={() => onMove(i, i - 1)}
                    disabled={i === 0}
                    aria-label={S.listingFormMoveEarlier}
                    className="w-9 h-8 rounded-lg text-muted grid place-items-center active:bg-surface2 disabled:opacity-30"
                  >
                    <Icon name="chevronBack" size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(i, i + 1)}
                    disabled={i === last}
                    aria-label={S.listingFormMoveLater}
                    className="w-9 h-8 rounded-lg text-muted grid place-items-center active:bg-surface2 disabled:opacity-30"
                  >
                    <Icon name="chevron" size={20} />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <input
        ref={gallery}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={picked}
        data-testid="listing-photos-gallery"
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={picked}
        data-testid="listing-photos-camera"
      />

      {choosing && (
        <Modal title={S.listingFormAddPhoto} onClose={() => setChoosing(false)}>
          <div className="mt-4 space-y-2.5">
            <GhostButton type="button" className="w-full flex items-center gap-3" onClick={() => open(gallery)}>
              <Icon name="image" size={22} className="text-brand" />
              {S.listingFormFromGallery}
            </GhostButton>
            <GhostButton type="button" className="w-full flex items-center gap-3" onClick={() => open(camera)}>
              <Icon name="camera" size={22} className="text-brand" />
              {S.listingFormFromCamera}
            </GhostButton>
          </div>
        </Modal>
      )}
    </>
  );
}
