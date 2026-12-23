import type { StoriesFeed, StoriesMeta, Story, StoryGroup } from "@/api/types";

const HOUR = 3_600_000;

export const story = (id: number, over: Partial<Story> = {}): Story => ({
  id,
  text: `story ${id}`,
  background: "green",
  image_url: null,
  created_at: new Date(Date.now() - 2 * HOUR).toISOString(),
  expires_at: new Date(Date.now() + HOUR).toISOString(),
  can: { destroy: false, report: true },
  ...over,
});

export const group = (authorId: number, name: string, stories: Story[]): StoryGroup => ({
  author: { id: authorId, name, verified: false, avatar_url: null },
  stories,
});

export const feedOf = (data: StoryGroup[], meta: Partial<StoriesMeta> = {}): StoriesFeed => ({
  data,
  meta: { can_post: false, next_post_at: null, ...meta },
});
