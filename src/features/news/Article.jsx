import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { useLoad, useShare } from "../../lib/hooks";
import { formatDate, kindLabel, kindTone } from "../../lib/format";
import { S } from "../../lib/strings";
import { articleShareText, deepLink, shareSignature } from "../../lib/shareTexts";
import Icon from "../../components/Icon.jsx";
import LinkifiedText from "../../components/LinkifiedText";
import ReviewControls from "../../components/ReviewControls.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import { toast } from "../../components/Toast.jsx";
import { canDelete, canEdit } from "../../lib/access";
import { useSession } from "../../lib/session";
import { recordPositive } from "../../lib/supportPrompt";
import { Badge, ErrorBanner, ScreenTitle, SkeletonRows, VerifiedBadge } from "../../components/ui.jsx";

export default function Article() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useSession();
  const [deleting, setDeleting] = useState(false);
  const { data: loaded, error, loading, reload } = useLoad(() => Api.article(id).then((r) => r.data), [id]);
  const [override, setOverride] = useState(null); // article after approve / reject
  const a = override?.id === loaded?.id ? override : loaded;

  const shareArticle = useShare();
  const share = () =>
    shareArticle({
      title: a.title || undefined,
      text: articleShareText(a.title ?? "", a.body ?? "", shareSignature(deepLink(`news/${a.id}`))),
      contentType: "article",
      id: a.id,
    });
  const remove = async () => {
    setDeleting(true);
    try {
      await Api.deleteArticle(a.id);
      recordPositive();
      toast(S.deleted);
      if (history.length > 1) nav(-1);
      else nav("/news", { replace: true });
    } catch (e) {
      toast(e.message);
      setDeleting(false);
    }
  };

  return (
    <div className="pb-8">
      <ScreenTitle
        title={S.newsTitle}
        action={
          a && (
            <div className="flex">
              <button onClick={share} className="p-2 rounded-full active:bg-surface2" aria-label={S.share}>
                <Icon name="share" />
              </button>
              {/* The author (while it is under review) or the super admin; the server sends `can`. */}
              <OwnerItemMenu
                label={S.manageArticle}
                deleteTitle={S.deleteArticleTitle}
                deleteBody={S.deleteArticleBody(a.title)}
                onEdit={canEdit(a, user) ? () => nav(`/articles/${a.id}/edit`) : null}
                onDelete={canDelete(a, user) ? remove : null}
                busy={deleting}
              />
            </div>
          )
        }
      />
      {loading && !a && <SkeletonRows count={3} />}
      <ErrorBanner error={error} onRetry={reload} />
      {a && (
        <article className="px-4 pt-4">
          <div className="flex items-center gap-2">
            <Badge tone={kindTone(a.kind)}>{kindLabel(a.kind)}</Badge>
            {(a.review_status === "pending" || !a.published_at) && <Badge tone="gold">{S.underReview}</Badge>}
            <span className="text-sm text-muted">{formatDate(a.published_at)}</span>
          </div>
          <h2 className="text-2xl font-extrabold leading-snug mt-3">{a.title}</h2>
          {a.author && (
            <button
              type="button"
              onClick={() => nav(`/users/${a.author.id}`)}
              className="flex items-center gap-2.5 mt-3 text-start max-w-full"
            >
              <UserAvatar user={a.author} size={44} />
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="font-bold truncate">{a.author.name}</span>
                <VerifiedBadge verified={a.author.verified} />
              </span>
            </button>
          )}
          {/* Plain text from the API, rendered as text (never as HTML). */}
          <LinkifiedText text={a.body ?? ""} className="mt-5 leading-loose whitespace-pre-line text-[17px]" />
          {a.rejection_reason && a.review_status === "rejected" && (
            <p className="mt-4 text-sm text-bad">{a.rejection_reason}</p>
          )}
          {a.can?.review && a.review_status === "pending" && (
            <div className="mt-6 space-y-2 border-t border-line pt-4">
              <h2 className="font-bold">{S.reviewArticle}</h2>
              <ReviewControls kind="article" id={a.id} onChanged={(x) => setOverride(x)} />
            </div>
          )}
        </article>
      )}
    </div>
  );
}
