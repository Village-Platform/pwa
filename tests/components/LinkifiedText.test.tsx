import { describe, expect, it, vi } from "vitest";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import LinkifiedText from "@/components/LinkifiedText";

describe("LinkifiedText", () => {
  it("links web addresses to a new tab, safely", () => {
    render(<LinkifiedText text="زوروا www.a.com." />);
    const a = screen.getByRole("link", { name: "www.a.com" });
    expect(a.getAttribute("href")).toBe("https://www.a.com");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("links mobile numbers to the dialer", () => {
    render(<LinkifiedText text="كلمني 01012345678" />);
    const a = screen.getByRole("link", { name: "01012345678" });
    expect(a.getAttribute("href")).toBe("tel:01012345678");
    expect(a.getAttribute("target")).toBeNull();
  });

  it("keeps the rest of the text as is and never renders HTML", () => {
    const { container } = render(<LinkifiedText text="<b>x</b> https://a.com بس" className="c" />);
    const p = container.querySelector("p")!;
    expect(p.textContent).toBe("<b>x</b> https://a.com بس");
    expect(p.querySelector("b")).toBeNull();
    expect(p.className).toBe("c");
  });

  it("does not let a link tap reach the card around it", () => {
    const onCard = vi.fn();
    render(
      <div onClick={onCard}>
        <LinkifiedText text="01012345678" />
      </div>,
    );
    const link = screen.getByRole("link");
    const click = createEvent.click(link);
    click.preventDefault(); // jsdom can't follow tel: links
    fireEvent(link, click);
    expect(onCard).not.toHaveBeenCalled();
  });
});
