import { useMemo } from "react";
import { isPublished } from "../api/catalog";
import type { Article, ReactionKind } from "../api/types";
import { toast } from "../components/Toast.jsx";
import { engagement } from "./engagement";
import { useRequireUser } from "./requireUser";
import { useSession } from "./session";
import { S } from "./strings";

type EngageableArticle = Pick<Article, "id" | "review_status" | "published_at" | "can">;

/**
 * The react and comment callbacks for an article's action bar (Android `EngagementActions`), or
 * undefined for a cell that must not show. Guests see both cells and are asked to sign in on a tap;
 * a user sees each only when the server's `can.react` / `can.comment` allows it. Nothing at all on an
 * article that is not public (pending, rejected, scheduled).
 */
export function useEngagementActions(
  article: EngageableArticle | null | undefined,
  { onComment }: { onComment: () => void },
) {
  const { user } = useSession();
  const requireUser = useRequireUser();
  return useMemo(() => {
    if (!article || !isPublished(article)) return { onReact: undefined, onComment: undefined };
    const guest = !user;
    const onReact =
      guest || article.can?.react
        ? (kind: ReactionKind | null) =>
            requireUser(S.loginToReact, () => {
              engagement.react(article.id, kind).catch((e: Error) => toast(e.message || S.genericError));
            })
        : undefined;
    const comment = guest || article.can?.comment ? () => requireUser(S.loginToComment, onComment) : undefined;
    return { onReact, onComment: comment };
  }, [article, user, requireUser, onComment]);
}
