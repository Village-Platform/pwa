import { api, upload } from "./client";
import { imageFileName } from "../lib/images";
import type { Envelope, StoriesFeed, StoriesMeta, Story, StoryGroup, StoryReportReason } from "./types";

// Stories (docs/stories-api.md). Everything the apps show follows from the list: there is no flag to read.
export const stories = {
  /** A page of active stories by author: `limit` authors, after the `before` of an earlier page's `next_cursor`. */
  stories: async (limit: number, before?: number): Promise<StoriesFeed> => {
    const page = `limit=${limit}${before ? `&before=${before}` : ""}`;
    const { data, meta } = await api<{ data: StoryGroup[]; meta?: StoriesMeta }>(`stories?${page}`);
    return { data, meta: meta ?? { can_post: false, next_post_at: null } };
  },
  /** Posts a story, one every 24 hours: text (at most 280 characters) over a background, a picture (up to 2 MB), or both. */
  createStory: async (
    { text, background, image }: { text: string; background: string; image?: Blob },
    onProgress?: (fraction: number) => void,
  ) => {
    const form = new FormData();
    form.append("story[text]", text.trim());
    form.append("story[background]", background);
    if (image) form.append("story[image]", image, imageFileName(image, "story"));
    return (await upload<Envelope<Story>>("stories", { form, onProgress })).data;
  },
  deleteStory: (id: number) => api<null>(`stories/${id}`, { method: "DELETE" }),
  reportStory: (id: number, reason: StoryReportReason, note?: string | null) =>
    api<null>(`stories/${id}/report`, { method: "POST", body: { reason, note: note?.trim() || undefined } }),
};
