import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { assetUrl } from "../api/client";
import { S } from "../lib/strings";
import Icon from "./Icon.jsx";
import { LetterAvatar } from "./ui.jsx";

/**
 * A person's picture, or the first letter of their name when there is none or it fails to load
 * (Android UserAvatar). `user` is a User or a PublicUser: `{ name, avatar_url }`. With `onClick` it is a
 * button that opens the picture. A rounded square by default (edit profile); `round` makes it a circle,
 * as Android clips it everywhere else (حسابي, profiles, posts, comments, the owner card).
 */
export default function UserAvatar({ user, size = 56, round = false, onClick = undefined }) {
  const url = assetUrl(user?.avatar_url);
  // Remember which URL failed, so a new picture gets its own try.
  const [failed, setFailed] = useState(null);
  const radius = round ? "50%" : size * 0.28;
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
      <LetterAvatar name={user?.name} size={size} round={round} />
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

/**
 * The button that opens حسابي (Android ProfileAvatar), at the end of the Home header and the start of
 * Explore's: the signed-in user's picture or letter in a circle, or a person icon on surface2 for a guest.
 */
export function ProfileAvatar({ user, size = 42 }) {
  const nav = useNavigate();
  return (
    <button
      type="button"
      onClick={() => nav("/account")}
      aria-label={user ? S.homeProfileDescription(user.name) : S.tabAccount}
      className="shrink-0 rounded-full overflow-hidden grid place-items-center bg-surface2 text-muted"
      style={{ width: size, height: size }}
    >
      {user ? <UserAvatar user={user} size={size} round /> : <Icon name="person" size={size * 0.5} />}
    </button>
  );
}
