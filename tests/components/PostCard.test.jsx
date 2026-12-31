import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PostCard from "@/components/PostCard.jsx";
import { S } from "@/lib/strings";

const article = {
  id: 5,
  title: "افتتاح المدرسة",
  body: "النهارده  اتفتحت\nالمدرسة الجديدة",
  kind: "news",
  published_at: new Date().toISOString(),
  author: { id: 3, name: "سعيد", verified: true },
  comments_count: 4,
  attachments: [{ id: 9, url: "/rails/active_storage/blobs/proxy/abc/a.jpg" }],
};

describe("PostCard", () => {
  it("shows the author, verified check, time, comment count, title, text and thumbnail", () => {
    const onClick = vi.fn();
    const { container } = render(<PostCard post={article} onClick={onClick} />);
    expect(screen.getByText("سعيد")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: S.badgeVerifiedUser })).toBeInTheDocument();
    expect(screen.getByText(S.ago.now)).toBeInTheDocument();
    expect(screen.getByTestId("comments-count")).toHaveTextContent("٤");
    expect(screen.getByRole("heading", { name: "افتتاح المدرسة" })).toBeInTheDocument();
    expect(screen.getByText("النهارده اتفتحت المدرسة الجديدة")).toBeInTheDocument();
    expect(container.querySelector('img[src$="/rails/active_storage/blobs/proxy/abc/a.jpg"]')).not.toBeNull();
    expect(screen.queryByText(S.kind.news)).toBeNull();
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalled();
  });

  it("writes the time and the count in Arabic digits, like Android's home card", () => {
    const hoursAgo = new Date(Date.now() - 5 * 3600_000).toISOString();
    render(<PostCard post={{ ...article, published_at: hoursAgo, comments_count: 1250 }} />);
    expect(screen.getByText(S.ago.hours(5).replace("5", "٥"))).toBeInTheDocument();
    expect(screen.getByTestId("comments-count")).toHaveTextContent("١٬٢٥٠");
  });

  it("leads with the text without a title, and hides what is missing", () => {
    const { container } = render(
      <PostCard
        post={{ ...article, title: "", comments_count: 0, attachments: [], author: { id: 3, name: "سعيد" } }}
      />,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("النهارده اتفتحت المدرسة الجديدة")).toHaveClass("line-clamp-3");
    expect(screen.queryByTestId("comments-count")).toBeNull();
    expect(screen.queryByRole("img", { name: S.badgeVerifiedUser })).toBeNull();
    expect(container.querySelector("img[loading=lazy]")).toBeNull();
  });

  it("takes GET /home's short shape (excerpt, cover_url) and a deleted author", () => {
    const { container } = render(
      <PostCard post={{ id: 6, title: "", excerpt: "مختصر", cover_url: "/c.jpg", author: null, comments_count: 1 }} />,
    );
    expect(screen.getByText("مختصر")).toBeInTheDocument();
    expect(container.querySelector('img[src$="/c.jpg"]')).not.toBeNull();
  });
});
