import { useEffect, useRef, useState, type ComponentType } from "react";
import type { CropShape } from "../lib/images";
import { S } from "../lib/strings";
import { useBackToClose } from "../lib/useBackToClose";
import { useModal } from "../lib/useModal";
import Icon from "./Icon.jsx";
import type { ImageEditorProps } from "./ImageEditor";

/** The shapes to offer for an ordinary photo. */
export const EDITOR_SHAPES: CropShape[] = ["free", "original", "square", "portrait", "wide"];

/**
 * The image editor, downloaded when it opens. Import this, never `ImageEditor` itself. The phone's back
 * button cancels it: the history entry belongs to this component, so it is the same one before and after
 * the editor arrives.
 */
export function ImageEditorDialog({ onConfirm, onCancel, ...props }: ImageEditorProps) {
  // Not React.lazy: that remembers a failed download, and throws it at the whole screen's error boundary.
  const [Editor, setEditor] = useState<ComponentType<ImageEditorProps> | null>(null);
  const [failed, setFailed] = useState(false);
  // The result waits here until our history entry is gone, so the parent is free to navigate.
  const result = useRef<Blob | null>(null);
  const close = useBackToClose("imageEditor", () => {
    if (result.current) onConfirm(result.current);
    else onCancel();
  });
  const finish = (blob: Blob | null) => {
    result.current = blob;
    close();
  };

  useEffect(() => {
    let closed = false;
    import("./ImageEditor").then(
      (module) => {
        if (!closed) setEditor(() => module.default);
      },
      () => {
        if (!closed) setFailed(true);
      },
    );
    return () => {
      closed = true;
    };
  }, []);

  if (Editor) return <Editor {...props} onConfirm={finish} onCancel={() => finish(null)} />;
  return <Waiting failed={failed} onCancel={() => finish(null)} />;
}

/** Stands in for the editor while it downloads, or says that it couldn't. */
function Waiting({ failed, onCancel }: { failed: boolean; onCancel: () => void }) {
  const dialog = useModal(onCancel);
  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={S.cropPhoto}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white outline-hidden pt-safe"
    >
      <div className="flex h-14 shrink-0 items-center px-2">
        <button type="button" onClick={onCancel} aria-label={S.cancel} className="grid size-12 place-items-center">
          <Icon name="close" />
        </button>
      </div>
      <p role={failed ? "alert" : "status"} className="grid flex-1 place-items-center px-6 text-center">
        {failed ? S.errorEditorLoad : S.loading}
      </p>
    </div>
  );
}
