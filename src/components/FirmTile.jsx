import { S } from "../lib/strings";
import Icon from "./Icon.jsx";
import { Badge, PhotoOrMark } from "./ui.jsx";
import { firmCover } from "../lib/format";

/**
 * Picture-on-top firm card for grids and horizontal rows (Android FirmTile): Home's featured row and the
 * profile tabs. The top is the firm's cover photo, or the app mark on `surface2` (Android PhotoOrMark).
 * `badge` replaces the default grey category badge (e.g. a status).
 */
export default function FirmTile({ firm, onClick, badge, imageHeight = 118 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-w-0 text-start rounded-2xl bg-surface border border-line overflow-hidden active:bg-surface2"
    >
      <div style={{ height: imageHeight }}>
        <PhotoOrMark url={firmCover(firm)} className="size-full" />
      </div>
      <div className="px-2.5 py-2 space-y-1">
        <div className="flex items-center gap-1 min-w-0">
          <p className="font-bold text-sm truncate">{firm.name}</p>
          {firm.verified === true && (
            <span role="img" aria-label={S.badgeVerifiedFirm} className="text-brand shrink-0">
              <Icon name="verifiedUser" size={14} />
            </span>
          )}
        </div>
        {badge ?? <Badge tone="gray">{firm.category?.name}</Badge>}
      </div>
    </button>
  );
}
