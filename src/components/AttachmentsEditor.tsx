import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { assetUrl } from "../api/client";
import {
  ATTACHMENT_PX,
  addImages,
  countOf,
  keptOf,
  MAX_ATTACHMENTS,
  remainingOf,
  removeAdded,
  removeExisting,
  replaceAdded,
  type AddedImage,
  type AttachmentsDraft,
} from "../lib/attachments";
import { encodeImage, loadImage } from "../lib/images";
import { S } from "../lib/strings";
import Icon from "./Icon.jsx";
import { EDITOR_SHAPES, ImageEditorDialog } from "./ImageEditorDialog";

/** The server refuses a bigger image. */
const ATTACHMENT_MAX_BYTES = 4_000_000;

let seq = 0;

interface Props {
  draft: AttachmentsDraft;
  onChange: (update: (d: AttachmentsDraft) => AttachmentsDraft) => void;
  onUnreadable: () => void;
  disabled?: boolean;
}

/**
 * The images of a firm or an article (Android AttachmentsEditor): «الصور (n من 5)», the kept and
 * new thumbnails with a remove button each, then an add tile while there is room. The images go in
 * the order they were added (the server keeps upload order; there is no reordering). Picked files
 * are turned upright, scaled to 1920px and re-encoded (which also drops their location) here;
 * nothing is sent until the form saves. Tapping a new thumbnail opens the image editor on the picked
 * file; images already on the server can't be edited.
 */
export default function AttachmentsEditor({ draft, onChange, onUnreadable, disabled = false }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const previews = useRef(new Set<string>());
  const [editing, setEditing] = useState<AddedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const remaining = remainingOf(draft);

  // The thumbnails' object URLs are freed when the form closes.
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const picked = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, remaining);
    e.target.value = ""; // the same file can be picked again
    if (!files.length) return;
    setBusy(true);
    const added: AddedImage[] = [];
    let unreadable = false;
    for (const file of files) {
      const bitmap = await loadImage(file);
      if (!bitmap) {
        unreadable = true;
        continue;
      }
      try {
        const blob = await encodeImage(bitmap, { maxPx: ATTACHMENT_PX });
        const preview = URL.createObjectURL(blob);
        previews.current.add(preview);
        added.push({ key: `img-${++seq}`, blob, preview, source: file });
      } catch {
        unreadable = true;
      } finally {
        bitmap.close?.();
      }
    }
    setBusy(false);
    if (added.length) onChange((d) => addImages(d, added));
    if (unreadable) onUnreadable();
  };

  const release = (preview: string) => {
    URL.revokeObjectURL(preview);
    previews.current.delete(preview);
  };

  const replaceEdited = (image: AddedImage, blob: Blob) => {
    // Not inside the state update: that must stay pure, and this makes an object URL.
    const preview = URL.createObjectURL(blob);
    previews.current.add(preview);
    release(image.preview);
    onChange((d) => replaceAdded(d, image.key, blob, preview));
  };

  return (
    <div className="space-y-1.5">
      <span className="block text-xs font-semibold text-muted">
        {S.attachmentsLabel(countOf(draft), MAX_ATTACHMENTS)}
      </span>
      <ul className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 py-0.5">
        {keptOf(draft).map((a) => (
          <Thumb
            key={`e${a.id}`}
            src={assetUrl(a.url) ?? undefined}
            disabled={disabled}
            onRemove={() => onChange((d) => removeExisting(d, a.id))}
          />
        ))}
        {draft.added.map((a) => (
          <Thumb
            key={a.key}
            src={a.preview}
            disabled={disabled}
            onEdit={() => setEditing(a)}
            onRemove={() => {
              release(a.preview);
              onChange((d) => removeAdded(d, a.key));
            }}
          />
        ))}
        {remaining > 0 && (
          <li className="shrink-0">
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={busy || disabled}
              aria-label={S.addImages}
              className="size-[84px] rounded-[14px] bg-surface2 border border-line text-brand grid place-items-center active:bg-line/40 disabled:opacity-50"
            >
              {busy ? (
                <span className="size-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              ) : (
                <Icon name="addPhoto" size={24} />
              )}
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={remaining >= 2}
        hidden
        onChange={picked}
        data-testid="attachments-input"
      />
      {editing && (
        <ImageEditorDialog
          key={editing.key}
          file={editing.source}
          shapes={EDITOR_SHAPES}
          maxPx={ATTACHMENT_PX}
          maxBytes={ATTACHMENT_MAX_BYTES}
          onCancel={() => setEditing(null)}
          onConfirm={(blob) => {
            setEditing(null);
            replaceEdited(editing, blob);
          }}
        />
      )}
    </div>
  );
}

interface ThumbProps {
  src?: string;
  onRemove: () => void;
  /** Only for a new image. */
  onEdit?: () => void;
  disabled: boolean;
}

function Thumb({ src, onRemove, onEdit, disabled }: ThumbProps) {
  const image = <img src={src} alt="" className="size-full object-cover" />;
  return (
    <li className="shrink-0 relative size-[84px] rounded-[14px] overflow-hidden bg-surface2">
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          disabled={disabled}
          aria-label={S.editImage}
          className="block size-full -outline-offset-2"
        >
          {image}
        </button>
      ) : (
        image
      )}
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={S.removeImage}
        className="absolute top-1 inset-e-1 size-6 rounded-full bg-black/55 text-white grid place-items-center disabled:opacity-50"
      >
        <Icon name="close" size={16} />
      </button>
    </li>
  );
}
