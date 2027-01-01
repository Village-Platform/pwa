import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { assetUrl } from "../../api/client";
import type { HomeBanner } from "../../api/types";
import {
  bannerDescription,
  bannerPath,
  bannerTarget,
  mayAutoplayVideo,
  prefersReducedMotion,
} from "../../lib/bannerTarget";
import { useFoodFlags } from "../../lib/food/flags";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { BrandMark } from "../../components/ui.jsx";

/** Each banner stays this long before the next one slides in. */
export const SLIDE_MS = 5000;
/** The gap between slides (gap-2.5), for reading the current slide from the scroll position. */
const GAP_PX = 10;

function useDocumentVisible() {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

/**
 * «الإعلانات الرئيسية» at the top of Home: the dashboard's banners, sliding on their own every 5 s
 * when there is more than one, with dots. A tap opens the banner's destination (a web link or one
 * of the app's screens). A food banner isn't tappable while food ordering is off for this user.
 *
 * A banner can carry a short MP4: it plays on the current slide only, muted, by itself on Wi-Fi and
 * after a tap on the play button otherwise (iPhones always: Safari doesn't tell the network type).
 * The slider waits while a video plays and moves on when the clip ends, and waits while a finger is
 * on it. With reduced motion it never moves on its own and videos never start by themselves.
 * `leading` is an app-made slide shown first, in the same frame (food ordering's slide): it counts in
 * the auto-slide and the dots, and the carousel shows even with no dashboard banners when it is set.
 * A supporter's banner (`sponsored`) carries «إعلان» on its corner.
 * Android: ui/home/HomeBanners.kt, ui/home/BannerVideo.kt.
 */
export default function HomeBanners({ banners, leading = null }: { banners: HomeBanner[]; leading?: ReactNode }) {
  const nav = useNavigate();
  const foodOn = useFoodFlags().tab === true;
  const trackRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState(0);
  const [touching, setTouching] = useState(false);
  // Banners whose video the user started by hand. Kept while Home is open, like Android.
  const [requested, setRequested] = useState<ReadonlySet<number>>(new Set());
  // Banners whose video failed (error, or the browser refused to play): they show their image.
  const [failed, setFailed] = useState<ReadonlySet<number>>(new Set());
  // The current slide's video has its first frame: show it over the image.
  const [showing, setShowing] = useState(false);
  const visible = useDocumentVisible();
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const autoplay = useMemo(
    () => new Map(banners.map((b) => [b.id, mayAutoplayVideo(b.video_url, undefined, reducedMotion)])),
    [banners, reducedMotion],
  );

  const offset = leading ? 1 : 0;
  const count = banners.length + offset;
  const index = Math.min(current, Math.max(0, count - 1));
  const playsVideo = (b: HomeBanner) =>
    !!b.video_url?.trim() && !failed.has(b.id) && (autoplay.get(b.id) === true || requested.has(b.id));
  const currentBanner = banners[index - offset] as HomeBanner | undefined;
  const currentPlays = currentBanner ? playsVideo(currentBanner) : false;

  const goTo = useCallback(
    (i: number) => {
      setCurrent(i);
      const track = trackRef.current;
      const slide = track?.children[i] as HTMLElement | undefined;
      if (!track || !slide) return;
      // Scroll the track only (never the page, which scrollIntoView would do when Home is scrolled down).
      const t = track.getBoundingClientRect();
      const s = slide.getBoundingClientRect();
      const left = s.left - (t.left + (t.width - s.width) / 2);
      track.scrollBy?.({ left, behavior: reducedMotion ? "auto" : "smooth" });
    },
    [reducedMotion],
  );
  const next = useCallback(() => {
    if (count > 1) goTo((index + 1) % count);
  }, [count, index, goTo]);

  // The timer restarts on every slide change, so a slide the user just swiped to gets its full time.
  useEffect(() => {
    if (count <= 1 || currentPlays || touching || !visible || reducedMotion) return;
    const id = setTimeout(next, SLIDE_MS);
    return () => clearTimeout(id);
  }, [index, count, currentPlays, touching, visible, reducedMotion, next]);

  // A new slide starts without its video's first frame.
  useEffect(() => setShowing(false), [index]);

  const markFailed = useCallback((id: number) => {
    setShowing(false);
    setFailed((f) => new Set(f).add(id));
  }, []);

  // Start (or resume) the current slide's video; pause it while the app is in the background.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !currentBanner) return;
    if (currentPlays && visible) {
      v.muted = true; // React sets `muted` as a property only; iOS checks it before an inline autoplay.
      v.play()?.catch(() => markFailed(currentBanner.id));
    } else {
      v.pause();
    }
  }, [currentBanner, currentPlays, visible, markFailed]);

  const onScroll = () => {
    const track = trackRef.current;
    const first = track?.children[0] as HTMLElement | undefined;
    if (!track || !first?.offsetWidth) return;
    // RTL: scrollLeft runs from 0 down to negative values.
    const i = Math.round(Math.abs(track.scrollLeft) / (first.offsetWidth + GAP_PX));
    if (i !== index && i >= 0 && i < count) setCurrent(i);
  };

  if (count === 0) return null;

  const play = (b: HomeBanner) => {
    setFailed((f) => {
      const n = new Set(f);
      n.delete(b.id);
      return n;
    });
    setRequested((r) => new Set(r).add(b.id));
    // Inside the tap, so Safari allows it even in Low Power Mode.
    if (b.id === currentBanner?.id && videoRef.current) {
      videoRef.current.muted = true;
      videoRef.current.play()?.catch(() => markFailed(b.id));
    }
  };

  const open = (b: HomeBanner) => {
    const target = bannerTarget(b.destination);
    if (!target) return;
    if (target.kind === "web") window.open(target.url, "_blank", "noopener,noreferrer");
    else {
      const path = bannerPath(target, foodOn);
      if (path) nav(path);
    }
  };

  return (
    <section aria-label={S.homeBanners} className="mt-[22px]">
      <div
        ref={trackRef}
        onScroll={onScroll}
        onTouchStart={() => setTouching(true)}
        onTouchEnd={() => setTouching(false)}
        onTouchCancel={() => setTouching(false)}
        className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-2.5 px-4 scroll-px-4"
      >
        {leading && (
          <div
            data-testid="home-leading-slide"
            className="snap-center shrink-0 w-full aspect-2/1 rounded-2xl overflow-hidden relative"
          >
            {leading}
          </div>
        )}
        {banners.map((b, i) => {
          const description = bannerDescription(b.description);
          const label = [b.sponsored && S.adTag, b.title, description].filter(Boolean).join("، ");
          const target = bannerTarget(b.destination);
          const tappable = !!target && (target.kind === "web" || bannerPath(target, foodOn) !== null);
          const hasVideo = !!b.video_url?.trim();
          const isCurrent = i + offset === index;
          const plays = playsVideo(b);
          const media = (
            <>
              <BannerImage url={b.image_url} />
              {hasVideo && isCurrent && (
                <video
                  ref={videoRef}
                  src={assetUrl(b.video_url) ?? undefined}
                  poster={assetUrl(b.image_url) ?? undefined}
                  muted
                  playsInline
                  loop={count === 1}
                  // Nothing is downloaded until the video is wanted (no data spent on mobile data).
                  preload={plays ? "auto" : "none"}
                  aria-hidden="true"
                  onPlaying={() => setShowing(true)}
                  onEnded={next}
                  onError={() => plays && markFailed(b.id)}
                  className={`absolute inset-0 w-full h-full object-cover ${plays && showing ? "" : "opacity-0"}`}
                />
              )}
              {description && (
                // Text over a photo: fixed white on a dark fade, whatever the theme.
                <span className="block absolute inset-x-0 bottom-0 px-3.5 pt-5.5 pb-2.5 text-start text-white font-semibold text-sm line-clamp-2 bg-linear-to-b from-transparent to-black/65">
                  {description}
                </span>
              )}
              {b.sponsored && (
                // The corner across from the play button. White on dark, whatever the photo and the theme.
                <span className="absolute top-2.5 end-2.5 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {S.adTag}
                </span>
              )}
            </>
          );
          return (
            <div
              key={b.id}
              data-testid="home-banner"
              className="snap-center shrink-0 w-full aspect-2/1 rounded-2xl overflow-hidden relative bg-surface2"
            >
              {tappable ? (
                <button type="button" onClick={() => open(b)} aria-label={label} className="absolute inset-0 block">
                  {media}
                </button>
              ) : (
                <div role="img" aria-label={label} className="absolute inset-0">
                  {media}
                </div>
              )}
              {hasVideo && !plays && (
                // Outside the slide's button: a button inside a button is invalid HTML.
                <button
                  type="button"
                  onClick={() => play(b)}
                  aria-label={S.bannerPlayVideo}
                  className="absolute top-2.5 start-2.5 w-10 h-10 rounded-full bg-black/55 text-white grid place-items-center"
                >
                  <Icon name="playArrow" size={24} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {count > 1 && (
        <div className="flex justify-center gap-1.5 mt-2" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <span
              key={i}
              data-testid="banner-dot"
              data-current={i === index}
              className={`h-1.5 rounded-full transition-[width] motion-reduce:transition-none ${
                i === index ? "w-4.5 bg-primary" : "w-1.5 bg-line"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** The banner's image, cropped to fill; the app mark while it loads, when it fails or is missing. */
function BannerImage({ url }: { url: string | null }) {
  const [broken, setBroken] = useState(false);
  const src = assetUrl(url);
  return (
    <>
      {/* Spans: this sits inside the slide's button, which takes phrasing content only. */}
      <span className="absolute inset-0 grid place-items-center">
        <BrandMark className="h-1/3 w-auto object-contain" />
      </span>
      {src && !broken && (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setBroken(true)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}
    </>
  );
}
