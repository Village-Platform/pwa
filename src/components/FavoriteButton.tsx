import type { MouseEvent } from "react";
import Icon from "./Icon.jsx";
import { toast } from "./Toast.jsx";
import { engagement, type FavoriteKind, useIsFavorite } from "../lib/engagement";
import { useRequireUser } from "../lib/requireUser";
import { S } from "../lib/strings";

// Each kind's wording (Android: favorite_add / listing_favorite_add, login_to_save / listing_login_to_save).
const WORDS: Record<FavoriteKind, { add: string; remove: string; login: string }> = {
  firm: { add: S.favoriteAdd, remove: S.favoriteRemove, login: S.loginToSave },
  listing: { add: S.listingFavoriteAdd, remove: S.listingFavoriteRemove, login: S.listingLoginToSave },
};

/**
 * The heart (Android FavoriteButton): filled red when saved, outlined when not. Shown to everyone; a
 * guest's tap asks them to sign in. `server` is the record's `is_favorite`; this run's changes win.
 * `overPhoto` draws it on a dark round backdrop for photo headers (firm and listing pages).
 */
export default function FavoriteButton({
  kind,
  id,
  server,
  overPhoto = false,
  size = 40,
}: {
  kind: FavoriteKind;
  id: number;
  server?: boolean | null;
  overPhoto?: boolean;
  size?: number;
}) {
  const saved = useIsFavorite(kind, id, server);
  const requireUser = useRequireUser();
  const words = WORDS[kind];
  const onClick = (e: MouseEvent) => {
    // It sits inside clickable rows: the tap must not open the record.
    e.stopPropagation();
    e.preventDefault();
    requireUser(words.login, () => {
      engagement.setFavorite(kind, id, !saved).catch((err: Error) => toast(err.message || S.genericError));
    });
  };
  const tone = saved ? "text-[#E0455A]" : overPhoto ? "text-white" : "text-muted";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? words.remove : words.add}
      style={{ width: size, height: size }}
      className={`shrink-0 grid place-items-center rounded-full ${tone} ${
        overPhoto ? "bg-black/35 backdrop-blur-sm" : "active:bg-surface2"
      }`}
    >
      <Icon name={saved ? "favorite" : "favoriteBorder"} size={Math.round(size * 0.55)} />
    </button>
  );
}
