import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import UserName, { SupporterTag } from "@/components/UserName";
import { S } from "@/lib/strings";
import { testUser } from "../helpers";

const SINCE = { since: "2026-12-31" };
const palm = () => screen.queryByRole("img", { name: S.supporter.label });

describe("UserName", () => {
  it("shows a plain name without marks", () => {
    render(<UserName user={{ name: "سامي", supporter: null }} />);
    expect(screen.getByText("سامي")).toHaveClass("text-ink");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows a supporter's palm beside the verified check, as two marks", () => {
    render(<UserName user={{ name: "نور", verified: true, badge: "verified", supporter: SINCE }} />);
    expect(screen.getByText("نور")).toHaveClass("text-dates");
    expect(palm()).toBeInTheDocument();
    expect(screen.getByRole("img", { name: S.badgeVerifiedUser })).toBeInTheDocument();
  });

  it("does not take a supporter for a verified person", () => {
    render(<UserName user={{ name: "كريم", verified: false, supporter: SINCE }} />);
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("hides the user's own look when they hid it or the plan is over", () => {
    const later = new Date(Date.now() + 86_400_000).toISOString();
    const show = (until: string, hidden: boolean) =>
      render(<UserName user={testUser({ supporter: { since: "2026-12-31", until, hidden } })} />).unmount;
    const unmount = show(later, false);
    expect(palm()).toBeInTheDocument();
    unmount();
    show(later, true);
    show("2026-01-01T00:00:00Z", false);
    expect(palm()).not.toBeInTheDocument();
  });

  it("explains on a profile that supporting is not verification", () => {
    render(<UserName user={{ name: "كريم سالم", supporter: SINCE }} as="h1" explain />);
    expect(screen.getByRole("heading", { name: "كريم سالم" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.supporter.label }));
    expect(screen.getByRole("dialog", { name: S.supporter.explainTitle("كريم") })).toHaveTextContent("مش معناها");
    fireEvent.click(screen.getByRole("button", { name: S.ok }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("SupporterTag", () => {
  it("says since which month", () => {
    render(<SupporterTag user={{ supporter: SINCE }} />);
    expect(screen.getByText(S.supporter.tag)).toBeInTheDocument();
    expect(screen.getByText(/من ديسمبر ٢٠٢٦/)).toBeInTheDocument();
  });
});
