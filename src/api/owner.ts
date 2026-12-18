import { api, upload } from "./client";
import { imageFileName } from "../lib/images";
import type { Article, ArticleInput, Envelope, Firm, FirmInput, FirmStatus, Page } from "./types";

type Paging = { page?: number; perPage?: number };

// Owners (and reviewers): firms and articles. Nulls are sent on purpose so a cleared field is
// cleared on the server.
export const owner = {
  myFirms: ({ page = 1, perPage = 20 }: Paging = {}) =>
    api<Page<Firm>>("firms", { query: { mine: "true", page, per_page: perPage } }),
  myArticles: ({ page = 1, perPage = 20 }: Paging = {}) =>
    api<Page<Article>>("articles", { query: { mine: "true", page, per_page: perPage } }),
  createFirm: (firm: FirmInput) => api<Envelope<Firm>>("firms", { method: "POST", body: { firm } }),
  updateFirm: (id: number, firm: FirmInput) => api<Envelope<Firm>>(`firms/${id}`, { method: "PATCH", body: { firm } }),
  setFirmStatus: (id: number, status: FirmStatus) =>
    api<Envelope<Firm>>(`firms/${id}`, { method: "PATCH", body: { firm: { status } } }),
  deleteFirm: (id: number) => api<null>(`firms/${id}`, { method: "DELETE" }),
  createArticle: (article: ArticleInput) => api<Envelope<Article>>("articles", { method: "POST", body: { article } }),
  updateArticle: (id: number, article: ArticleInput) =>
    api<Envelope<Article>>(`articles/${id}`, { method: "PATCH", body: { article } }),
  deleteArticle: (id: number) => api<null>(`articles/${id}`, { method: "DELETE" }),
  // Images, one per request (PNG/JPEG/WEBP up to 4 MB, at most 5). Each answers with the whole record:
  // a new image can send it back to review.
  addFirmAttachment: (firmId: number, image: Blob, onProgress?: (fraction: number) => void) =>
    upload<Envelope<Firm>>(`firms/${firmId}/attachments`, { form: imageForm(image), onProgress }),
  deleteFirmAttachment: (firmId: number, id: number) =>
    api<Envelope<Firm>>(`firms/${firmId}/attachments/${id}`, { method: "DELETE" }),
  addArticleAttachment: (articleId: number, image: Blob, onProgress?: (fraction: number) => void) =>
    upload<Envelope<Article>>(`articles/${articleId}/attachments`, { form: imageForm(image), onProgress }),
  deleteArticleAttachment: (articleId: number, id: number) =>
    api<Envelope<Article>>(`articles/${articleId}/attachments/${id}`, { method: "DELETE" }),
};

/** The multipart body of an image upload: one `file` part. */
function imageForm(image: Blob) {
  const form = new FormData();
  form.append("file", image, imageFileName(image, "image"));
  return form;
}
