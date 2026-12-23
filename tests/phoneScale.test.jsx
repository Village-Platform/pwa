import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CommentInputBar } from "@/features/news/Comments";
import ListingCard from "@/features/market/ListingCard.jsx";
import { SearchPill } from "@/components/ui.jsx";
import { S } from "@/lib/strings";

// The page must stay as wide as the phone and at its scale (#57). jsdom lays nothing out and the tests
// load no CSS, so these check the classes that decide it.
describe("phone scale", () => {
  it("keeps a listing card's hidden price inside the card", () => {
    const listing = { id: 1, title: "دراجة", price: 4500, condition: "used", created_at: new Date().toISOString() };
    const { container } = render(<ListingCard listing={listing} onClick={() => {}} />);
    // sr-only is position: absolute. With no positioned box in the card it is placed against the page,
    // so a card scrolled out of Home's sideways row made the whole page wider than the phone.
    expect(container.querySelector(".sr-only").closest(".relative")).not.toBeNull();
  });

  it("gives text fields 16px, or an iPhone zooms the page in on a tap", () => {
    render(<SearchPill value="" onChange={() => {}} aria-label="ابحث" />);
    render(<CommentInputBar signedIn sending={false} onRequireSignIn={() => {}} onSend={async () => true} />);
    expect(screen.getByLabelText("ابحث")).toHaveClass("text-base");
    expect(screen.getByLabelText(S.commentHint)).toHaveClass("text-base");
  });
});
