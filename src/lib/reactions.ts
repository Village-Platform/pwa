import type { ReactionKind } from "../api/types";
import { S } from "./strings";

/** The reactions, in picker order, with Android's icons and colours (ui/components/Social.kt `Reaction`). */
export const REACTIONS = [
  { key: "like", icon: "thumbUp", label: S.reactLike, color: "#0E6648" },
  { key: "love", icon: "favorite", label: S.reactLove, color: "#D84B5B" },
  { key: "pray", icon: "volunteerActivismFilled", label: S.reactPray, color: "#C48A34" },
] as const satisfies readonly { key: ReactionKind; icon: string; label: string; color: string }[];

export type ReactionInfo = (typeof REACTIONS)[number];

/** The look of a reaction key; undefined for a kind this app does not know (a newer server). */
export const reactionOf = (key: string | null | undefined): ReactionInfo | undefined =>
  REACTIONS.find((r) => r.key === key);

/** Up to 3 reactions that someone chose, the most chosen first (the counts row). */
export function topReactions(reactions: Partial<Record<string, number>> | null | undefined): ReactionInfo[] {
  return Object.entries(reactions ?? {})
    .filter(([, n]) => (n ?? 0) > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([key]) => reactionOf(key))
    .filter((r): r is ReactionInfo => !!r)
    .slice(0, 3);
}
