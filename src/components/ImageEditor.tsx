import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  WORKING_PX,
  clampOffset,
  cropRect,
  cropScale,
  drawImage,
  encodeImage,
  frameFor,
  loadImage,
  resizeFrame,
  rotatedSize,
  type CropShape,
  type CropView,
  type Rect,
} from "../lib/images";
import { S } from "../lib/strings";
import { useModal } from "../lib/useModal";
import type { Point, Size } from "../lib/viewerGeometry";
import Icon from "./Icon.jsx";
import { GoldButton } from "./ui.jsx";

/** Long side of the on-screen picture; the result is drawn from the full one. */
const PREVIEW_PX = 2048;
const MAX_ZOOM = 4;
const KEY_ZOOM = 1.25;
const KEY_MOVE_PX = 16;
/** Space between the frame and the stage's edges: leaves the corner handles whole. */
const STAGE_MARGIN_PX = 24;
/** Height of a line for a wheel that counts in lines. */
const WHEEL_LINE_PX = 16;

const CENTRED: Point = { x: 0, y: 0 };
const CORNERS = ["nw", "ne", "sw", "se"] as const;
type Corner = (typeof CORNERS)[number];

export interface ImageEditorProps {
  /** The picked file. It is read once, when the editor opens. */
  file: Blob;
  /** The first one is chosen at the start. A single shape shows no shape row. */
  shapes: CropShape[];
  /** Long side of the result. */
  maxPx: number;
  maxBytes: number;
  onConfirm: (blob: Blob) => void;
  onCancel: () => void;
}

interface Edit {
  bitmap: ImageBitmap;
  shape: CropShape;
  /** Clockwise, in degrees. */
  rotate: number;
  /** In the stage's pixels. */
  frame: Rect;
  zoom: number;
  /** From the frame's centre to the picture's, always clamped. */
  offset: Point;
}

type Gesture =
  | { kind: "pan"; origin: Point; offset: Point }
  | { kind: "pinch"; centre: Point; distance: number }
  | { kind: "resize"; origin: Point; corner: Corner; from: Edit };

const pointOf = (e: { clientX: number; clientY: number }): Point => ({ x: e.clientX, y: e.clientY });
const centreOf = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

function pinchOf(pointers: Map<number, Point>): Gesture {
  const [a, b] = pointers.values();
  return {
    kind: "pinch",
    centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

const viewOf = ({ bitmap, rotate, frame, zoom, offset }: Edit): CropView => ({
  ...rotatedSize(bitmap, rotate),
  frame,
  zoom,
  offset,
});

/** Where the whole picture is, in the stage's pixels. */
function pictureRect(edit: Edit): Rect {
  const view = viewOf(edit);
  const scale = cropScale(view);
  const centre = centreOf(edit.frame);
  const width = view.width * scale;
  const height = view.height * scale;
  return {
    x: centre.x + edit.offset.x - width / 2,
    y: centre.y + edit.offset.y - height / 2,
    width,
    height,
  };
}

/** The part of the stage a frame can take. */
const frameArea = (stage: Size): Rect => ({
  x: STAGE_MARGIN_PX,
  y: STAGE_MARGIN_PX,
  width: Math.max(1, stage.width - 2 * STAGE_MARGIN_PX),
  height: Math.max(1, stage.height - 2 * STAGE_MARGIN_PX),
});

/** The largest centred frame of `shape`. */
function centredFrame(shape: CropShape, photo: Size, stage: Size): Rect {
  const area = frameArea(stage);
  const { width, height } = frameFor(shape, photo, area);
  const centre = centreOf(area);
  return { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
}

/** `shape` as large as it goes, with the picture centred behind it at zoom 1. */
function fitted(bitmap: ImageBitmap, shape: CropShape, rotate: number, stage: Size): Edit {
  const frame = centredFrame(shape, rotatedSize(bitmap, rotate), stage);
  return { bitmap, shape, rotate, frame, zoom: 1, offset: CENTRED };
}

const moved = (edit: Edit, offset: Point): Edit => ({ ...edit, offset: clampOffset({ ...viewOf(edit), offset }) });

/**
 * The picture at `zoom`, with the point under `focal` (in the stage's pixels) kept there as far as the
 * edges allow. A frame cut small can stand at a zoom over 4: that is not raised further, only lowered.
 */
function zoomed(edit: Edit, zoom: number, focal: Point = centreOf(edit.frame)): Edit {
  const next = Math.max(1, Math.min(zoom, Math.max(MAX_ZOOM, edit.zoom)));
  const ratio = next / edit.zoom;
  const centre = centreOf(edit.frame);
  const f = { x: focal.x - centre.x, y: focal.y - centre.y };
  return moved(
    { ...edit, zoom: next },
    { x: f.x - (f.x - edit.offset.x) * ratio, y: f.y - (f.y - edit.offset.y) * ratio },
  );
}

/** The free frame with a corner dragged. The picture stays where it is on screen, and always fills the frame. */
function resized(edit: Edit, corner: Corner, drag: Point, stage: Size): Edit {
  const area = frameArea(stage);
  const picture = pictureRect(edit);
  const x = Math.max(area.x, picture.x);
  const y = Math.max(area.y, picture.y);
  const frame = resizeFrame(edit.frame, corner, drag, {
    x,
    y,
    width: Math.min(area.x + area.width, picture.x + picture.width) - x,
    height: Math.min(area.y + area.height, picture.y + picture.height) - y,
  });
  const view = viewOf(edit);
  const zoom = Math.max(1, cropScale(view) / cropScale({ ...view, frame, zoom: 1 }));
  const from = centreOf(picture);
  const to = centreOf(frame);
  return moved({ ...edit, frame, zoom }, { x: from.x - to.x, y: from.y - to.y });
}

/** The same crop on a stage of another size. */
function refitted(edit: Edit, stage: Size): Edit {
  // "original" takes the ratio of what it is given: here the frame's own.
  const frame = centredFrame("original", edit.frame, stage);
  const k = frame.width / edit.frame.width;
  return moved({ ...edit, frame }, { x: edit.offset.x * k, y: edit.offset.y * k });
}

/**
 * Full-screen editor for a picked picture: choose a shape, drag to move, pinch or wheel to zoom, turn it a
 * quarter at a time. The free shape has a handle on each corner. Confirming calls `onConfirm` with a
 * re-encoded picture inside `maxPx` and `maxBytes`. On a keyboard: arrows, + / - and R on the picture, and
 * arrows on a focused corner. Open it through `ImageEditorDialog`, which also handles the back button.
 */
export default function ImageEditor({ file, shapes, maxPx, maxBytes, onConfirm, onCancel }: ImageEditorProps) {
  const titleId = useId();
  const stage = useRef<HTMLDivElement>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [touching, setTouching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Several pointer events can arrive between two renders: gestures read and write this one.
  const live = useRef<Edit | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const firstShape = useRef(shapes[0]);

  // Cancelled or closed: a save still running has nobody to answer to.
  const dropped = useRef(false);
  const cancel = () => {
    dropped.current = true;
    onCancel();
  };
  const dialog = useModal(cancel);

  const show = useCallback((next: Edit) => {
    live.current = next;
    setEdit(next);
  }, []);

  const measure = useCallback(() => {
    const box = stage.current?.getBoundingClientRect();
    return {
      size: { width: box?.width ?? 0, height: box?.height ?? 0 },
      inStage: (p: Point): Point => ({ x: p.x - (box?.left ?? 0), y: p.y - (box?.top ?? 0) }),
    };
  }, []);

  useEffect(() => {
    let closed = false;
    let bitmap: ImageBitmap | null = null;
    dropped.current = false;
    loadImage(file, WORKING_PX).then((loaded) => {
      if (closed) {
        loaded?.close();
        return;
      }
      bitmap = loaded;
      if (loaded) show(fitted(loaded, firstShape.current, 0, measure().size));
      else setError(S.errorImageUnreadable);
    });
    return () => {
      closed = true;
      dropped.current = true;
      bitmap?.close();
    };
  }, [file, measure, show]);

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    // React's own wheel listener is passive, so it could not stop the browser from scrolling or zooming.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!live.current) return;
      const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * WHEEL_LINE_PX : e.deltaY;
      // A trackpad pinch arrives as ctrl + wheel, in much smaller steps.
      const factor = Math.exp(-pixels / (e.ctrlKey ? 100 : 500));
      show(zoomed(live.current, live.current.zoom * factor, measure().inStage(pointOf(e))));
    };
    const onResize = () => {
      gesture.current = null;
      if (live.current) show(refitted(live.current, measure().size));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    addEventListener("resize", onResize);
    return () => {
      el.removeEventListener("wheel", onWheel);
      removeEventListener("resize", onResize);
    };
  }, [measure, show]);

  /** Starts again from the whole picture, turned `rotate` degrees. */
  const refit = (shape: CropShape, rotate: number) => {
    if (!live.current) return;
    gesture.current = null;
    show(fitted(live.current.bitmap, shape, rotate, measure().size));
  };
  const turn = () => {
    if (live.current) refit(live.current.shape, (live.current.rotate + 90) % 360);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const now = live.current;
    if (!now || pointers.current.size >= 2) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const origin = pointOf(e);
    pointers.current.set(e.pointerId, origin);
    setTouching(true);
    const corner = (e.target as HTMLElement).dataset.corner as Corner | undefined;
    if (pointers.current.size === 2) gesture.current = pinchOf(pointers.current);
    else if (corner) gesture.current = { kind: "resize", origin, corner, from: now };
    else gesture.current = { kind: "pan", origin, offset: now.offset };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const at = pointOf(e);
    pointers.current.set(e.pointerId, at);
    const g = gesture.current;
    const now = live.current;
    if (!g || !now) return;
    if (g.kind === "pinch") {
      const next = pinchOf(pointers.current);
      if (next.kind !== "pinch") return;
      gesture.current = next;
      // Not clamped yet: the zoom may make room for the move.
      const offset = { x: now.offset.x + next.centre.x - g.centre.x, y: now.offset.y + next.centre.y - g.centre.y };
      const focal = measure().inStage(next.centre);
      show(zoomed({ ...now, offset }, now.zoom * (next.distance / g.distance), focal));
      return;
    }
    const drag = { x: at.x - g.origin.x, y: at.y - g.origin.y };
    if (g.kind === "resize") show(resized(g.from, g.corner, drag, measure().size));
    else show(moved(now, { x: g.offset.x + drag.x, y: g.offset.y + drag.y }));
  };

  /** Lifted, or taken over by the system: a finger that stays goes on moving the picture. */
  const onPointerEnd = (e: ReactPointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const [origin] = pointers.current.values();
    gesture.current = origin && live.current ? { kind: "pan", origin, offset: live.current.offset } : null;
    setTouching(!!origin);
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    const now = live.current;
    if (!now || busy || e.ctrlKey || e.metaKey || e.altKey) return;
    const corner = (e.target as HTMLElement).dataset.corner as Corner | undefined;
    const move = (x: number, y: number) => {
      if (corner) show(resized(now, corner, { x, y }, measure().size));
      else show(moved(now, { x: now.offset.x + x, y: now.offset.y + y }));
    };
    if (e.key === "ArrowLeft") move(-KEY_MOVE_PX, 0);
    else if (e.key === "ArrowRight") move(KEY_MOVE_PX, 0);
    else if (e.key === "ArrowUp") move(0, -KEY_MOVE_PX);
    else if (e.key === "ArrowDown") move(0, KEY_MOVE_PX);
    // "=" is + without Shift.
    else if (e.key === "+" || e.key === "=") show(zoomed(now, now.zoom * KEY_ZOOM));
    else if (e.key === "-") show(zoomed(now, now.zoom / KEY_ZOOM));
    // By its place too: with an Arabic layout the key types «ق».
    else if (e.key.toLowerCase() === "r" || e.code === "KeyR") turn();
    else return;
    e.preventDefault();
  };

  const confirm = async () => {
    const now = live.current;
    if (!now || busy) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await encodeImage(now.bitmap, {
        maxPx,
        maxBytes,
        rotate: now.rotate,
        crop: cropRect(viewOf(now)),
      });
      if (dropped.current) return;
      onConfirm(blob);
    } catch {
      if (dropped.current) return;
      setError(S.errorImageSave);
      setBusy(false);
    }
  };

  const off = !edit || busy;
  const round = edit?.shape === "circle";

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white outline-hidden pt-safe"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 px-2">
        <button type="button" onClick={cancel} aria-label={S.cancel} className="grid size-12 place-items-center">
          <Icon name="close" />
        </button>
        <h2 id={titleId} className="flex-1 text-center font-bold">
          {S.cropPhoto}
        </h2>
        <span className="size-12" />
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={stage}
          role="application"
          aria-label={S.cropStage}
          tabIndex={0}
          className={`absolute inset-0 cursor-move select-none overflow-hidden outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white ${
            busy ? "pointer-events-none" : ""
          }`}
          style={{ touchAction: "none" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onKeyDown}
        >
          {edit && (
            <>
              <Picture edit={edit} />
              {/* Its shadow dims everything outside the frame, clipped by the stage. */}
              <div
                className={`pointer-events-none absolute border-2 border-white/80 ${round ? "rounded-full" : ""}`}
                style={{
                  left: edit.frame.x,
                  top: edit.frame.y,
                  width: edit.frame.width,
                  height: edit.frame.height,
                  boxShadow: "0 0 0 100vmax rgb(0 0 0 / 0.7)",
                }}
              >
                {touching && (
                  <div
                    data-testid="crop-grid"
                    className={`absolute inset-0 overflow-hidden ${round ? "rounded-full" : ""}`}
                  >
                    <div className="absolute inset-x-0 top-1/3 h-1/3 border-y border-white/50" />
                    <div className="absolute inset-y-0 left-1/3 w-1/3 border-x border-white/50" />
                  </div>
                )}
              </div>
              {edit.shape === "free" && CORNERS.map((c) => <Handle key={c} corner={c} frame={edit.frame} />)}
            </>
          )}
        </div>
        {!edit && !error && (
          <p role="status" className="absolute inset-0 grid place-items-center">
            {S.loading}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="pointer-events-none absolute inset-x-4 top-2 rounded-xl bg-black/80 p-3 text-center text-sm"
          >
            {error}
          </p>
        )}
      </div>

      <div className="shrink-0 space-y-4 px-4 pt-4 pb-safe">
        {shapes.length > 1 && (
          <div role="group" aria-label={S.cropShape} className="flex justify-center gap-1.5">
            {shapes.map((shape) => (
              <button
                key={shape}
                type="button"
                aria-pressed={edit?.shape === shape}
                disabled={off}
                onClick={() => refit(shape, edit?.rotate ?? 0)}
                className="h-11 min-w-0 flex-1 rounded-xl bg-white/10 text-sm font-semibold aria-pressed:bg-white aria-pressed:text-black"
              >
                {S.cropShapes[shape]}
              </button>
            ))}
          </div>
        )}
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={Math.min(edit?.zoom ?? 1, MAX_ZOOM)}
          aria-label={S.zoom}
          disabled={off}
          onChange={(e) => {
            if (live.current) show(zoomed(live.current, Number(e.target.value)));
          }}
          // The editor can be inside a form: Enter must not send it.
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          className="w-full accent-primary"
        />
        <div className="flex items-center gap-1 pb-5">
          <button
            type="button"
            className="flex h-12 items-center gap-1.5 px-2 font-semibold disabled:opacity-50"
            disabled={off}
            onClick={turn}
          >
            <Icon name="rotate" />
            {S.rotate}
          </button>
          <button
            type="button"
            className="flex h-12 items-center gap-1.5 px-2 font-semibold disabled:opacity-50"
            disabled={off}
            onClick={() => refit(firstShape.current, 0)}
          >
            <Icon name="restart" />
            {S.resetCrop}
          </button>
          {/* Not `disabled` while saving: that drops the focus, and Tab could then leave the dialog. */}
          <GoldButton
            type="button"
            className="ms-auto w-28 aria-disabled:opacity-50"
            disabled={!edit}
            aria-disabled={busy}
            onClick={confirm}
          >
            {busy ? S.loading : S.confirm}
          </GoldButton>
        </div>
      </div>
    </div>
  );
}

function Picture({ edit }: { edit: Edit }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { bitmap, rotate } = edit;
  // Before paint: the turned picture and its new size show together.
  useLayoutEffect(() => {
    if (canvas.current) drawImage(canvas.current, bitmap, { maxPx: PREVIEW_PX, rotate });
  }, [bitmap, rotate]);
  const { x, y, width, height } = pictureRect(edit);
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className="pointer-events-none absolute max-w-none"
      style={{ left: x, top: y, width, height }}
    />
  );
}

const BRACKET: Record<Corner, string> = {
  nw: "border-t-4 border-l-4",
  ne: "border-t-4 border-r-4",
  sw: "border-b-4 border-l-4",
  se: "border-b-4 border-r-4",
};

/** A corner of the free frame: a 44px target around a small bracket. The stage handles its drags and keys. */
function Handle({ corner, frame }: { corner: Corner; frame: Rect }) {
  const east = corner === "ne" || corner === "se";
  const south = corner === "sw" || corner === "se";
  return (
    <button
      type="button"
      data-corner={corner}
      aria-label={S.cropCorners[corner]}
      className={`absolute grid size-11 outline-hidden focus-visible:ring-2 focus-visible:ring-white rounded-lg -translate-1/2 place-items-center ${east === south ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}
      style={{ left: frame.x + (east ? frame.width : 0), top: frame.y + (south ? frame.height : 0) }}
    >
      <span className={`pointer-events-none size-5 border-white ${BRACKET[corner]}`} />
    </button>
  );
}
