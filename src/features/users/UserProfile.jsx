import { Fragment, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { useLoad, usePaged } from "../../lib/hooks";
import { arabicNumber, formatDate, relativeTime } from "../../lib/format";
import { S } from "../../lib/strings";
import { shownSupporter } from "../../lib/supporter";
import ImageViewer from "../../components/ImageViewer";
import PagedList from "../../components/PagedList.jsx";
import ProfileCover from "../../components/ProfileCover.jsx";
import FirmTile from "../../components/FirmTile.jsx";
import { ProfileStat as Stat, ProfileTab as Tab } from "../../components/ProfileParts.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import UserName, { supporterRing, SupporterTag } from "../../components/UserName";
import { ErrorBanner, MessageBox, NewsRow, ScreenTitle, SkeletonRows, SurfaceCard } from "../../components/ui.jsx";
import ListingCard, { gridSkeleton, LISTING_GRID } from "../market/ListingCard.jsx";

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

/** Someone's public profile (Android UserProfileScreen): their card, then their live firms, posts and listings. */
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
  const firmsCount = profile.firms_count ?? 0;
  const postsCount = profile.articles_count ?? 0;
  const listingsCount = profile.listings_count ?? 0;
  // Only what the person has gets a stat and a tab; the first tab starts selected.
  const tabs = [
    { key: "firms", count: firmsCount, icon: "storefront", label: S.statFirms },
    { key: "posts", count: postsCount, icon: "article", label: S.statPosts },
    { key: "listings", count: listingsCount, icon: "shoppingBag", label: S.statListings },
  ].filter((t) => t.count > 0);
  const [tab, setTab] = useState(tabs[0]?.key);
  const [viewing, setViewing] = useState(false);
  const uid = profile.id;
  // The lists load together once the profile is in; each pages on its own, and only with a count.
  const firms = usePaged(
    (page) =>
      firmsCount > 0
        ? Api.ownerFirms(uid, page).then((r) => onlyMine(r, page, (f) => f.owner_id === uid))
        : Promise.resolve({ data: [] }),
    [uid],
  );
  const posts = usePaged(
    (page) =>
      postsCount > 0
        ? Api.authorArticles(uid, page).then((r) => onlyMine(r, page, (a) => a.author?.id === uid))
        : Promise.resolve({ data: [] }),
    [uid],
  );
  // The count matters most here: a server without it ignores the owner filter and lists everyone's.
  const listings = usePaged(
    (page) => (listingsCount > 0 ? Api.ownerListings(uid, page) : Promise.resolve({ data: [] })),
    [uid],
  );

  return (
    <div className="pb-6">
      <ProfileCover onBack={onBack} supporter={!!shownSupporter(profile)} />
      <div className="px-4 -mt-12 relative">
        {/* A circle in a 4 px ring of the page colour (Android ProfileHeader). */}
        <div className={`inline-block bg-page p-1 rounded-full ${supporterRing(profile)}`}>
          <UserAvatar
            user={profile}
            size={AVATAR - 8}
            round
            onClick={profile.avatar_url ? () => setViewing(true) : undefined}
          />
        </div>
        <div className="mt-2">
          <UserName user={profile} as="h1" size={22} explain className="text-2xl font-extrabold" />
          <SupporterTag user={profile} />
        </div>
        {profile.joined_at && <p className="text-sm text-muted">{S.joinedOn(formatDate(profile.joined_at))}</p>}
        {tabs.length > 0 && (
          <SurfaceCard className="mt-3 flex items-center py-3" data-testid="profile-stats">
            {tabs.map((t, i) => (
              <Fragment key={t.key}>
                {i > 0 && <div className="w-px h-8 bg-line" />}
                <Stat count={arabicNumber(t.count)} label={t.label} />
              </Fragment>
            ))}
          </SurfaceCard>
        )}
      </div>

      {tabs.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">{S.profileNothingPublic}</p>
      ) : (
        <>
          <div role="tablist" className="flex mx-4 mt-3 border-b border-line">
            {tabs.map((t) => (
              <Tab key={t.key} on={tab === t.key} icon={t.icon} label={t.label} onSelect={() => setTab(t.key)} />
            ))}
          </div>

          <div role="tabpanel" className="pt-3">
            {tab === "firms" && (
              <PagedList
                list={firms}
                empty={S.noPublicFirms}
                skeletons={[3, 1]}
                className="px-4 grid grid-cols-2 gap-2.5"
                renderItem={(f) => (
                  <FirmTile key={f.id} firm={f} imageHeight={104} onClick={() => nav(`/firms/${f.id}`)} />
                )}
              />
            )}
            {tab === "posts" && (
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
            {tab === "listings" && (
              <PagedList
                list={listings}
                empty={S.profileNothingPublic}
                skeletons={[4, 2]}
                skeleton={gridSkeleton}
                className={LISTING_GRID}
                renderItem={(l) => <ListingCard key={l.id} listing={l} onClick={() => nav(`/market/${l.id}`)} />}
              />
            )}
          </div>
        </>
      )}

      {viewing && <ImageViewer urls={[profile.avatar_url]} onClose={() => setViewing(false)} />}
    </div>
  );
}
