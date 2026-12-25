import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { assetUrl } from "../../api/client";
import { storyGradient } from "../../lib/stories/backgrounds";
import { S } from "../../lib/strings";
import { shrunkFraction, storyLength, storyTextFraction } from "../../lib/stories/logic";

// Sizes as fractions of the frame's width, so a story scales as one picture (same on Android).
const PADDING = 0.08;
const IMAGE_BOTTOM_PADDING = 0.12;

/** An object URL for a picked picture, freed when the picture changes or the frame goes. */
function useBlobUrl(blob: Blob | null) {
  const [made, setMade] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setMade({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return made && made.blob === blob ? made.url : null;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export interface StoryFrameProps {
  text: string;
  background: string;
  /** The story's `image_url`, or the picked picture in the preview. */
  image?: string | Blob | null;
  /** The frame is 9:16: give it a width or a height, not both. */
  className?: string;
  /** The picture loaded or failed; at once for a text story. The viewer starts its timer here. */
  onImageSettled?: () => void;
}

/**
 * One story, as both the create preview and the viewer draw it. A picture is always shown whole: where
 * its shape leaves room in the frame, a blurred copy of it fills the rest (same on Android).
 */
export function StoryFrame({ text, background, image, className = "", onImageSettled }: StoryFrameProps) {
  const hasImage = !!image;
  const blobUrl = useBlobUrl(image instanceof Blob ? image : null);
  const src = typeof image === "string" ? assetUrl(image) : blobUrl;
  const [failed, setFailed] = useState<string | null>(null);
  const [frameRef, width] = useWidth();
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const [top, bottom] = storyGradient(background);
  const shown = text.trim();

  const settled = useRef(onImageSettled);
  useLayoutEffect(() => {
    settled.current = onImageSettled;
  });
  useEffect(() => {
    if (!hasImage) settled.current?.();
  }, [hasImage, text, background]);

  // Never clip: the size for this length, then 0.9 of it until the text fits its box.
  useLayoutEffect(() => {
    let live = true;
    const fit = () => {
      const box = boxRef.current;
      const p = textRef.current;
      if (!live || !box || !p || !width) return;
      let fraction: number | null = storyTextFraction(storyLength(shown), hasImage);
      do {
        p.style.fontSize = `${fraction * width}px`;
        fraction = p.offsetHeight > box.clientHeight ? shrunkFraction(fraction) : null;
      } while (fraction);
    };
    fit();
    // The app's font may arrive after the first measure, with other line breaks.
    document.fonts?.ready.then(fit);
    return () => {
      live = false;
    };
  }, [shown, hasImage, width]);

  return (
    <div
      ref={frameRef}
      className={`relative aspect-[9/16] overflow-hidden text-white ${className}`}
      style={{ background: `linear-gradient(${top}, ${bottom})` }}
    >
      {src && failed !== src && (
        <div
          data-testid="story-backdrop"
          aria-hidden="true"
          // Larger than the frame, so the blur's faded edges fall outside it.
          className="absolute -inset-[25%] bg-cover bg-center blur-2xl brightness-70"
          style={{ backgroundImage: `url(${JSON.stringify(src)})` }}
        />
      )}
      {src && (
        <img
          key={src}
          src={src}
          alt={shown ? "" : S.storyPhotoOnly}
          draggable={false}
          className={`absolute inset-0 size-full object-contain ${failed === src ? "invisible" : ""}`}
          onLoad={() => settled.current?.()}
          onError={() => {
            setFailed(src);
            settled.current?.();
          }}
        />
      )}
      {hasImage && shown && (
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-b from-transparent to-black/70" />
      )}
      <div
        ref={boxRef}
        className={`absolute flex flex-col ${hasImage ? "justify-end" : "justify-center"}`}
        style={{
          top: width * PADDING,
          bottom: width * (hasImage ? IMAGE_BOTTOM_PADDING : PADDING),
          left: width * PADDING,
          right: width * PADDING,
        }}
      >
        <p ref={textRef} dir="auto" className="text-center font-bold leading-[1.5] whitespace-pre-wrap wrap-anywhere">
          {shown}
        </p>
      </div>
    </div>
  );
}
