import { describe, expect, it } from "vitest";
import { guideIndex, guidePages, guideSeen, markGuideSeen, needsInstallPage } from "@/lib/guide";

describe("guide pages", () => {
  it("leaves the food page out while food is off", () => {
    expect(guidePages({ food: false, install: false })).toEqual(["firms", "news", "market", "add"]);
    expect(guidePages({ food: true, install: false })).toEqual(["firms", "news", "market", "food", "add"]);
  });

  it("ends with the install page when it is needed", () => {
    expect(guidePages({ food: true, install: true }).at(-1)).toBe("install");
  });

  it("stays on the same page when the food page comes or goes", () => {
    const on = guidePages({ food: true, install: false });
    const off = guidePages({ food: false, install: false });
    expect(on[guideIndex(on, "add")]).toBe("add");
    expect(off[guideIndex(off, "add")]).toBe("add");
    expect(off[guideIndex(off, "food")]).toBe("add");
  });

  it("shows the install page only in an iPhone browser", () => {
    expect(needsInstallPage("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4)", false)).toBe(true);
    expect(needsInstallPage("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4)", true)).toBe(false);
    expect(needsInstallPage("Mozilla/5.0 (iPad; CPU OS 17_4)", false)).toBe(false);
    expect(needsInstallPage("Mozilla/5.0 (Linux; Android 15)", false)).toBe(false);
  });

  it("remembers that it was seen", () => {
    expect(guideSeen()).toBe(false);
    markGuideSeen();
    expect(guideSeen()).toBe(true);
  });
});
