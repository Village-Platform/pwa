import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { usePaged } from "../../lib/hooks";
import { relativeTime } from "../../lib/format";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import { toast } from "../../components/Toast.jsx";
import { Badge, NewsRow, ScreenTitle } from "../../components/ui.jsx";

const TONE = { approved: "green", pending: "gold", rejected: "red" };

/** The author's own articles in every state, each with its review status and any rejection reason. */
export default function MyArticles() {
  const nav = useNavigate();
  const list = usePaged((page) => Api.myArticles({ page }), []);
  const [removed, setRemoved] = useState(() => new Set()); // deleted here, until the next refresh
  const [deletingId, setDeletingId] = useState(null);

  const remove = async (article) => {
    setDeletingId(article.id);
    try {
      await Api.deleteArticle(article.id);
      setRemoved((s) => new Set(s).add(article.id));
      toast(S.deleted);
    } catch (e) {
      toast(e.message);
    } finally {
      setDeletingId(null);
    }
  };
  return (
    <div className="pb-6">
      <ScreenTitle
        title={S.myArticles}
        action={
          <button onClick={() => nav("/articles/new")} className="p-2 text-brand" aria-label={S.addArticle}>
            <Icon name="plus" size={26} />
          </button>
        }
      />
      <PullToRefresh onRefresh={list.refresh}>
        <PagedList
          list={list}
          items={list.items.filter((a) => !removed.has(a.id))}
          skeletons={[3, 1]}
          empty={S.noMyArticles}
          className="px-4 pt-4 space-y-2.5"
          renderItem={(a) => (
            <div key={a.id} className="space-y-1">
              <div className="flex items-center justify-between min-h-6">
                <Badge tone={TONE[a.review_status] ?? "gold"}>
                  {S.reviewStatus[a.review_status] || a.review_status}
                </Badge>
                {/* All the user's own; the server's `can` narrows it (Android MyArticlesScreen). */}
                <div className="-my-3">
                  <OwnerItemMenu
                    label={S.myArticleMore}
                    deleteTitle={S.deleteArticleTitle}
                    deleteBody={S.deleteArticleBody(a.title)}
                    onEdit={a.can?.update !== false ? () => nav(`/articles/${a.id}/edit`) : null}
                    onDelete={a.can?.destroy !== false ? () => remove(a) : null}
                    busy={deletingId === a.id}
                  />
                </div>
              </div>
              <NewsRow
                article={a}
                relative={relativeTime(a.published_at || a.created_at)}
                onClick={() => nav(`/news/${a.id}`)}
              />
              {a.rejection_reason && <p className="text-sm text-bad px-1">{a.rejection_reason}</p>}
            </div>
          )}
        />
      </PullToRefresh>
    </div>
  );
}
