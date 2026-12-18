import { useEffect, useRef, useState } from "react";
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
} from "../lib/attachments";
import { encodeImage, loadImage } from "../lib/images";
import { S } from "../lib/strings";
import Icon from "./Icon.jsx";

let seq = 0;

/**
 * The images of a firm or an article (Android AttachmentsEditor): «الصور (n من 5)», the kept and
 * new thumbnails with a remove button each, then an add tile while there is room. The images go in
 * the order they were added (the server keeps upload order; there is no reordering). Picked files
 * are turned upright, scaled to 1920px and re-encoded (which also drops their location) here;
 * nothing is sent until the form saves.
 * @param {{ draft: import("../lib/attachments").AttachmentsDraft,
 *   onChange: (update: (d: import("../lib/attachments").AttachmentsDraft) => import("../lib/attachments").AttachmentsDraft) => void,
 *   onUnreadable: () => void, disabled?: boolean }} props
 */
export default function AttachmentsEditor({ draft, onChange, onUnreadable, disabled = false }) {
  const input = useRef(null);
  const previews = useRef(new Set());
  const [busy, setBusy] = useState(false);
  const remaining = remainingOf(draft);

  // The thumbnails' object URLs are freed when the form closes.
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const picked = async (e) => {
    const files = [...(e.target.files ?? [])].slice(0, remaining);
    e.target.value = ""; // the same file can be picked again
    if (!files.length) return;
    setBusy(true);
    const added = [];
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
        added.push({ key: `img-${++seq}`, blob, preview });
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
            onRemove={() => {
              URL.revokeObjectURL(a.preview);
              previews.current.delete(a.preview);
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
    </div>
  );
}

function Thumb({ src, onRemove, disabled }) {
  return (
    <li className="shrink-0 relative size-[84px] rounded-[14px] overflow-hidden bg-surface2">
      <img src={src} alt="" className="size-full object-cover" />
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
