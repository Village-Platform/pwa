import { useNavigate } from "react-router-dom";
import { useCallback, useState } from "react";
import { Api } from "../../api/endpoints";
import { canDelete, canEdit } from "../../lib/access";
import { useEngagement, withEngagement } from "../../lib/engagement";
import { displayTitle } from "../../lib/format";
import { usePaged, useShare } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { articleShareText, deepLink, shareSignature } from "../../lib/shareTexts";
import { S } from "../../lib/strings";
import { recordPositive } from "../../lib/supportPrompt";
import { useEngagementActions } from "../../lib/useEngagementActions";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import PagedList from "../../components/PagedList.jsx";
import { toast } from "../../components/Toast.jsx";
import { FilterChipsRow, ScreenTitle, SkeletonRows } from "../../components/ui.jsx";
import FeedPost from "./FeedPost.jsx";

const KINDS = [
  { value: null, label: S.all },
  { value: "news", label: S.filterNews },
  { value: "deaths", label: S.filterDeaths },
];

/** The news feed (Android `NewsScreen`): the kind chips, then full-width posts one under the other. */
export default function News() {
  const [kind, setKind] = useState(null);
  const list = usePaged((page) => Api.articles({ kind, page }), [kind]);
  // Posts deleted from their ⋮ here leave the feed at once.
  const [removed, setRemoved] = useState(() => new Set());
  const items = list.items.filter((a) => !removed.has(a.id));

  return (
    <div className="pb-6">
      <ScreenTitle title={S.newsTitle} back={false} />
      <FilterChipsRow items={KINDS} selected={kind} onSelect={setKind} />
      <PagedList
        list={list}
        items={items}
        empty={S.noNews}
        className="mt-2.5 flex flex-col gap-2.5"
        skeleton={(count) => <SkeletonRows count={count} />}
        renderItem={(a) => (
          <FeedItem key={a.id} article={a} onDeleted={() => setRemoved((s) => new Set(s).add(a.id))} />
        )}
      />
    </div>
  );
}

function FeedItem({ article, onDeleted }) {
  const nav = useNavigate();
  const { user } = useSession();
  const live = withEngagement(article, useEngagement());
  const [deleting, setDeleting] = useState(false);
  // The comment button opens the article at its comments (Android `onComments`); a guest signs in there.
  const openComments = useCallback(() => nav(`/news/${article.id}?comments=1`), [nav, article.id]);
  const { onReact } = useEngagementActions(article, { onComment: openComments });
  const mayComment = !user || !!article.can?.comment;
  const share = useShare();

  const remove = async () => {
    setDeleting(true);
    try {
      await Api.deleteArticle(article.id);
      recordPositive();
      toast(S.deleted);
      onDeleted();
    } catch (e) {
      toast(e.message);
      setDeleting(false);
    }
  };
  const mayEdit = canEdit(article, user);
  const mayDelete = canDelete(article, user);

  return (
    <FeedPost
      post={live}
      onOpen={() => nav(`/news/${article.id}`)}
      onAuthor={(id) => nav(`/users/${id}`)}
      onReact={onReact}
      onComment={mayComment ? openComments : undefined}
      onShare={() =>
        share({
          title: article.title || undefined,
          text: articleShareText(
            article.title ?? "",
            article.body ?? "",
            shareSignature(deepLink(`news/${article.id}`)),
          ),
          contentType: "article",
          id: article.id,
        })
      }
      ownerMenu={
        (mayEdit || mayDelete) && (
          <OwnerItemMenu
            label={S.manageArticle}
            deleteTitle={S.deleteArticleTitle}
            deleteBody={S.deleteArticleBody(displayTitle(article.title, article.body))}
            onEdit={mayEdit ? () => nav(`/articles/${article.id}/edit`) : null}
            onDelete={mayDelete ? remove : null}
            busy={deleting}
          />
        )
      }
    />
  );
}
