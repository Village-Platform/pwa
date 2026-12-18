import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import UserAvatar from "@/components/UserAvatar.jsx";
import { S } from "@/lib/strings";

describe("UserAvatar", () => {
  it("shows the first letter without a picture", () => {
    const { container } = render(<UserAvatar user={{ name: "Ali", avatar_url: null }} />);
    expect(container).toHaveTextContent("A");
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows the picture from the API host, and the letter when it fails to load", () => {
    const { container } = render(<UserAvatar user={{ name: "Ali", avatar_url: "/rails/a.webp" }} size={80} />);
    const img = container.querySelector("img");
    expect(img.src).toMatch(/^https?:\/\/[^/]+\/rails\/a\.webp$/);
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("A");
  });

  it("is a button that opens the picture when clickable", () => {
    const onClick = vi.fn();
    render(<UserAvatar user={{ name: "Ali", avatar_url: "/rails/a.webp" }} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: S.viewPhoto }));
    expect(onClick).toHaveBeenCalled();
  });
});
