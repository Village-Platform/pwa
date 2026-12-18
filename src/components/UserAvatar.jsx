import { useState } from "react";
import { assetUrl } from "../api/client";
import { S } from "../lib/strings";
import { LetterAvatar } from "./ui.jsx";

/**
 * A person's picture, or the first letter of their name when there is none or it fails to load
 * (Android UserAvatar). `user` is a User or a PublicUser: `{ name, avatar_url }`. With `onClick` it is a
 * button that opens the picture.
 */
export default function UserAvatar({ user, size = 56, onClick }) {
  const url = assetUrl(user?.avatar_url);
  // Remember which URL failed, so a new picture gets its own try.
  const [failed, setFailed] = useState(null);
  const radius = size * 0.28;
  const face =
    url && failed !== url ? (
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        className="object-cover bg-surface2 shrink-0"
        style={{ width: size, height: size, borderRadius: radius }}
        onError={() => setFailed(url)}
      />
    ) : (
      <LetterAvatar name={user?.name} size={size} />
    );
  if (!onClick) return face;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={S.viewPhoto}
      className="shrink-0"
      style={{ borderRadius: radius }}
    >
      {face}
    </button>
  );
}
