import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { useLoad } from "../../lib/hooks";
import { track } from "../../lib/analytics";
import { recordPositive } from "../../lib/supportPrompt";
import { useForm } from "../../lib/useForm";
import { S } from "../../lib/strings";
import { toast } from "../../components/Toast.jsx";
import SubmissionSent from "../../components/SubmissionSent.jsx";
import { AlertBox, FieldLabel, FormField, FormPage, Segmented, SwitchRow, TextArea } from "../../components/ui.jsx";

const KINDS = ["news", "deaths"];
/** A kind the form offers; older `article` / `announcement` posts (and anything unknown) become news. */
const formKind = (k) => (KINDS.includes(k) ? k : "news");

/** Create (/articles/new, optionally ?kind=deaths) or edit (/articles/:id/edit) a news or deaths post. */
export default function ArticleForm() {
  const { id } = useParams();
  const articleId = id ? Number(id) : null;
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [reviewDialog, setReviewDialog] = useState(null); // saved id: an edit sent for review, or a draft
  const [sentId, setSentId] = useState(null); // a new article sent for review: the "sent" screen

  const load = useLoad(
    () => (articleId ? Api.article(articleId).then((r) => r.data) : Promise.resolve(null)),
    [articleId],
  );

  const done = (savedId) => (articleId ? nav(-1) : nav(`/news/${savedId}`, { replace: true }));

  const initial = { title: "", body: "", kind: formKind(params.get("kind")), published: true, publishedAt: null };
  const form = useForm({
    initial,
    validate: (f) => {
      const errs = {};
      if (!f.title.trim()) errs.title = S.errorRequired;
      if (!f.body.trim()) errs.body = S.errorRequired;
      return errs;
    },
    submit: (f) => {
      // Published: keep the original date, or publish now. Draft: no date (Android ArticleFormViewModel).
      const published_at = f.published ? f.publishedAt || new Date().toISOString() : null;
      const body = { title: f.title.trim(), body: f.body.trim(), kind: f.kind, published_at };
      return articleId ? Api.updateArticle(articleId, body) : Api.createArticle(body);
    },
    onSuccess: (res) => {
      track("article_submit", { mode: articleId ? "edit" : "create", kind: res.data.kind });
      recordPositive();
      // A new article waiting for review gets the "sent" screen (Android ArticleFormScreen).
      if (!articleId && res.data.review_status === "pending") setSentId(res.data.id);
      else if (res.data.review_status === "pending" || !res.data.published_at) setReviewDialog(res.data.id);
      else {
        toast(S.saved);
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
      published: !!loaded.published_at,
      publishedAt: loaded.published_at,
    });
  }, [loaded, reset]);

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
        {!articleId && <p className="text-sm text-muted">{S.articleReviewNote}</p>}
        <SwitchRow label={S.published} checked={f.published} onChange={(v) => set({ published: v })} />
        <TextArea
          label={S.articleBody}
          rows={10}
          value={f.body}
          onChange={(e) => set({ body: e.target.value })}
          error={errors.body}
        />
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
