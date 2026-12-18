import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import UserAvatar, { ProfileAvatar } from "@/components/UserAvatar.jsx";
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

  it("is a rounded square by default and a circle with `round`, picture or letter", () => {
    const { container, rerender } = render(<UserAvatar user={{ name: "Ali", avatar_url: null }} size={50} />);
    expect(container.firstChild).toHaveStyle({ borderRadius: "14px" });
    rerender(<UserAvatar user={{ name: "Ali", avatar_url: null }} size={50} round />);
    expect(container.firstChild).toHaveStyle({ borderRadius: "50%" });
    rerender(<UserAvatar user={{ name: "Ali", avatar_url: "/rails/a.webp" }} size={50} round />);
    expect(container.querySelector("img")).toHaveStyle({ borderRadius: "50%" });
  });

  it("is a button that opens the picture when clickable", () => {
    const onClick = vi.fn();
    render(<UserAvatar user={{ name: "Ali", avatar_url: "/rails/a.webp" }} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: S.viewPhoto }));
    expect(onClick).toHaveBeenCalled();
  });
});

describe("ProfileAvatar", () => {
  const at = (user) =>
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ProfileAvatar user={user} />} />
          <Route path="/account" element={<p>account page</p>} />
        </Routes>
      </MemoryRouter>,
    );

  it("names حسابي for a guest and opens it", () => {
    at(null);
    fireEvent.click(screen.getByRole("button", { name: S.tabAccount }));
    expect(screen.getByText("account page")).toBeInTheDocument();
  });

  it("reads the signed-in user's name and shows their letter", () => {
    at({ name: "Ali", avatar_url: null });
    expect(screen.getByRole("button", { name: S.homeProfileDescription("Ali") })).toHaveTextContent("A");
  });
});
