import { useRef, useState, type ChangeEvent, type RefObject } from "react";
import { assetUrl } from "../../api/client";
import { arabicNumber } from "../../lib/format";
import { LISTING_PHOTO_PX } from "../../lib/images";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { EDITOR_SHAPES, ImageEditorDialog } from "../../components/ImageEditorDialog";
import { GhostButton, Modal } from "../../components/ui.jsx";
import { MAX_LISTING_PHOTOS, type FormPhoto, type NewPhoto } from "./listingDraft";

/** The server refuses a bigger listing photo. */
const LISTING_PHOTO_MAX_BYTES = 5_000_000;

interface Props {
  photos: FormPhoto[];
  onPick: (files: File[]) => void;
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onEdited: (photo: NewPhoto, blob: Blob) => void;
  busy: boolean;
  /** While the photos are being sent. */
  editDisabled: boolean;
  max?: number;
}

/**
 * The form's photos (Android ListingPhotosEditor): an add tile «n/5», then 84px tiles in order. The
 * first is the cover. Each has ✕ and «قدّم / أخّر» buttons, the web's stand-in for Android's
 * long-press drag. The add tile offers the photo library or the camera (`capture`).
 * `onPick(files)` gets the chosen files; the form resizes them. Tapping a new photo opens the image
 * editor on its original file; `onEdited` gets the result. Photos already on the server can't be edited.
 */
export default function ListingPhotosEditor({
  photos,
  onPick,
  onRemove,
  onMove,
  onEdited,
  busy,
  editDisabled,
  max = MAX_LISTING_PHOTOS,
}: Props) {
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<NewPhoto | null>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const full = photos.length >= max;
  const last = photos.length - 1;

  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    // The same file can be picked again later.
    e.target.value = "";
    if (files.length) onPick(files);
  };
  const open = (input: RefObject<HTMLInputElement | null>) => {
    setChoosing(false);
    input.current?.click();
  };

  return (
    <div>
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
                {S.listingFormPhotoCount(arabicNumber(photos.length), arabicNumber(max))}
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
                {photo.kind === "existing" ? (
                  <img src={assetUrl(photo.url) ?? undefined} alt="" className="w-full h-full object-cover" />
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditing(photo)}
                    disabled={editDisabled}
                    aria-label={S.listingFormEditPhoto(n)}
                    className="block w-full h-full -outline-offset-2"
                  >
                    <img src={photo.preview} alt="" className="w-full h-full object-cover" />
                  </button>
                )}
                {i === 0 && (
                  <span className="pointer-events-none absolute bottom-1 inset-s-1 rounded-full bg-primary text-onPrimary text-[11px] font-bold px-2 py-px">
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
        <Modal title={S.listingFormAddPhoto} lead={null} onClose={() => setChoosing(false)}>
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

      {editing && (
        <ImageEditorDialog
          key={editing.key}
          file={editing.source}
          shapes={EDITOR_SHAPES}
          maxPx={LISTING_PHOTO_PX}
          maxBytes={LISTING_PHOTO_MAX_BYTES}
          onCancel={() => setEditing(null)}
          onConfirm={(blob) => {
            setEditing(null);
            onEdited(editing, blob);
          }}
        />
      )}
    </div>
  );
}
