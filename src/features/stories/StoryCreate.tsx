import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Api } from "../../api/endpoints";
import Icon from "../../components/Icon.jsx";
import { ImageEditorDialog } from "../../components/ImageEditorDialog";
import { StoryFrame } from "../../components/stories/StoryFrame";
import { toast } from "../../components/Toast.jsx";
import { Dialog, GoldButton } from "../../components/ui.jsx";
import { track } from "../../lib/analytics";
import { arabicNumber, clockTime } from "../../lib/format";
import { useSession } from "../../lib/session";
import { STORY_BACKGROUNDS, storyGradient } from "../../lib/stories/backgrounds";
import { clampStoryText, counterText, nextPostAtOf, storyLength, storyTextFraction } from "../../lib/stories/logic";
import { reloadFresh, useStories } from "../../lib/stories/store";
import { S } from "../../lib/strings";
import { useBackToClose } from "../../lib/useBackToClose";
import { useVisualViewportHeight } from "../../lib/useVisualViewportHeight";

const PHOTO_PX = 1920;
/** The server refuses a bigger story picture. */
const PHOTO_MAX_BYTES = 2_000_000;

/** Today's story: text typed straight onto its 9:16 frame, over a colour or a photo. */
export default function StoryCreate() {
  const nav = useNavigate();
  const { user } = useSession();
  const { feed, reload } = useStories();
  const height = useVisualViewportHeight();
  const [text, setText] = useState("");
  const [background, setBackground] = useState(STORY_BACKGROUNDS[0]);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [limitAt, setLimitAt] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  /** The page has had a draft: from then on it holds a history entry until it is left. */
  const [held, setHeld] = useState(false);
  /** Bumped when Back takes that entry and the page stays, to add it again. */
  const [arming, setArming] = useState(0);
  /** False while stepping off an entry that outlived a reload (history.state does, the draft does not). */
  const [ready, setReady] = useState(() => !window.history.state?.storyDraft);
  const steppedOff = useRef(false);
  const left = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const mounted = useRef(true);
  const dropEntry = useRef<(() => void) | null>(null);
  const afterDrop = useRef<(() => void) | null>(null);

  // The store does not load by itself. Until it answers, the form shows: the server refuses anyway.
  useEffect(() => {
    void reload();
  }, [user?.id, reload]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const usedUntil = limitAt ?? (feed && !feed.meta.can_post ? feed.meta.next_post_at : null);
  const dirty = !usedUntil && (!!text.trim() || !!photo);
  if (dirty && !held) setHeld(true);

  useEffect(() => {
    if (ready) return;
    const landed = () => setReady(true);
    window.addEventListener("popstate", landed);
    // Once: StrictMode runs this twice, and a second step would leave the page.
    if (!steppedOff.current) {
      steppedOff.current = true;
      window.history.back();
    }
    return () => window.removeEventListener("popstate", landed);
  }, [ready]);

  // Closing the tab or reloading with a draft: the browser asks.
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  /** Runs `action` once the draft's history entry is gone, so it acts on the page's own entry. */
  const withoutEntry = (action: () => void) => {
    if (!dropEntry.current) return action();
    afterDrop.current = action;
    dropEntry.current();
  };
  // Opened directly, there is no page of ours to go back to.
  const goBack = () => {
    left.current = true;
    if (window.history.state?.idx > 0) nav(-1);
    else nav("/", { replace: true });
  };
  const leave = () => withoutEntry(goBack);
  const close = () => (dirty ? setAsking(true) : leave());
  const stay = () => setAsking(false);
  const discard = () => {
    setAsking(false);
    leave();
  };
  // The entry went: either we dropped it, or Back was pressed.
  const onEntryGone = () => {
    const action = afterDrop.current;
    afterDrop.current = null;
    if (action) return action();
    if (left.current) return;
    if (!asking && !dirty) return goBack();
    // Back asks about the draft; with the question already up, it means staying.
    setAsking(!asking);
    setArming((n) => n + 1);
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    // The editor adds a history entry of its own: ours has to be gone first.
    if (file) withoutEntry(() => setPicked(file));
  };

  const post = async () => {
    if (sending.current || !text.trim()) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await Api.createStory({ text, background, image: photo ?? undefined });
      track("story_posted", { has_image: !!photo });
      toast(S.storyPosted);
      // Reload after leaving: the new feed says today's story is used, which this page would show.
      if (mounted.current) {
        withoutEntry(() => {
          left.current = true;
          nav("/", { replace: true });
          void reloadFresh();
        });
      } else void reloadFresh();
    } catch (e) {
      const at = nextPostAtOf(e);
      if (at) {
        setLimitAt(at);
        setAsking(false);
        void reloadFresh();
      } else setError(e);
      sending.current = false;
      setBusy(false);
    }
  };

  // A refusal carries the server's own words and sending again would not help.
  const refused = error instanceof ApiError && (error.status === 403 || error.status === 422);
  const counter = counterText(storyLength(text));

  return (
    <div className="fixed inset-x-0 top-0 z-30 mx-auto flex max-w-xl flex-col bg-page pt-safe" style={{ height }}>
      {held && ready && !picked && <DraftEntry key={arming} drop={dropEntry} onGone={onEntryGone} />}
      <header className="flex h-[60px] shrink-0 items-center gap-2 px-2">
        <button type="button" onClick={close} aria-label={S.storyClose} className="rounded-full p-2 active:bg-surface2">
          <Icon name="close" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-black">{S.storyCreateTitle}</h1>
        {!usedUntil && (
          <GoldButton type="button" className="h-10 text-sm" disabled={!text.trim() || busy} onClick={post}>
            {S.storyPost}
          </GoldButton>
        )}
      </header>

      {usedUntil ? (
        <p className="grid flex-1 place-items-center px-8 text-center text-muted">
          {S.storyUsedToday(clockTime(usedUntil))}
        </p>
      ) : (
        <>
          <Preview
            text={text}
            background={background}
            photo={photo}
            readOnly={busy}
            onChange={(value) => {
              setText(clampStoryText(value));
              setError(null);
            }}
          />
          <div className="shrink-0 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {!!error && (
              <div className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm" role="alert">
                <p className="text-bad">{refused ? error.message || S.genericError : S.storyPostFailed}</p>
                {!refused && (
                  <button type="button" onClick={post} className="mt-2 font-bold underline">
                    {S.retry}
                  </button>
                )}
              </div>
            )}
            <div className="flex min-h-9 items-center gap-2">
              {!photo && (
                <div
                  role="radiogroup"
                  aria-label={S.storyBackgroundLabel}
                  className="no-scrollbar flex flex-1 gap-2 overflow-x-auto p-1"
                >
                  {STORY_BACKGROUNDS.map((name, i) => (
                    <button
                      key={name}
                      type="button"
                      role="radio"
                      aria-checked={name === background}
                      aria-label={S.storyColor(arabicNumber(i + 1))}
                      disabled={busy}
                      onClick={() => setBackground(name)}
                      className={`size-7 shrink-0 rounded-full ${name === background ? "ring-2 ring-ink ring-offset-2 ring-offset-page" : ""}`}
                      style={{ background: `linear-gradient(${storyGradient(name).join(", ")})` }}
                    />
                  ))}
                </div>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => input.current?.click()}
                className="flex shrink-0 items-center gap-1.5 rounded-[10px] bg-surface2 px-3 py-2 text-sm font-bold"
              >
                <Icon name="addPhoto" size={18} />
                {photo ? S.changePhoto : S.listingFormAddPhoto}
              </button>
              {photo && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPhoto(null)}
                  className="px-3 py-2 text-sm font-bold text-bad"
                >
                  {S.removePhoto}
                </button>
              )}
              <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                data-testid="story-photo-input"
                onChange={onFile}
              />
            </div>
            <div className="flex items-start gap-2 text-xs text-muted">
              <p className="flex-1">{S.storyNotice}</p>
              {counter && <span data-testid="story-counter">{counter}</span>}
            </div>
          </div>
        </>
      )}

      {picked && (
        <ImageEditorDialog
          file={picked}
          shapes={["story"]}
          maxPx={PHOTO_PX}
          maxBytes={PHOTO_MAX_BYTES}
          onCancel={() => setPicked(null)}
          onConfirm={(blob) => {
            setPicked(null);
            setPhoto(blob);
            setError(null);
          }}
        />
      )}
      {asking && (
        <Dialog
          title={S.storyLeaveTitle}
          body={S.storyLeaveBody}
          confirm={S.storyLeaveDiscard}
          cancelLabel={S.storyLeaveKeep}
          danger
          onConfirm={discard}
          onCancel={stay}
        />
      )}
    </div>
  );
}

/** The extra history entry held for a draft, so the phone's Back asks before leaving. */
function DraftEntry({ drop, onGone }: { drop: RefObject<(() => void) | null>; onGone: () => void }) {
  const close = useBackToClose("storyDraft", onGone);
  useEffect(() => {
    drop.current = close;
    return () => {
      drop.current = null;
    };
  }, [close, drop]);
  return null;
}

interface PreviewProps {
  text: string;
  background: string;
  photo: Blob | null;
  readOnly: boolean;
  onChange: (value: string) => void;
}

/**
 * The story as it will look, with an unseen textarea laid over the drawn text so the user types in
 * place: only its caret and placeholder show. It takes the frame's font size, so the caret lines up.
 */
function Preview({ text, background, photo, readOnly, onChange }: PreviewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Runs after the frame has fitted its text (a child's effects run first).
  useLayoutEffect(() => {
    const el = field.current;
    if (!el || !width) return;
    const drawn = ref.current?.querySelector("p")?.style.fontSize;
    el.style.fontSize = drawn || `${storyTextFraction(0, !!photo) * width}px`;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  });

  return (
    <div className="grid min-h-0 flex-1 place-items-center bg-black [container-type:size]">
      <div ref={ref} className="relative w-[min(100cqw,calc(100cqh*9/16))]" data-testid="story-preview">
        <StoryFrame text={text} background={background} image={photo} className="w-full" />
        {/* The frame's padding: 0.08 of its width around, 0.12 under text on a photo. */}
        <label
          className={`absolute inset-0 flex cursor-text flex-col overflow-hidden px-[8%] ${photo ? "justify-end pb-[12%]" : "justify-center py-[8%]"}`}
        >
          <textarea
            ref={field}
            rows={1}
            dir="auto"
            value={text}
            readOnly={readOnly}
            onChange={(e) => onChange(e.target.value)}
            aria-label={S.storyPlaceholder}
            placeholder={S.storyPlaceholder}
            className="block max-h-full w-full resize-none overflow-hidden bg-transparent text-center font-bold leading-[1.5] text-transparent caret-white outline-hidden wrap-anywhere placeholder:text-white/70"
          />
        </label>
      </div>
    </div>
  );
}
