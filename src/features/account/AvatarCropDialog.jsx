import { useEffect, useId, useRef, useState } from "react";
import { AVATAR_PX, clampOffset, cropRect, cropScale, drawImage, encodeImage, rotatedSize } from "../../lib/images";
import { S } from "../../lib/strings";
import { useModal } from "../../lib/useModal";
import Icon from "../../components/Icon.jsx";
import { GoldButton } from "../../components/ui.jsx";

/** Long side of the on-screen preview; the upload is drawn from the full picture. */
const PREVIEW_PX = 2048;

/** The frame: 75% of the short side of the screen (less the bars), at most 320px (Android AvatarCropDialog). */
const frameSize = () => Math.round(Math.min(Math.min(window.innerWidth, window.innerHeight - 220) * 0.75, 320));

/**
 * Crop a picked picture to a square under a round frame (Android AvatarCropDialog): drag to move, the
 * slider zooms 1–4×, «تدوير» turns it 90°. «تأكيد» calls `onConfirm` with a 512px square image, or with
 * null when it can't be drawn.
 */
export default function AvatarCropDialog({ image, onConfirm, onCancel }) {
  const ref = useModal(onCancel);
  const titleId = useId();
  const preview = useRef(null);
  const drag = useRef(null);
  const [frame, setFrame] = useState(frameSize);
  const [rotate, setRotate] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onResize = () => setFrame(frameSize());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (preview.current) drawImage(preview.current, image, { maxPx: PREVIEW_PX, rotate });
  }, [image, rotate]);

  const view = { ...rotatedSize(image, rotate), frame: { width: frame, height: frame }, zoom, offset };
  const shown = clampOffset(view);
  const scale = cropScale(view);
  const w = view.width * scale;
  const h = view.height * scale;

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: shown };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setOffset(clampOffset({ ...view, offset: { x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y } }));
  };
  const endDrag = () => (drag.current = null);

  const confirm = async () => {
    setBusy(true);
    let blob = null;
    try {
      blob = await encodeImage(image, { maxPx: AVATAR_PX, rotate, crop: cropRect(view) });
    } catch {}
    onConfirm(blob);
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="fixed inset-0 z-50 bg-black/95 text-white flex flex-col outline-hidden pt-safe"
    >
      <div className="flex items-center gap-2 px-2 h-14 shrink-0">
        <button type="button" onClick={onCancel} aria-label={S.close} className="size-12 grid place-items-center">
          <Icon name="close" />
        </button>
        <h2 id={titleId} className="flex-1 text-center font-bold">
          {S.cropPhoto}
        </h2>
        <span className="size-12" />
      </div>

      <div
        className="flex-1 min-h-0 relative overflow-hidden grid place-items-center cursor-move select-none"
        style={{ touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z - e.deltaY / 500)))}
      >
        <div className="relative" style={{ width: frame, height: frame }}>
          <canvas
            ref={preview}
            aria-hidden="true"
            className="absolute max-w-none pointer-events-none"
            style={{ width: w, height: h, left: (frame - w) / 2 + shown.x, top: (frame - h) / 2 + shown.y }}
          />
          {/* Dims everything outside the round frame (the shadow is clipped by the area above). */}
          <div
            className="absolute inset-0 rounded-full border-2 border-white/80 pointer-events-none"
            style={{ boxShadow: "0 0 0 100vmax rgb(0 0 0 / 0.7)" }}
          />
        </div>
      </div>

      <div className="px-6 pt-4 pb-safe shrink-0 space-y-4">
        <input
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={zoom}
          aria-label={S.zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="w-full accent-primary"
        />
        <div className="flex items-center justify-between pb-5">
          <button
            type="button"
            className="h-12 px-3 flex items-center gap-1.5 font-semibold"
            disabled={busy}
            onClick={() => {
              setRotate((r) => (r + 90) % 360);
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            }}
          >
            <Icon name="rotate" />
            {S.rotate}
          </button>
          <GoldButton type="button" className="w-32" disabled={busy} onClick={confirm}>
            {busy ? S.loading : S.confirm}
          </GoldButton>
        </div>
      </div>
    </div>
  );
}
