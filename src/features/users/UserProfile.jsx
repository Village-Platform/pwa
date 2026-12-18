import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { useLoad, usePaged } from "../../lib/hooks";
import { formatDate, relativeTime } from "../../lib/format";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import ImageViewer from "../../components/ImageViewer.jsx";
import PagedList from "../../components/PagedList.jsx";
import ProfileCover from "../../components/ProfileCover.jsx";
import FirmTile from "../../components/FirmTile.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import {
  ErrorBanner,
  MessageBox,
  NewsRow,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
  VerifiedBadge,
} from "../../components/ui.jsx";

const AVATAR = 96;

/**
 * Keeps only `mine` from a page. A server that ignored the owner / author filter would list everyone's,
 * so this guard (as in Android) makes sure strangers' items never show on a profile; a page with none
 * of the user's items ends the list.
 */
const onlyMine = (res, page, mine) => {
  const data = res.data.filter(mine);
  return data.length ? { ...res, data } : { ...res, data, meta: { ...res.meta, total_pages: page } };
};

/** Someone's public profile (Android UserProfileScreen): their card, then their live firms and posts. */
export default function UserProfile() {
  const { id } = useParams();
  const nav = useNavigate();
  const back = () => (history.length > 1 ? nav(-1) : nav("/"));
  const { data: profile, error, loading, reload } = useLoad(() => Api.user(id).then((r) => r.data), [id]);

  if (!profile) {
    return (
      <div>
        <ScreenTitle title="" />
        {loading ? (
          <SkeletonRows count={3} />
        ) : error instanceof ApiError && error.status === 404 ? (
          <MessageBox text={S.profileUnavailable} />
        ) : (
          <ErrorBanner error={error} onRetry={reload} />
        )}
      </div>
    );
  }
  // Keyed so another profile starts on its own lists and tab.
  return <ProfileBody key={profile.id} profile={profile} onBack={back} />;
}

function ProfileBody({ profile, onBack }) {
  const nav = useNavigate();
  const [tab, setTab] = useState("firms");
  const [viewing, setViewing] = useState(false);
  const uid = profile.id;
  // Both lists load together once the profile is in; each pages on its own.
  const firms = usePaged(
    (page) => Api.ownerFirms(uid, page).then((r) => onlyMine(r, page, (f) => f.owner_id === uid)),
    [uid],
  );
  const posts = usePaged(
    (page) => Api.authorArticles(uid, page).then((r) => onlyMine(r, page, (a) => a.author?.id === uid)),
    [uid],
  );

  return (
    <div className="pb-6">
      <ProfileCover onBack={onBack} />
      <div className="px-4 -mt-12 relative">
        <div className="inline-block bg-page p-1" style={{ borderRadius: AVATAR * 0.28 + 4 }}>
          <UserAvatar
            user={profile}
            size={AVATAR - 8}
            onClick={profile.avatar_url ? () => setViewing(true) : undefined}
          />
        </div>
        <div className="flex items-center gap-1.5 mt-2 min-w-0">
          <h1 className="text-2xl font-extrabold truncate">{profile.name}</h1>
          <VerifiedBadge verified={profile.verified} />
        </div>
        {profile.joined_at && <p className="text-sm text-muted">{S.joinedOn(formatDate(profile.joined_at))}</p>}
        <SurfaceCard className="mt-3 flex items-center py-3">
          <Stat count={profile.firms_count ?? 0} label={S.statFirms} />
          <div className="w-px h-8 bg-line" />
          <Stat count={profile.articles_count ?? 0} label={S.statPosts} />
        </SurfaceCard>
      </div>

      <div role="tablist" className="flex mx-4 mt-3 border-b border-line">
        <Tab on={tab === "firms"} icon="storefront" label={S.statFirms} onSelect={() => setTab("firms")} />
        <Tab on={tab === "posts"} icon="news" label={S.statPosts} onSelect={() => setTab("posts")} />
      </div>

      <div role="tabpanel" className="pt-3">
        {tab === "firms" ? (
          <PagedList
            list={firms}
            empty={S.noPublicFirms}
            skeletons={[3, 1]}
            className="px-4 grid grid-cols-2 gap-2.5"
            renderItem={(f) => <FirmTile key={f.id} firm={f} imageHeight={104} onClick={() => nav(`/firms/${f.id}`)} />}
          />
        ) : (
          <PagedList
            list={posts}
            empty={S.noPublicPosts}
            skeletons={[3, 1]}
            renderItem={(a) => (
              <NewsRow
                key={a.id}
                article={a}
                relative={relativeTime(a.published_at)}
                onClick={() => nav(`/news/${a.id}`)}
              />
            )}
          />
        )}
      </div>

      {viewing && <ImageViewer urls={[profile.avatar_url]} onClose={() => setViewing(false)} />}
    </div>
  );
}

function Stat({ count, label }) {
  return (
    <div className="flex-1 text-center">
      <p className="text-xl font-extrabold">{count}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

/** Icon + label with a 3px green underline when selected. */
function Tab({ on, icon, label, onSelect }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onSelect}
      className={`flex-1 flex flex-col items-center pt-2.5 rounded-t-lg font-bold text-sm ${on ? "text-brand" : "text-muted"}`}
    >
      <span className="flex items-center gap-1.5">
        <Icon name={icon} size={18} />
        {label}
      </span>
      <span className={`mt-2 h-[3px] w-full rounded-full ${on ? "bg-primary" : "bg-transparent"}`} />
    </button>
  );
}
