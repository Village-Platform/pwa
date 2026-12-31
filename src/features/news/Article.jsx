import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { isPublished } from "../../api/catalog";
import { useLoad, useShare } from "../../lib/hooks";
import { useEngagement, withEngagement } from "../../lib/engagement";
import { useRequireUser } from "../../lib/requireUser";
import { useSession } from "../../lib/session";
import { useEngagementActions } from "../../lib/useEngagementActions";
import { displayTitle, formatDate } from "../../lib/format";
import { S } from "../../lib/strings";
import { articleShareText, shareSignature, shareUrl } from "../../lib/shareTexts";
import Icon from "../../components/Icon.jsx";
import LinkifiedText from "../../components/LinkifiedText";
import ReviewControls from "../../components/ReviewControls.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import ImageViewer from "../../components/ImageViewer";
import PostImages from "../../components/engagement/PostImages.jsx";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import { toast } from "../../components/Toast.jsx";
import { canDelete, canEdit } from "../../lib/access";
import { recordPositive } from "../../lib/supportPrompt";
import EngagementCounts from "../../components/engagement/EngagementCounts";
import PostActionBar from "../../components/engagement/PostActionBar";
import ReactionsSheet from "../../components/engagement/ReactionsSheet";
import { CommentInputBar, CommentsSection, useComments } from "./Comments";
import { Badge, ErrorBanner, ScreenTitle, SkeletonRows, VerifiedBadge } from "../../components/ui.jsx";

export default function Article() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useSession();
  const [deleting, setDeleting] = useState(false);
  const [viewerStart, setViewerStart] = useState(null);
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const { data: loaded, error, loading, reload } = useLoad(() => Api.article(id).then((r) => r.data), [id]);
  const [override, setOverride] = useState(null); // article after approve / reject
  const a = override?.id === loaded?.id ? override : loaded;
  const requireUser = useRequireUser();
  const engaged = useEngagement();
  const live = a ? withEngagement(a, engaged) : null;
  // Reactions and comments only on a public article (approved and published).
  const open = !!a && isPublished(a);
  const canWrite = open && (!user || !!a.can?.comment);

  const inputRef = useRef(null);
  const commentsRef = useRef(null);
  const focusInput = useCallback(() => inputRef.current?.focus(), []);
  const actions = useEngagementActions(a, { onComment: focusInput });
  const liveCount = useRef(0);
  liveCount.current = live?.comments_count ?? 0;
  const comments = useComments(open ? a.id : null, () => liveCount.current);

  // ?comments=1 (a feed's comment button, a notification): once the comments are in, scroll to them
  // and, for a user who may comment, focus the field.
  const [params] = useSearchParams();
  const wantsComments = params.get("comments") === "1" || params.get("comments") === "true";
  const scrolled = useRef(false);
  useEffect(() => {
    if (!wantsComments || scrolled.current || !comments.state.loaded) return;
    scrolled.current = true;
    commentsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    if (user && a?.can?.comment) inputRef.current?.focus({ preventScroll: true });
  }, [wantsComments, comments.state.loaded, user, a]);

  const shareArticle = useShare();
  const share = () =>
    shareArticle({
      title: a.title || undefined,
      text: articleShareText(a.title ?? "", a.body ?? "", shareSignature(shareUrl(`news/${a.id}`))),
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
    <div className={canWrite ? "pb-24" : "pb-8"}>
      <ScreenTitle
        title={S.tabNews}
        action={
          a && (
            <div className="flex">
              <button onClick={share} className="p-2 rounded-full active:bg-surface2" aria-label={S.share}>
                <Icon name="shareOutline" />
              </button>
              {/* The author (while it is under review) or the super admin; the server sends `can`. */}
              <OwnerItemMenu
                label={S.manageArticle}
                deleteTitle={S.deleteArticleTitle}
                deleteBody={S.deleteArticleBody(displayTitle(a.title, a.body))}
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
        <article className="pt-4">
          <div className="px-4">
            {(a.review_status === "pending" || !a.published_at) && (
              <div className="mb-3">
                <Badge tone="gold">{S.underReview}</Badge>
              </div>
            )}
            {/* The author, then the date under the name (Android ArticleScreen); no kind badge. */}
            {a.author && (
              <button
                type="button"
                onClick={() => nav(`/users/${a.author.id}`)}
                className="flex items-center gap-2.5 text-start max-w-full rounded-xl active:bg-surface2"
              >
                <UserAvatar user={a.author} size={44} round />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold truncate">{a.author.name}</span>
                    <VerifiedBadge verified={a.author.verified} badge={a.author.badge} />
                  </span>
                  <span className="block text-xs text-muted">{formatDate(a.published_at)}</span>
                </span>
              </button>
            )}
            {a.title?.trim() && <h2 className="text-2xl font-black leading-snug mt-3">{a.title}</h2>}
            {/* Plain text from the API, rendered as text (never as HTML). */}
            <LinkifiedText text={a.body ?? ""} className="mt-3 leading-7 whitespace-pre-line text-[17px]" />
          </div>
          {a.attachments?.length > 0 && (
            <div className="mt-3.5">
              <PostImages attachments={a.attachments} onOpen={setViewerStart} />
            </div>
          )}
          <div className="px-4">
            {a.rejection_reason && a.review_status === "rejected" && (
              <p className="mt-4 text-sm text-bad">{a.rejection_reason}</p>
            )}
            {a.can?.review && a.review_status === "pending" && (
              <div className="mt-6 space-y-2 border-t border-line pt-4">
                <h2 className="font-bold">{S.reviewArticle}</h2>
                <ReviewControls kind="article" id={a.id} onChanged={(x) => setOverride(x)} />
              </div>
            )}
          </div>
        </article>
      )}
      {open && (
        <div className="mt-1.5">
          <EngagementCounts article={live} onReactions={() => setReactorsOpen(true)} />
          <PostActionBar
            myReaction={live.my_reaction}
            onReact={actions.onReact}
            onComment={actions.onComment}
            onShare={share}
          />
          <div className="mb-3.5 border-t border-line" />
          <div ref={commentsRef} className="scroll-mt-16">
            <CommentsSection
              state={comments.state}
              onRetry={comments.load}
              onLoadMore={comments.loadMore}
              onEdit={comments.edit}
              onDelete={comments.remove}
            />
          </div>
        </div>
      )}
      {viewerStart != null && a && (
        <ImageViewer
          urls={(a.attachments ?? []).map((p) => p.url)}
          start={viewerStart}
          onClose={() => setViewerStart(null)}
        />
      )}
      {reactorsOpen && a && (
        <ReactionsSheet
          articleId={a.id}
          onClose={() => setReactorsOpen(false)}
          onOpenProfile={(userId) => nav(`/users/${userId}`)}
        />
      )}
      {canWrite && (
        <CommentInputBar
          signedIn={!!user}
          sending={comments.state.sending}
          onRequireSignIn={() => requireUser(S.loginToComment, () => {})}
          onSend={comments.send}
          inputRef={inputRef}
        />
      )}
    </div>
  );
}
