import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import InstallBanner from "@/components/InstallBanner.jsx";
import { S } from "@/lib/strings";

const ios = (tail) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;

describe("InstallBanner on iPhone", () => {
  beforeEach(() => localStorage.clear());

  it("shows Chrome users the share button in the address bar", () => {
    render(<InstallBanner userAgent={ios("CriOS/124.0 Mobile/15E148 Safari/604.1")} />);
    expect(screen.getByText(S.installStep1ChromeB)).toBeInTheDocument();
    expect(screen.getByText(S.installStep2)).toBeInTheDocument();
    expect(screen.queryByText(S.installIosNotSafari)).not.toBeInTheDocument();
  });

  it("walks Firefox users through the menu, then Share", () => {
    render(<InstallBanner userAgent={ios("FxiOS/125.0 Mobile/15E148 Safari/605.1.15")} />);
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(4);
    expect(steps[0]).toHaveTextContent(S.installStepMenuFirefox);
    expect(steps[1]).toHaveTextContent(S.installStepShare);
  });

  it("sends in-app browsers to Safari with a copy-link button", () => {
    render(<InstallBanner userAgent={ios("Mobile/15E148 [FBAN/FBIOS;FBAV/460.0]")} />);
    expect(screen.getByText(S.installInApp)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.copyLink })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("stays hidden for a week after it was dismissed", () => {
    localStorage.setItem("aghour.installDismissedAt", String(Date.now()));
    const { container } = render(<InstallBanner userAgent={ios("Version/17.4 Mobile/15E148 Safari/604.1")} />);
    expect(container).toBeEmptyDOMElement();
  });
});
