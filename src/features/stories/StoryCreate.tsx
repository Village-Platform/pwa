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
import { backOr } from "../../lib/backOr";
import { arabicNumber, clockTime } from "../../lib/format";
import { WORKING_PX, encodeImage, loadImage, type CropShape } from "../../lib/images";
import { useSession } from "../../lib/session";
import { STORY_BACKGROUNDS, storyGradient } from "../../lib/stories/backgrounds";
import { clampStoryText, counterText, nextPostAtOf, storyLength, storyTextFraction } from "../../lib/stories/logic";
import { reloadFresh, useStories } from "../../lib/stories/store";
import { S } from "../../lib/strings";
import { useBackToClose } from "../../lib/useBackToClose";
import { useKeyboardOpen, useVisualViewportHeight } from "../../lib/useVisualViewportHeight";

const PHOTO_PX = 1920;
/** The narrowest the frame gets above the keyboard, so the text stays readable. */
const MIN_TYPING_WIDTH = 200;
/** The server refuses a bigger story picture. */
const PHOTO_MAX_BYTES = 2_000_000;
/** Opens on the whole photo; "story" fills the frame. */
const PHOTO_SHAPES: CropShape[] = ["original", "story", "free", "square", "wide"];

/** The whole picked picture, ready to upload; null when the browser can't read or encode it. */
async function wholePhoto(file: File): Promise<Blob | null> {
  const bitmap = await loadImage(file, WORKING_PX);
  if (!bitmap) return null;
  try {
    return await encodeImage(bitmap, { maxPx: PHOTO_PX, maxBytes: PHOTO_MAX_BYTES });
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}

/** A new story, one every 24 hours: text typed straight onto its 9:16 frame, over a colour or a photo. */
export default function StoryCreate() {
  const nav = useNavigate();
  const { user } = useSession();
  const { feed, reload } = useStories();
  const height = useVisualViewportHeight();
  const typing = useKeyboardOpen();
  const [text, setText] = useState("");
  const [background, setBackground] = useState(STORY_BACKGROUNDS[0]);
  /** What is shown and sent. */
  const [photo, setPhoto] = useState<Blob | null>(null);
  /** The picked file `photo` was made from: every edit starts from it, so none loses quality to the last. */
  const [original, setOriginal] = useState<File | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 0..1 of the upload. */
  const [progress, setProgress] = useState(0);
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
  const goBack = () => {
    left.current = true;
    backOr(nav);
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
    // A story on its way cannot be discarded: stay, without asking.
    if (!sending.current) {
      if (!asking && !dirty) return goBack();
      // Back asks about the draft; with the question already up, it means staying.
      setAsking(!asking);
    }
    setArming((n) => n + 1);
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (file) void addPhoto(file);
  };
  /** The new photo takes the place of the last one; an unreadable one does not. */
  const addPhoto = async (file: File) => {
    setPreparing(true);
    setUnreadable(false);
    setError(null);
    const whole = await wholePhoto(file);
    if (!mounted.current) return;
    setPreparing(false);
    if (!whole) return setUnreadable(true);
    setOriginal(file);
    setPhoto(whole);
  };
  // The editor adds a history entry of its own: ours has to be gone first.
  const editPhoto = () => withoutEntry(() => setEditing(true));
  const removePhoto = () => {
    setPhoto(null);
    setOriginal(null);
  };

  // A story is text, a photo, or both.
  const empty = !text.trim() && !photo;
  const post = async () => {
    if (sending.current || preparing || empty) return;
    sending.current = true;
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      await Api.createStory({ text, background, image: photo ?? undefined }, setProgress);
      track("story_posted", { has_image: !!photo });
      toast(S.storyPosted);
      // Reload after leaving: the new feed says the next story has to wait, which this page would show.
      if (mounted.current) {
        withoutEntry(() => {
          goBack();
          void reloadFresh();
        });
      } else void reloadFresh();
    } catch (e) {
      const at = nextPostAtOf(e);
      if (at) {
        setLimitAt(at);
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
      {held && ready && !editing && <DraftEntry key={arming} drop={dropEntry} onGone={onEntryGone} />}
      <header className="flex h-[60px] shrink-0 items-center gap-2 px-2">
        <button
          type="button"
          onClick={close}
          disabled={busy}
          aria-label={S.storyClose}
          className="rounded-full p-2 active:bg-surface2 disabled:opacity-50"
        >
          <Icon name="close" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-black">{S.storyCreateTitle}</h1>
        {!usedUntil && (
          <GoldButton type="button" className="h-10 text-sm" disabled={empty || busy || preparing} onClick={post}>
            {S.storyPost}
          </GoldButton>
        )}
      </header>
      {busy && (
        <div
          role="progressbar"
          aria-label={S.storyUploading}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="h-1 shrink-0 bg-surface2"
        >
          <div className="h-full bg-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
        </div>
      )}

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
            typing={typing}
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
            {unreadable && (
              <p className="rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad" role="alert">
                {S.errorImageUnreadable}
              </p>
            )}
            {!typing && (
              <div className="flex min-h-9 items-center gap-2">
                {photo && (
                  <button
                    type="button"
                    disabled={busy || preparing}
                    onClick={editPhoto}
                    className="flex shrink-0 items-center gap-1.5 rounded-[10px] bg-surface2 px-3 py-2 text-sm font-bold disabled:opacity-50"
                  >
                    <Icon name="edit" size={18} />
                    {S.editPhoto}
                  </button>
                )}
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
                  disabled={busy || preparing}
                  onClick={() => input.current?.click()}
                  className="flex shrink-0 items-center gap-1.5 rounded-[10px] bg-surface2 px-3 py-2 text-sm font-bold disabled:opacity-50"
                >
                  <Icon name="addPhoto" size={18} />
                  {preparing ? S.loading : photo ? S.changePhoto : S.listingFormAddPhoto}
                </button>
                {photo && (
                  <button
                    type="button"
                    disabled={busy || preparing}
                    onClick={removePhoto}
                    aria-label={S.removePhoto}
                    className="ms-auto grid size-10 shrink-0 place-items-center text-bad disabled:opacity-50"
                  >
                    <Icon name="trash" size={20} />
                  </button>
                )}
              </div>
            )}
            <input ref={input} type="file" accept="image/*" hidden data-testid="story-photo-input" onChange={onFile} />
            <div className="flex items-start gap-2 text-xs text-muted">
              <p className="flex-1">{!typing && S.storyNotice}</p>
              {counter && <span data-testid="story-counter">{counter}</span>}
            </div>
          </div>
        </>
      )}

      {editing && original && (
        <ImageEditorDialog
          file={original}
          shapes={PHOTO_SHAPES}
          maxPx={PHOTO_PX}
          maxBytes={PHOTO_MAX_BYTES}
          onCancel={() => setEditing(false)}
          onConfirm={(blob) => {
            setEditing(false);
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

/** Scrolls the preview so the line being typed shows: a copy of the text up to the caret finds it. */
function keepCaretInView(scroller: HTMLElement, field: HTMLTextAreaElement) {
  const copy = document.createElement("div");
  copy.className = field.className;
  copy.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;width:${field.clientWidth}px;font-size:${field.style.fontSize}`;
  copy.dir = field.dir;
  // The zero-width space gives an empty last line its height.
  copy.textContent = `${field.value.slice(0, field.selectionEnd)}\u200b`;
  field.parentElement!.append(copy);
  const bottom =
    field.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop + copy.offsetHeight;
  copy.remove();
  const line = parseFloat(field.style.fontSize) * 1.5 || 0;
  if (bottom > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = bottom - scroller.clientHeight;
  else if (bottom - line < scroller.scrollTop) scroller.scrollTop = bottom - line;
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
  /** The keyboard is open: the frame stays readable and the area around it scrolls. */
  typing: boolean;
  onChange: (value: string) => void;
}

/**
 * The story as it will look, with an unseen textarea laid over the drawn text so the user types in
 * place: only its caret and placeholder show. It takes the frame's font size, so the caret lines up.
 */
function Preview({ text, background, photo, readOnly, typing, onChange }: PreviewProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [width, setWidth] = useState(0);
  const placeholder = photo ? S.storyPhotoPlaceholder : S.storyPlaceholder;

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
    if (typing) keepCaretInView(scroller.current!, el);
  });

  return (
    // The auto margin centres the frame, and unlike centring leaves all of a taller one scrollable.
    <div ref={scroller} className="flex min-h-0 flex-1 overflow-y-auto bg-black [container-type:size]">
      <div
        ref={ref}
        className="relative m-auto w-[min(100cqw,calc(100cqh*9/16))] shrink-0"
        style={{ minWidth: typing ? MIN_TYPING_WIDTH : undefined }}
        data-testid="story-preview"
      >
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
            onSelect={(e) => typing && keepCaretInView(scroller.current!, e.currentTarget)}
            aria-label={placeholder}
            placeholder={placeholder}
            className={`block max-h-full w-full resize-none overflow-hidden bg-transparent text-center font-bold leading-[1.5] text-transparent caret-white outline-hidden wrap-anywhere ${photo ? "placeholder:text-white placeholder:[text-shadow:0_0_6px_black]" : "placeholder:text-white/70"}`}
          />
        </label>
      </div>
    </div>
  );
}
