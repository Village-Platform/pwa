import { flushSync } from "react-dom";
import Icon from "./Icon.jsx";
import { S } from "../lib/strings";
import { type LayoutSection, setViewLayout, useViewLayout } from "../lib/viewLayout";

/** The sticky page title's height: an item under it is not in view. */
const TITLE_HEIGHT = 72;

/** The first item in view, by its `data-layout-item`; null at the top of the page. */
function itemInView() {
  if (window.scrollY <= 0) return null;
  const items = [...document.querySelectorAll<HTMLElement>("[data-layout-item]")];
  return items.find((el) => el.getBoundingClientRect().bottom > TITLE_HEIGHT)?.dataset.layoutItem ?? null;
}

/**
 * Switches `section` between a list and a grid, and remembers it (Android ViewLayoutToggle). One button:
 * a tap anywhere on it goes to the other layout, which is its name. Where it stays on screen while the
 * page scrolls, items marked `data-layout-item` keep the user's place.
 */
export default function ViewLayoutToggle({ section, className = "" }: { section: LayoutSection; className?: string }) {
  const layout = useViewLayout(section);
  const other = layout === "list" ? "grid" : "list";
  const onClick = () => {
    const item = itemInView();
    flushSync(() => setViewLayout(section, other));
    if (item) document.querySelector(`[data-layout-item="${item}"]`)?.scrollIntoView({ block: "start" });
  };
  const side = (on: boolean) =>
    `grid h-7 w-9 place-items-center rounded-full ${on ? "bg-primary text-onPrimary" : "text-muted"}`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={other === "grid" ? S.showAsGrid : S.showAsList}
      className={`shrink-0 py-1.5 ${className}`}
    >
      <span className="flex rounded-full border border-line bg-surface p-0.5">
        <span className={side(layout === "grid")}>
          <Icon name="gridView" size={18} />
        </span>
        <span className={side(layout === "list")}>
          <Icon name="viewList" size={18} />
        </span>
      </span>
    </button>
  );
}
