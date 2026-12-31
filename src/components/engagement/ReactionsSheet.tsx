import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Api } from "../../api/endpoints";
import type { PageMeta, PublicUser, ReactionKind } from "../../api/types";
import { arabicNumber } from "../../lib/format";
import { usePaged } from "../../lib/hooks";
import { REACTIONS, reactionOf, type ReactionInfo } from "../../lib/reactions";
import { S } from "../../lib/strings";
import { useBackToClose } from "../../lib/useBackToClose";
import { useWideScreen } from "../../lib/useWideScreen";
import Icon from "../Icon.jsx";
import PagedList from "../PagedList.jsx";
import UserAvatar from "../UserAvatar.jsx";
import { Modal, VerifiedBadge } from "../ui.jsx";

interface Tab {
  kind: ReactionKind | undefined;
  label: string;
  count: number;
}

/** «الكل» and then each kind somebody chose; none until the counts are in, or when there are none. */
function tabsFor(counts: PageMeta["counts"]): Tab[] {
  const kinds = REACTIONS.map((r) => ({ kind: r.key, label: r.label, count: counts?.[r.key] ?? 0 })).filter(
    (t) => t.count > 0,
  );
  if (kinds.length === 0) return [];
  return [{ kind: undefined, label: S.reactionsAll, count: kinds.reduce((n, t) => n + t.count, 0) }, ...kinds];
}

/** Placeholders the height of a person's row. */
function PeopleSkeleton({ count, className }: { count: number; className: string }) {
  return (
    <div className={`space-y-1 ${className}`} aria-label={S.loading}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-14 rounded-xl bg-surface2 animate-pulse" />
      ))}
    </div>
  );
}

/**
 * Who reacted to an article: a tab per reaction in use and the people, newest first. A bottom sheet on
 * a phone, a dialog on a wide screen; the phone's back button closes it. Picking a person closes it and
 * then calls `onOpenProfile`.
 */
export default function ReactionsSheet({
  articleId,
  onClose,
  onOpenProfile,
}: {
  articleId: number;
  onClose: () => void;
  onOpenProfile: (userId: number) => void;
}) {
  const wide = useWideScreen();
  const titleId = useId();
  const tabId = useId();
  const panelId = useId();
  const [kind, setKind] = useState<ReactionKind>();
  // Kept from the first answer, so the tabs stay while another kind loads.
  const [counts, setCounts] = useState<PageMeta["counts"]>();
  const list = usePaged(
    (page) =>
      Api.reactions(articleId, { kind, page }).then((res) => {
        setCounts((first) => first ?? res.meta?.counts);
        return res;
      }),
    [articleId, kind],
  );

  // The person waits here until our history entry is gone, so the host is free to navigate.
  const picked = useRef<number | null>(null);
  const close = useBackToClose("reactionsSheet", () => {
    onClose();
    if (picked.current !== null) onOpenProfile(picked.current);
  });
  const pick = (userId: number) => {
    picked.current = userId;
    close();
  };

  // The list can shift between pages while it is open: nobody appears twice.
  const seen = new Set<number>();
  const people: { user: PublicUser; reaction: ReactionInfo }[] = [];
  for (const { user, kind: chosen } of list.items) {
    const reaction = reactionOf(chosen);
    if (!reaction || seen.has(user.id)) continue;
    seen.add(user.id);
    people.push({ user, reaction });
  }

  const tabs = tabsFor(counts);
  const selected = tabs.findIndex((t) => t.kind === kind);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Right to left: the next tab is the one to the left.
    const step = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (selected + step + tabs.length) % tabs.length;
    setKind(tabs[next].kind);
    e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[next].focus();
  };

  const inset = wide ? "" : "px-5";
  return (
    // One height whatever the tab holds, so the tabs stay under the finger; the list scrolls inside.
    <Modal sheet={!wide} labelledBy={titleId} onClose={close} className={`h-[70vh] ${wide ? "flex flex-col" : ""}`}>
      <h3 id={titleId} className={`text-lg font-bold ${inset}`}>
        {S.reactionsTitle}
      </h3>
      {tabs.length > 0 && (
        <div role="tablist" onKeyDown={onKeyDown} className={`flex shrink-0 mt-2 border-b border-line ${inset}`}>
          {tabs.map((t, i) => (
            <button
              key={t.kind ?? "all"}
              id={`${tabId}-${t.kind ?? "all"}`}
              type="button"
              role="tab"
              aria-selected={i === selected}
              aria-controls={panelId}
              tabIndex={i === selected ? 0 : -1}
              onClick={() => setKind(t.kind)}
              className={`flex-1 min-h-11 border-b-2 text-sm font-bold ${
                i === selected ? "border-primary text-brand" : "border-transparent text-muted"
              }`}
            >
              {t.label} {arabicNumber(t.count)}
            </button>
          ))}
        </div>
      )}
      <div
        id={panelId}
        role={tabs.length > 0 ? "tabpanel" : undefined}
        aria-labelledby={tabs.length > 0 ? `${tabId}-${kind ?? "all"}` : undefined}
        className={`min-h-0 flex-1 overflow-y-auto pt-2 ${wide ? "" : "pb-3"}`}
      >
        <PagedList
          list={list}
          items={people}
          empty={S.reactionsEmpty}
          skeleton={(count) => <PeopleSkeleton count={count} className={wide ? "" : "px-3"} />}
          className={wide ? "" : "px-3"}
          renderItem={({ user, reaction }: (typeof people)[number]) => (
            <button
              key={user.id}
              type="button"
              onClick={() => pick(user.id)}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start active:bg-surface2"
            >
              <UserAvatar user={user} size={40} round />
              <span className="flex flex-1 min-w-0 items-center gap-1">
                <span dir="auto" className="truncate font-semibold">
                  {user.name}
                </span>
                <VerifiedBadge verified={user.verified} badge={user.badge} />
              </span>
              <span
                role="img"
                aria-label={reaction.label}
                className="grid size-6 shrink-0 place-items-center rounded-full text-white"
                style={{ backgroundColor: reaction.color }}
              >
                <Icon name={reaction.icon} size={14} />
              </span>
            </button>
          )}
        />
      </div>
    </Modal>
  );
}
