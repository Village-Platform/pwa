import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { useLoad } from "../../lib/hooks";
import { S } from "../../lib/strings";
import { useViewLayout } from "../../lib/viewLayout";
import CategoryTile from "../../components/CategoryTile.jsx";
import Icon from "../../components/Icon.jsx";
import ViewLayoutToggle from "../../components/ViewLayoutToggle";
import { ErrorBanner, MessageBox, ScreenTitle, SkeletonRows } from "../../components/ui.jsx";

/** Every category, as tiles or rows (Android CategoriesScreen): «عرض الكل» on Home's strip. */
export default function Categories() {
  const nav = useNavigate();
  const grid = useViewLayout("categories") === "grid";
  const cats = useLoad(() => Api.categories().then((r) => r.data));
  const items = cats.data ?? [];
  const open = (c) => nav(`/explore?category=${c.id}`);
  return (
    <div className="pb-6">
      <ScreenTitle title={S.sectionCategories} action={<ViewLayoutToggle section="categories" className="px-2" />} />
      {cats.loading && !cats.data && <SkeletonRows />}
      {!cats.data && <ErrorBanner error={cats.error} onRetry={cats.reload} />}
      {cats.data && items.length === 0 && <MessageBox text={S.categoriesEmpty} />}
      <div className={`px-4 pt-2 ${grid ? "grid grid-cols-3 gap-2.5" : "space-y-2.5"}`}>
        {items.map((c) =>
          grid ? (
            <button
              key={c.id}
              type="button"
              onClick={() => open(c)}
              className="flex min-w-0 flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-1.5 py-3 active:bg-surface2"
            >
              <CategoryTile url={c.icon_url} />
              <span className="line-clamp-2 min-h-[2lh] text-center text-xs font-bold text-ink">{c.name}</span>
            </button>
          ) : (
            <button
              key={c.id}
              type="button"
              onClick={() => open(c)}
              className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 text-start active:bg-surface2"
            >
              <CategoryTile url={c.icon_url} size={48} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink">{c.name}</span>
                {c.description?.trim() && <span className="block truncate text-xs text-muted">{c.description}</span>}
              </span>
              <Icon name="chevron" size={20} className="shrink-0 text-muted" />
            </button>
          ),
        )}
      </div>
    </div>
  );
}
