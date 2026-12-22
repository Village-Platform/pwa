import { Suspense, lazy } from "react";
import type { CropShape } from "../lib/images";
import { S } from "../lib/strings";
import type { ImageEditorProps } from "./ImageEditor";

const ImageEditor = lazy(() => import("./ImageEditor"));

/** The shapes to offer for an ordinary photo. */
export const EDITOR_SHAPES: CropShape[] = ["free", "original", "square", "portrait", "wide"];

/** The image editor, downloaded the first time it opens. Import this, never `ImageEditor` itself. */
export function ImageEditorDialog(props: ImageEditorProps) {
  return (
    <Suspense
      fallback={
        <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-black/95 text-white">
          {S.loading}
        </div>
      }
    >
      <ImageEditor {...props} />
    </Suspense>
  );
}
