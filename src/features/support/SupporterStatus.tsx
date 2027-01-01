import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import type { SupporterRequest, User } from "../../api/types";
import { arabicNumber, longDate } from "../../lib/format";
import { useLoad, usePaged } from "../../lib/hooks";
import { session, useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { daysLeft, daysText, isSupporter, openRequest, refreshMe } from "../../lib/supporter";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { toast } from "../../components/Toast.jsx";
import UserName from "../../components/UserName";
import { Badge, GhostButton, GoldButton, ScreenTitle, SurfaceCard, SwitchRow } from "../../components/ui.jsx";

const TONES = { pending: "gold", approved: "green", rejected: "red" };

/** «الدعم»: until when, renewing, hiding the look, and the payment requests so far. */
export default function SupporterStatus() {
  const nav = useNavigate();
  const { user } = useSession();
  const me = useLoad(refreshMe);
  const requests = usePaged((page) => Api.supporterRequests(page));
  const open = openRequest(requests.items);
  const active = isSupporter(user);
  const supporter = active ? user?.supporter : null;
  // "No plan" is only said once both answers are in.
  const known = !me.loading && !me.error && !requests.loading && !requests.error;
  const toPlans = () => nav("/support/plans");

  return (
    <div className="pb-8">
      <ScreenTitle title={S.supporter.statusTitle} />
      <PullToRefresh onRefresh={() => Promise.all([me.reload(), requests.refresh()])}>
        <div className="space-y-3.5 px-4 pt-1">
          {open && (
            <SurfaceCard className="p-[18px]">
              <h2 className="font-bold text-goldInk">{S.supporter.waitingTitle}</h2>
              <p className="mt-1 text-sm text-muted">{S.supporter.waitingBody}</p>
            </SurfaceCard>
          )}
          {supporter && user ? (
            <>
              <SurfaceCard className="p-[18px]">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-bold">{S.supporter.active}</h2>
                  <Badge>{S.supporter.activeBadge}</Badge>
                </div>
                <p className="mt-1.5 text-sm text-muted">
                  {S.supporter.activeUntil(longDate(supporter.until), daysText(daysLeft(supporter.until)))}
                </p>
                {!open && (
                  <GhostButton className="mt-3.5 w-full" onClick={toPlans}>
                    {S.supporter.renew}
                  </GhostButton>
                )}
              </SurfaceCard>
              <LookCard user={user} hidden={supporter.hidden} />
            </>
          ) : (
            known &&
            !open && (
              <SurfaceCard className="p-[18px]">
                <p className="text-sm">{S.supporter.inactive}</p>
                <GoldButton className="mt-3.5 w-full" onClick={toPlans}>
                  {S.supporter.start}
                </GoldButton>
              </SurfaceCard>
            )
          )}
          <h2 className="pt-1 font-bold">{S.supporter.requests}</h2>
        </div>
        <PagedList
          list={requests}
          className="mt-2.5 space-y-2 px-4"
          skeletons={[2, 1]}
          empty={<p className="px-4 text-sm text-muted">{S.supporter.noRequests}</p>}
          renderItem={(r: SupporterRequest) => <RequestRow key={r.id} request={r} />}
        />
      </PullToRefresh>
    </div>
  );
}

function RequestRow({ request: r }: { request: SupporterRequest }) {
  return (
    <SurfaceCard className="flex items-start justify-between gap-3 p-3.5">
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm font-semibold">
          {r.plan.name} · {S.supporter.pounds(arabicNumber(r.plan.price))}
        </p>
        <p className="text-xs text-muted">{longDate(r.created_at)}</p>
        {r.status === "rejected" && r.rejection_reason && <p className="text-xs text-bad">{r.rejection_reason}</p>}
        {r.ended_at && (
          <p className="text-xs text-bad">{S.supporter.ended(longDate(r.ended_at), r.end_reason ?? "")}</p>
        )}
      </div>
      <Badge tone={TONES[r.status]}>{S.supporter.requestStatus[r.status]}</Badge>
    </SurfaceCard>
  );
}

/** «أظهر إني داعم», and the name as others see it. */
function LookCard({ user, hidden }: { user: User; hidden: boolean }) {
  const [busy, setBusy] = useState(false);
  const show = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await Api.updateMe({ supporter_hidden: !on });
      if (session.get().user?.id === data.id) session.setUser(data);
    } catch (e) {
      toast(e instanceof Error ? e.message : S.genericError);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SurfaceCard className="p-4">
      <SwitchRow label={S.supporter.show} checked={!hidden} onChange={show} />
      <p className="text-xs text-muted">{S.supporter.showHint}</p>
      <div className="mt-3.5 border-t border-line pt-3">
        <p className="mb-1.5 text-xs text-muted">{S.supporter.preview}</p>
        <UserName user={user} size={18} className="font-bold" />
      </div>
    </SurfaceCard>
  );
}
