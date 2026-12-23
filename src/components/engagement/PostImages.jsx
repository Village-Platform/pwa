import { useState } from "react";
import { assetUrl } from "../../api/client";
import { postPhotoRatio } from "../../lib/photoRatio";
import { S } from "../../lib/strings";
import { BrandMark } from "../ui.jsx";

/**
 * A post's photos full width (Android `PostImages`): one in its own shape (see `postPhotoRatio`), two
 * side by side, three or more as one wide on top and two below, the last with «+N» for the rest.
 * A tap calls `onOpen(index)`. `attachments` are `{ url, width?, height? }` with URLs relative to the
 * API host.
 */
export default function PostImages({ attachments, onOpen }) {
  const list = attachments ?? [];
  const cell = (index, className, extra = 0, style) => (
    <button
      key={index}
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(index);
      }}
      aria-label={S.viewPhoto}
      className={`relative block overflow-hidden ${className}`}
      style={style}
    >
      <PhotoOrMark url={list[index].url} />
      {extra > 0 && (
        <span className="absolute inset-0 grid place-items-center bg-black/45 text-2xl font-bold text-white" dir="ltr">
          {S.moreImages(extra)}
        </span>
      )}
    </button>
  );

  if (list.length === 0) return null;
  if (list.length === 1) {
    const aspectRatio = postPhotoRatio(list[0].width, list[0].height);
    return <div data-testid="post-images">{cell(0, "w-full", 0, { aspectRatio })}</div>;
  }
  if (list.length === 2) {
    return (
      <div data-testid="post-images" className="flex w-full aspect-[2/1] gap-0.5">
        {cell(0, "flex-1 h-full")}
        {cell(1, "flex-1 h-full")}
      </div>
    );
  }
  return (
    <div data-testid="post-images" className="flex w-full flex-col gap-0.5">
      {cell(0, "w-full aspect-video")}
      <div className="flex w-full aspect-[2.4/1] gap-0.5">
        {cell(1, "flex-1 h-full")}
        {cell(2, "flex-1 h-full", list.length - 3)}
      </div>
    </div>
  );
}

/** The photo, or the app mark on a soft background while it loads or if it fails (Android `PhotoOrMark`). */
function PhotoOrMark({ url }) {
  const src = assetUrl(url);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <span className="absolute inset-0 grid place-items-center bg-surface2">
      {!loaded && <BrandMark className="h-[30%] w-auto object-contain" />}
      {src && !failed && (
        <img
          src={src}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover ${loaded ? "" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
