import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { Api } from "../../api/endpoints";
import { usePaged } from "../../lib/hooks";
import { S } from "../../lib/strings";
import PagedList from "../../components/PagedList.jsx";
import PostCard from "../../components/PostCard.jsx";
import { FilterChipsRow, ScreenTitle } from "../../components/ui.jsx";

const KINDS = [
  { value: null, label: S.all },
  { value: "news", label: S.filterNews },
  { value: "deaths", label: S.filterDeaths },
];

export default function News() {
  const nav = useNavigate();
  const [kind, setKind] = useState(null);
  const list = usePaged((page) => Api.articles({ kind, page }), [kind]);

  return (
    <div className="pb-6">
      <ScreenTitle title={S.newsTitle} back={false} />
      <FilterChipsRow items={KINDS} selected={kind} onSelect={setKind} />
      <PagedList
        list={list}
        empty={S.noNews}
        renderItem={(a) => (
          // The feed is post cards, like Android's news feed (author, time, text, photo, comments).
          <PostCard key={a.id} post={a} onClick={() => nav(`/news/${a.id}`)} onAuthor={(id) => nav(`/users/${id}`)} />
        )}
      />
    </div>
  );
}
