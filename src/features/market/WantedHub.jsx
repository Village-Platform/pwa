import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { useLoad, usePaged } from "../../lib/hooks";
import { relativeTime } from "../../lib/format";
import { NEW_WANTED_PATH, REAL_ESTATE_KEY, savedSearchPath } from "../../lib/market";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { toast } from "../../components/Toast.jsx";
import {
  Dialog,
  GhostButton,
  MessageBox,
  Modal,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
} from "../../components/ui.jsx";
import { newMatchesText, WANTED_STATUS_CLASSES } from "./wanted";

/**
 * «طلبات الشراء والإيجار» (Android WantedHubScreen): what residents are looking for, with «عندي اللي بيدوّر
 * عليه» and «اكتب طلبك»; «طلباتي» in the header shows the user's own requests to close them. The second
 * tab holds the user's alerts (نبهني), each with a switch. The tab and the scope live in the URL
 * (?tab=alerts, ?mine=1), so notifications can open either and Back returns to the same place.
 */
export default function WantedHub() {
  const nav = useNavigate();
  const location = useLocation();
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "alerts" ? "alerts" : "wanted";
  const mine = tab === "wanted" && params.get("mine") === "1" && !!user;
  const setParam = (key, value) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const login = () => nav("/login", { state: { from: location.pathname + location.search } });
  const askLogin = () => {
    toast(S.wanted.login);
    login();
  };
  const requireLogin = (action) => (user ? action() : askLogin());
  const fromSearch = async () => {
    let section = null;
    try {
      section = (await Api.listingCategories()).find((c) => c.key === REAL_ESTATE_KEY);
    } catch {
      // The market loads the categories again.
    }
    nav(section ? `/market?category=${section.id}` : "/market");
  };

  return (
    <div className="min-h-dvh pb-28">
      <ScreenTitle
        title={S.wanted.hubTitle}
        action={
          tab === "wanted" && (
            <button
              type="button"
              onClick={() => (mine ? setParam("mine", null) : requireLogin(() => setParam("mine", "1")))}
              className="px-3 h-11 rounded-full text-brand font-bold active:bg-surface2"
            >
              {mine ? S.wanted.everyone : S.wanted.mine}
            </button>
          )
        }
      />
      <Tabs selected={tab} onSelect={(t) => setParams(t === "alerts" ? { tab: "alerts" } : {}, { replace: true })} />
      {tab === "wanted" ? (
        <WantedTab key={mine ? "mine" : "all"} mine={mine} onGuest={askLogin} />
      ) : user ? (
        <AlertsTab />
      ) : (
        <div className="flex flex-col items-center">
          <MessageBox text={S.alerts.login} />
          <GhostButton type="button" className="w-[180px] -mt-4" onClick={login}>
            {S.login}
          </GhostButton>
        </div>
      )}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-linear-to-b from-page/0 to-page to-45% px-4 pt-10 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => (tab === "wanted" ? requireLogin(() => nav(NEW_WANTED_PATH)) : requireLogin(fromSearch))}
          className="mx-auto max-w-xl w-full h-14 rounded-2xl bg-primary text-onPrimary text-[17px] font-extrabold shadow-lg flex items-center justify-center gap-2"
        >
          {tab === "wanted" && <Icon name="plus" size={20} />}
          {tab === "wanted" ? S.wanted.write : S.alerts.fromSearch}
        </button>
      </div>
    </div>
  );
}

/** The two-way switch under the title: the picked side filled green. */
function Tabs({ selected, onSelect }) {
  const tabs = [
    { value: "wanted", label: S.wanted.tab },
    { value: "alerts", label: S.alerts.tab },
  ];
  return (
    <div role="tablist" className="mx-4 mt-1 mb-2.5 flex gap-1 rounded-2xl border border-line bg-surface p-1">
      {tabs.map((t) => {
        const on = t.value === selected;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(t.value)}
            className={`flex-1 h-[42px] rounded-[10px] text-[15px] ${on ? "bg-primary text-onPrimary font-extrabold" : "text-ink font-medium"}`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

function Intro({ text }) {
  return <p className="px-4 pb-3 text-sm leading-[22px] text-muted">{text}</p>;
}

/** Everyone's open requests, or (`mine`) the user's own in every status. */
function WantedTab({ mine, onGuest }) {
  const { user } = useSession();
  const list = usePaged((page) => (mine ? Api.myWanted({ page }) : Api.wantedRequests({ page })), [mine]);
  // Requests the server answered with since the last load (closed ones).
  const [changed, setChanged] = useState(() => new Map());
  const [busyId, setBusyId] = useState(null);
  const [closing, setClosing] = useState(null);
  const [contact, setContact] = useState(null);
  const items = list.items.map((r) => changed.get(r.id) ?? r);

  const run = async (id, call) => {
    if (busyId != null) return;
    setBusyId(id);
    try {
      await call();
    } catch (e) {
      toast(e.message);
    } finally {
      setBusyId(null);
    }
  };
  const openContact = (id) => {
    if (!user) return onGuest();
    run(id, async () => setContact((await Api.wantedContact(id)).data));
  };
  const close = (id) =>
    run(id, async () => {
      const { data } = await Api.closeWanted(id);
      setChanged((m) => new Map(m).set(id, data));
      toast(S.wanted.closed);
    });

  return (
    <PullToRefresh
      onRefresh={() => {
        setChanged(new Map());
        return list.refresh();
      }}
    >
      <Intro text={mine ? S.wanted.mineIntro : S.wanted.intro} />
      <PagedList
        list={list}
        items={items}
        className="px-4 space-y-3"
        skeletons={[3, 1]}
        empty={mine ? S.wanted.mineEmpty : S.wanted.empty}
        renderItem={(r) => (
          <WantedCard
            key={r.id}
            request={r}
            busy={busyId === r.id}
            onContact={() => openContact(r.id)}
            onClose={() => setClosing(r.id)}
          />
        )}
      />
      {closing != null && (
        <Dialog
          title={S.wanted.closeTitle}
          body={S.wanted.closeBody}
          confirm={S.wanted.close}
          danger
          onCancel={() => setClosing(null)}
          onConfirm={() => {
            const id = closing;
            setClosing(null);
            close(id);
          }}
        />
      )}
      {contact && <ContactSheet contact={contact} onClose={() => setContact(null)} />}
    </PullToRefresh>
  );
}

/**
 * The requester's contact. Android opens WhatsApp at once; a browser may block a window opened after
 * a network call, so the user taps the link here (the message is already in it).
 */
function ContactSheet({ contact, onClose }) {
  const button = "flex-1 min-h-12 rounded-xl font-extrabold text-[15px] flex items-center justify-center gap-2";
  return (
    <Modal title={S.wanted.contactTitle(contact.first_name)} onClose={onClose} sheet>
      <p className="text-muted mt-2 leading-relaxed">{S.wanted.contactBody}</p>
      <div className="flex gap-2 mt-5">
        <a
          href={contact.whatsapp_link}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className={`${button} bg-primary text-onPrimary`}
        >
          <Icon name="whatsapp" size={20} />
          {S.whatsapp}
        </a>
        <a href={`tel:${contact.phone}`} className={`${button} border-2 border-primary text-brand`}>
          <Icon name="phone" size={20} />
          {S.wanted.call}
        </a>
      </div>
    </Modal>
  );
}

/** One request: the «طلب» tag, buy / rent, when, title and facts; then «عندي…», or (mine) its status. */
function WantedCard({ request, busy, onContact, onClose }) {
  const status = request.status;
  return (
    <SurfaceCard className="p-3.5 rounded-[18px] space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="rounded-full border px-2.5 py-1 text-xs font-extrabold text-[#1A56C4] bg-[#E8F0FE] border-[#BFD3F7] dark:text-[#8AB4FF] dark:bg-[#162436] dark:border-[#27405F]">
          {S.wanted.badge}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${
            request.deal_type === "buy" ? "bg-primary text-onPrimary" : "bg-gold text-onGold"
          }`}
        >
          {request.deal_type === "buy" ? S.wanted.buy : S.wanted.rent}
        </span>
        <span className="flex-1" />
        <span className="text-xs text-muted">{relativeTime(request.approved_at ?? request.created_at)}</span>
      </div>
      <h2 className="text-[17px] leading-[25px] font-extrabold">{request.title}</h2>
      {request.details && <p className="text-sm text-muted leading-[22px] whitespace-pre-line">{request.details}</p>}
      {request.facts?.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {request.facts.map((f) => (
            <li key={f} className="rounded-lg bg-surface2 px-2.5 py-1 text-xs">
              {f}
            </li>
          ))}
        </ul>
      )}
      {request.mine ? (
        <>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-px text-xs font-bold ${WANTED_STATUS_CLASSES[status] ?? ""}`}
            >
              {S.wanted.status[status] ?? status}
            </span>
            <span className="flex-1" />
            {request.can?.close && (
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-3 min-h-11 rounded-full text-bad font-bold active:bg-surface2 disabled:opacity-50"
              >
                {S.wanted.close}
              </button>
            )}
          </div>
          {status === "rejected" && request.rejection_reason && (
            <p className="text-[13px] text-bad">{request.rejection_reason}</p>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={onContact}
          disabled={busy}
          aria-busy={busy || undefined}
          className="w-full h-[46px] rounded-xl bg-primary/12 border border-primary/40 text-brand text-[15px] font-extrabold grid place-items-center disabled:opacity-70"
        >
          {busy ? (
            <span
              role="status"
              aria-label={S.loading}
              className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin"
            />
          ) : (
            S.wanted.haveIt
          )}
        </button>
      )}
    </SurfaceCard>
  );
}

/** The user's alerts: tap one for its results, the switch turns it off or on, the bin deletes it. */
function AlertsTab() {
  const nav = useNavigate();
  const alerts = useLoad(() => Api.savedSearches(), []);
  // Local changes over the last load: an alert's new state, or "removed".
  const [changed, setChanged] = useState(() => new Map());
  const [deleting, setDeleting] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const items = (alerts.data?.data ?? []).map((a) => changed.get(a.id) ?? a).filter((a) => a !== "removed");

  const put = (id, value) => setChanged((m) => new Map(m).set(id, value));
  // Flip it at once; put it back if the server says no (Android setEnabled).
  const toggle = async (search) => {
    const enabled = !search.is_enabled;
    put(search.id, { ...search, is_enabled: enabled });
    try {
      await Api.setSavedSearchEnabled(search.id, enabled);
    } catch (e) {
      put(search.id, search);
      toast(e.message);
    }
  };
  const remove = async (id) => {
    if (busyId != null) return;
    setBusyId(id);
    try {
      await Api.deleteSavedSearch(id);
      put(id, "removed");
      toast(S.alerts.deleted);
    } catch (e) {
      toast(e.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PullToRefresh
      onRefresh={() => {
        setChanged(new Map());
        return alerts.reload();
      }}
    >
      <Intro text={S.alerts.intro} />
      {alerts.loading && !alerts.data ? (
        <SkeletonRows count={3} />
      ) : alerts.error && !alerts.data ? (
        <MessageBox text={alerts.error.message} onRetry={alerts.reload} />
      ) : items.length === 0 ? (
        <MessageBox text={S.alerts.empty} />
      ) : (
        <ul className="px-4 space-y-3">
          {items.map((a) => (
            <li key={a.id}>
              <AlertCard
                search={a}
                busy={busyId === a.id}
                onOpen={() => nav(savedSearchPath(a.id))}
                onToggle={() => toggle(a)}
                onDelete={() => setDeleting(a.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {deleting != null && (
        <Dialog
          title={S.alerts.deleteTitle}
          confirm={S.alerts.delete}
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const id = deleting;
            setDeleting(null);
            remove(id);
          }}
        />
      )}
    </PullToRefresh>
  );
}

function AlertCard({ search, busy, onOpen, onToggle, onDelete }) {
  const on = search.is_enabled;
  const fresh = on ? newMatchesText(search.new_matches_count) : "";
  return (
    <SurfaceCard className="p-3.5 rounded-[18px] flex items-center gap-3">
      <button type="button" onClick={onOpen} className="flex-1 min-w-0 flex items-center gap-3 text-start">
        <span
          className={`w-[46px] h-[46px] shrink-0 rounded-[14px] grid place-items-center ${on ? "bg-primary/14 text-brand" : "bg-surface2 text-muted"}`}
        >
          <Icon name="bell" />
        </span>
        <span className="flex-1 min-w-0 space-y-1">
          <span className="block font-bold">{search.label}</span>
          {search.summary && <span className="block text-[13px] text-muted">{search.summary}</span>}
          {fresh && <span className="block text-[13px] font-extrabold text-brand">{fresh}</span>}
        </span>
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={busy}
        aria-label={S.alerts.delete}
        className="w-11 h-11 shrink-0 rounded-full grid place-items-center text-muted active:bg-surface2 disabled:opacity-50"
      >
        <Icon name="trash" size={20} />
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={on ? S.alerts.turnOff(search.label) : S.alerts.turnOn(search.label)}
        onClick={onToggle}
        className={`relative w-[52px] h-[30px] shrink-0 rounded-full transition-colors ${on ? "bg-primary" : "bg-line"}`}
      >
        <span
          className={`absolute top-[3px] w-6 h-6 rounded-full transition-all ${on ? "inset-s-[3px] bg-onPrimary" : "inset-s-[25px] bg-muted"}`}
        />
      </button>
    </SurfaceCard>
  );
}
