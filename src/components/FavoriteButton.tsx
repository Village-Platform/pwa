import type { MouseEvent } from "react";
import Icon from "./Icon.jsx";
import { toast } from "./Toast.jsx";
import { engagement, type FavoriteKind, useIsFavorite } from "../lib/engagement";
import { useRequireUser } from "../lib/requireUser";
import { S } from "../lib/strings";

/**
 * The heart (Android FavoriteButton): filled red when saved, outlined when not. Shown to everyone; a
 * guest's tap asks them to sign in. `server` is the record's `is_favorite`; this run's changes win.
 * `overPhoto` draws it on a dark round backdrop for the firm page header.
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
  const onClick = (e: MouseEvent) => {
    // It sits inside clickable rows: the tap must not open the record.
    e.stopPropagation();
    e.preventDefault();
    requireUser(S.loginToSave, () => {
      engagement.setFavorite(kind, id, !saved).catch((err: Error) => toast(err.message || S.genericError));
    });
  };
  const tone = saved ? "text-[#E0455A]" : overPhoto ? "text-white" : "text-muted";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? S.favoriteRemove : S.favoriteAdd}
      style={{ width: size, height: size }}
      className={`shrink-0 grid place-items-center rounded-full ${tone} ${
        overPhoto ? "bg-black/35 backdrop-blur-sm" : "active:bg-surface2"
      }`}
    >
      <Icon name={saved ? "favorite" : "favoriteBorder"} size={Math.round(size * 0.55)} />
    </button>
  );
}
