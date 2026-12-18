import { describe, expect, it } from "vitest";
import { reactionOf, topReactions } from "@/lib/reactions";
import { S } from "@/lib/strings";

describe("reactions", () => {
  it("knows the three kinds and nothing else", () => {
    expect(reactionOf("love")?.label).toBe(S.reactLove);
    expect(reactionOf("wow")).toBeUndefined();
    expect(reactionOf(null)).toBeUndefined();
  });

  it("lists the chosen reactions, most chosen first", () => {
    expect(topReactions({ like: 1, love: 5, pray: 0 }).map((r) => r.key)).toEqual(["love", "like"]);
    expect(topReactions({ pray: 2, like: 2, love: 9, wow: 20 } as Record<string, number>).map((r) => r.key)).toEqual([
      "love",
      "pray",
      "like",
    ]);
    expect(topReactions(undefined)).toEqual([]);
  });
});

describe("S.commentsCount", () => {
  it("follows the Android plurals", () => {
    expect(S.commentsCount(1)).toBe("تعليق واحد");
    expect(S.commentsCount(2)).toBe("تعليقين");
    expect(S.commentsCount(3)).toBe("٣ تعليقات");
    expect(S.commentsCount(10)).toBe("١٠ تعليقات");
    expect(S.commentsCount(11)).toBe("١١ تعليق");
    expect(S.commentsCount(100)).toBe("١٠٠ تعليق");
    expect(S.commentsCount(103)).toBe("١٠٣ تعليقات");
    expect(S.commentsCount(1234)).toBe("١٬٢٣٤ تعليق");
  });
});
