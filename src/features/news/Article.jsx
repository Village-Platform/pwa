import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { isPublished } from "../../api/catalog";
import { useLoad, useShare } from "../../lib/hooks";
import { useEngagement, withEngagement } from "../../lib/engagement";
import { useRequireUser } from "../../lib/requireUser";
import { useSession } from "../../lib/session";
import { useEngagementActions } from "../../lib/useEngagementActions";
import { formatDate, kindTone } from "../../lib/format";
import { S } from "../../lib/strings";
import { articleShareText, deepLink, shareSignature } from "../../lib/shareTexts";
import Icon from "../../components/Icon.jsx";
import LinkifiedText from "../../components/LinkifiedText";
import ReviewControls from "../../components/ReviewControls.jsx";
import EngagementCounts from "../../components/engagement/EngagementCounts";
import PostActionBar from "../../components/engagement/PostActionBar";
import { CommentInputBar, CommentsSection, useComments } from "./Comments";
import { Badge, ErrorBanner, ScreenTitle, SkeletonRows, VerifiedBadge } from "../../components/ui.jsx";

export default function Article() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: loaded, error, loading, reload } = useLoad(() => Api.article(id).then((r) => r.data), [id]);
  const [override, setOverride] = useState(null); // article after approve / reject
  const a = override?.id === loaded?.id ? override : loaded;
  const { user } = useSession();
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
      text: articleShareText(a.title ?? "", a.body ?? "", shareSignature(deepLink(`news/${a.id}`))),
      contentType: "article",
      id: a.id,
    });

  return (
    <div className={canWrite ? "pb-24" : "pb-8"}>
      <ScreenTitle
        title={S.newsTitle}
        action={
          a && (
            <div className="flex">
              {/* The author (while it is under review) or the super admin; the server sends `can`. */}
              {a.can?.update && (
                <button onClick={() => nav(`/articles/${a.id}/edit`)} className="px-3 text-sm font-bold text-brand">
                  {S.edit}
                </button>
              )}
              <button onClick={share} className="p-2 rounded-full active:bg-surface2" aria-label={S.share}>
                <Icon name="share" />
              </button>
            </div>
          )
        }
      />
      {loading && !a && <SkeletonRows count={3} />}
      <ErrorBanner error={error} onRetry={reload} />
      {a && (
        <article className="px-4 pt-4">
          <div className="flex items-center gap-2">
            <Badge tone={kindTone(a.kind)}>{S.kind[a.kind] || a.kind}</Badge>
            {(a.review_status === "pending" || !a.published_at) && <Badge tone="gold">{S.underReview}</Badge>}
            <span className="text-sm text-muted">{formatDate(a.published_at)}</span>
          </div>
          <h2 className="text-2xl font-extrabold leading-snug mt-3">{a.title}</h2>
          <div className="flex items-center gap-1.5 mt-1">
            <p className="text-sm text-muted">{a.author?.name}</p>
            <VerifiedBadge verified={a.author?.verified} />
          </div>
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
      {open && (
        <div className="mt-6">
          <EngagementCounts article={live} />
          <PostActionBar
            myReaction={live.my_reaction}
            onReact={actions.onReact}
            onComment={actions.onComment}
            onShare={share}
          />
          <div className="mx-4 mb-4 border-t border-line" />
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
