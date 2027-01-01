import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { applyAttachments, emptyDraft } from "../../lib/attachments";
import { useLoad } from "../../lib/hooks";
import { arabicNumber } from "../../lib/format";
import { track } from "../../lib/analytics";
import { recordPositive } from "../../lib/supportPrompt";
import { useForm } from "../../lib/useForm";
import { S } from "../../lib/strings";
import { useIsSupporter } from "../../lib/supporter";
import AttachmentsEditor from "../../components/AttachmentsEditor";
import { toast } from "../../components/Toast.jsx";
import SubmissionSent from "../../components/SubmissionSent.jsx";
import SupporterPostNote from "../../components/SupporterPostNote";
import { AlertBox, FieldLabel, FormField, FormPage, Segmented, TextArea } from "../../components/ui.jsx";

const KINDS = ["news", "deaths"];
/** A kind the form offers; older `article` / `announcement` posts (and anything unknown) become news. */
const formKind = (k) => (KINDS.includes(k) ? k : "news");

/** Create (/articles/new, optionally ?kind=deaths) or edit (/articles/:id/edit) a news or deaths post. */
export default function ArticleForm() {
  const { id } = useParams();
  const articleId = id ? Number(id) : null;
  const nav = useNavigate();
  const supporter = useIsSupporter();
  const [params] = useSearchParams();
  const [reviewDialog, setReviewDialog] = useState(null); // saved id: an edit sent for review
  const [sentId, setSentId] = useState(null); // a new article sent for review: the "sent" screen
  // Images: sent after the article itself is saved, one request each (Android ArticleFormViewModel).
  const [images, setImages] = useState(() => emptyDraft());
  const [imageError, setImageError] = useState(null);
  const [progress, setProgress] = useState(null); // 0..1 while an image goes up
  // The article on the server: set after a create, so saving again after a failed upload edits it.
  const serverId = useRef(articleId);

  const load = useLoad(
    () => (articleId ? Api.article(articleId).then((r) => r.data) : Promise.resolve(null)),
    [articleId],
  );

  const done = (savedId) => (articleId ? nav(-1) : nav(`/news/${savedId}`, { replace: true }));

  // `reviewStatus` / `publishedAt` (edit only) pick the review note; they are never sent.
  const initial = { title: "", body: "", kind: formKind(params.get("kind")), reviewStatus: null, publishedAt: null };
  const form = useForm({
    initial,
    // The title is optional (the server's Article only limits its length): the feed leads with the text.
    validate: (f) => (f.body.trim() ? {} : { body: S.errorRequired }),
    submit: async (f) => {
      // Users don't pick a status: the server's review decides when it goes live. A new article asks
      // to be published now; an edit sends no date, so the server keeps its own (Android ArticleFormViewModel).
      const body = {
        title: f.title.trim(),
        body: f.body.trim(),
        kind: f.kind,
        ...(articleId ? {} : { published_at: new Date().toISOString() }),
      };
      const id = serverId.current;
      const res = await (id ? Api.updateArticle(id, body) : Api.createArticle(body));
      serverId.current = res.data.id;
      // The article is saved; now its images. An added image may send it back to review.
      const sync = await applyAttachments(
        images,
        (attachmentId) => Api.deleteArticleAttachment(res.data.id, attachmentId),
        (image) => {
          setProgress(0);
          return Api.addArticleAttachment(res.data.id, image.blob, setProgress);
        },
        (r) => r.data.attachments,
      );
      setProgress(null);
      setImages(sync.draft);
      if (sync.error) throw sync.error;
      return sync.last ?? res;
    },
    onSuccess: (res) => {
      track("article_submit", { mode: articleId ? "edit" : "create", kind: res.data.kind });
      recordPositive();
      // A new article waiting for review gets the "sent" screen (Android ArticleFormScreen).
      if (!articleId && res.data.review_status === "pending") setSentId(res.data.id);
      else if (res.data.review_status === "pending") setReviewDialog(res.data.id);
      else {
        toast(articleId || res.data.review_status !== "approved" ? S.saved : S.articleLive);
        done(res.data.id);
      }
    },
  });
  const { values: f, set, errors, reset } = form;

  // Fill the form once the article to edit has loaded.
  const loaded = load.data;
  useEffect(() => {
    if (!loaded) return;
    reset({
      title: loaded.title,
      body: loaded.body,
      kind: formKind(loaded.kind),
      reviewStatus: loaded.review_status,
      publishedAt: loaded.published_at,
    });
    setImages(emptyDraft(loaded.attachments ?? []));
  }, [loaded, reset]);

  const editImages = (update) => {
    setImages(update);
    setImageError(null);
    form.setError(null);
  };

  if (sentId) {
    return (
      <SubmissionSent
        title={S.articleSentTitle}
        body={S.articleSentBody(S.submissionPending)}
        highlight={S.submissionPending}
        primaryLabel={S.articleSentView}
        onPrimary={() => nav(`/news/${sentId}`, { replace: true })}
        secondaryLabel={S.articleSentAddAnother}
        onSecondary={() => {
          reset(initial);
          setImages(emptyDraft());
          serverId.current = null;
          setSentId(null);
        }}
        onClose={() => (history.length > 1 ? nav(-1) : nav("/", { replace: true }))}
      />
    );
  }

  return (
    <>
      <FormPage
        title={articleId ? S.editArticle : S.addArticle}
        loading={!!articleId && load.loading && !load.data}
        loadError={load.error && !load.data ? load.error : null}
        onRetry={load.reload}
        error={form.error}
        submitting={form.busy}
        onSave={form.save}
        saveLabel={supporter && !articleId ? S.supporter.publish : S.save}
        busyLabel={progress == null ? S.loading : S.listingFormUploading(arabicNumber(Math.round(progress * 100)))}
      >
        <FormField
          label={S.articleTitle}
          value={f.title}
          onChange={(e) => set({ title: e.target.value })}
          error={errors.title}
        />
        <div>
          <FieldLabel>{S.articleKind}</FieldLabel>
          <Segmented
            options={KINDS.map((k) => ({ value: k, label: S.kind[k] }))}
            selected={f.kind}
            onSelect={(k) => set({ kind: k })}
          />
        </div>
        {!articleId ? (
          supporter ? (
            <SupporterPostNote>{S.supporter.articleNote}</SupporterPostNote>
          ) : (
            <p className="text-xs text-muted">{S.articleReviewNote}</p>
          )
        ) : !supporter && f.reviewStatus === "approved" && f.publishedAt ? (
          // The server sends an author's edit of a published article back for review (Articles::Update),
          // a supporter's stays live.
          <p className="text-xs text-muted">{S.articleEditReviewNote}</p>
        ) : null}
        <TextArea
          label={S.articleBody}
          value={f.body}
          onChange={(e) => set({ body: e.target.value })}
          error={errors.body}
        />
        <AttachmentsEditor
          draft={images}
          onChange={editImages}
          onUnreadable={() => setImageError(S.errorImageUnreadable)}
          disabled={form.busy}
        />
        {imageError && <p className="text-xs text-bad">{imageError}</p>}
      </FormPage>

      {reviewDialog && (
        <AlertBox
          title={S.submissionSuccessTitle}
          body={S.articleSentForReview}
          onClose={() => {
            const savedId = reviewDialog;
            setReviewDialog(null);
            done(savedId);
          }}
        />
      )}
    </>
  );
}
