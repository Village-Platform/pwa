import { S } from "../lib/strings";
import Icon from "./Icon.jsx";
import { Badge, IconTile } from "./ui.jsx";

/**
 * Picture-on-top firm card for grids and horizontal rows (Android FirmTile): profile tabs, and later
 * Home. Firms have no photos in the web app yet, so the top shows the category icon on `surface2`.
 * `badge` replaces the default grey category badge (e.g. a status).
 */
export default function FirmTile({ firm, onClick, badge, imageHeight = 118 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-w-0 text-start rounded-2xl bg-surface border border-line overflow-hidden active:bg-surface2"
    >
      <div className="bg-surface2 grid place-items-center" style={{ height: imageHeight }}>
        <IconTile url={firm.category?.icon_url} size={56} />
      </div>
      <div className="px-2.5 py-2 space-y-1">
        <div className="flex items-center gap-1 min-w-0">
          <p className="font-bold text-sm truncate">{firm.name}</p>
          {firm.verified === true && (
            <span role="img" aria-label={S.verified} className="text-brand shrink-0">
              <Icon name="verified" size={14} />
            </span>
          )}
        </div>
        {badge ?? <Badge tone="gray">{firm.category?.name}</Badge>}
      </div>
    </button>
  );
}
