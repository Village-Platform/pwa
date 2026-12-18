import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { Api } from "@/api/endpoints";
import type { EmergencyDirectoryDto } from "@/api/types";
import { __resetEmergencyForTest, refreshEmergency, useEmergencyDirectory } from "@/features/emergency/store";

const KEY = "aghour.emergency";

const serverDto = (name = "رقم السيرفر"): EmergencyDirectoryDto => ({
  categories: [
    {
      key: "critical",
      name: "حرجة",
      numbers: [
        {
          id: 7,
          name,
          number: "999",
          alternative_number: null,
          icon: "police",
          tags: ["immediate"],
          show_on_home: true,
          home_label: name,
        },
      ],
    },
  ],
  filters: [{ key: "immediate", name: "فورية" }],
});

const firstName = (dir: ReturnType<typeof useEmergencyDirectory>) => dir.categories[0].contacts[0].name;
const current = () => renderHook(() => useEmergencyDirectory()).result.current;
const answer = (data: EmergencyDirectoryDto) =>
  vi.spyOn(Api, "emergencyNumbers").mockResolvedValue({ data } as Awaited<ReturnType<typeof Api.emergencyNumbers>>);

beforeEach(() => {
  vi.restoreAllMocks();
  __resetEmergencyForTest();
});
afterEach(() => vi.useRealTimers());

describe("emergency store: where the directory comes from", () => {
  it("starts from the bundled list with nothing saved", () => {
    expect(firstName(current())).toBe("الإسعاف");
    expect(current().categories.flatMap((c) => c.contacts)).toHaveLength(20);
  });

  it("uses the saved server answer at start, before any fetch", async () => {
    localStorage.setItem(KEY, JSON.stringify(serverDto("من الذاكرة")));
    vi.resetModules();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const store = await import("@/features/emergency/store");
    const { result } = renderHook(() => store.useEmergencyDirectory());
    expect(firstName(result.current)).toBe("من الذاكرة");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ignores a saved copy that does not parse or maps to nothing", () => {
    localStorage.setItem(KEY, "{not json");
    __resetEmergencyForTest();
    expect(firstName(current())).toBe("الإسعاف");
    localStorage.setItem(KEY, JSON.stringify({ categories: [{ key: "x", name: "x", numbers: [] }], filters: [] }));
    __resetEmergencyForTest();
    expect(firstName(current())).toBe("الإسعاف");
    localStorage.setItem(KEY, JSON.stringify({ hello: 1 }));
    __resetEmergencyForTest();
    expect(firstName(current())).toBe("الإسعاف");
  });

  it("replaces it with the server's answer and saves that", async () => {
    const spy = answer(serverDto());
    const { result } = renderHook(() => useEmergencyDirectory());
    let ok = false;
    await act(async () => {
      ok = await refreshEmergency();
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ok).toBe(true);
    expect(firstName(result.current)).toBe("رقم السيرفر");
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(serverDto());
  });

  it("keeps what is shown when the server sends an empty directory", async () => {
    localStorage.setItem(KEY, JSON.stringify(serverDto("قديم")));
    __resetEmergencyForTest();
    answer({ categories: [], filters: [] });
    await act(async () => {
      expect(await refreshEmergency()).toBe(true);
    });
    expect(firstName(current())).toBe("قديم");
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(serverDto("قديم"));
  });

  it("keeps what is shown and returns false when the server fails", async () => {
    vi.spyOn(Api, "emergencyNumbers").mockRejectedValue(new Error("offline"));
    let ok = true;
    await act(async () => {
      ok = await refreshEmergency();
    });
    expect(ok).toBe(false);
    expect(firstName(current())).toBe("الإسعاف");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("retries right away after a failure (only a success starts the 5 minutes)", async () => {
    const spy = vi.spyOn(Api, "emergencyNumbers").mockRejectedValueOnce(new Error("offline"));
    spy.mockResolvedValueOnce({ data: serverDto() } as Awaited<ReturnType<typeof Api.emergencyNumbers>>);
    await act(async () => {
      await refreshEmergency();
      await refreshEmergency();
    });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(firstName(current())).toBe("رقم السيرفر");
  });

  it("still shows the answer when it can't be saved", async () => {
    answer(serverDto());
    const setItem = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await act(async () => {
      expect(await refreshEmergency()).toBe(true);
    });
    expect(setItem).toHaveBeenCalled();
    expect(firstName(current())).toBe("رقم السيرفر");
  });
});

describe("emergency store: how often it asks", () => {
  it("asks at most every 5 minutes unless forced", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const spy = answer(serverDto());
    await act(async () => {
      await refreshEmergency();
      await refreshEmergency();
    });
    expect(spy).toHaveBeenCalledTimes(1);
    await act(async () => {
      await refreshEmergency(true);
    });
    expect(spy).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 4 * 60 * 1000);
    await act(async () => {
      await refreshEmergency();
    });
    expect(spy).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    await act(async () => {
      await refreshEmergency();
    });
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("shares one request between callers at the same time", async () => {
    const spy = answer(serverDto());
    await act(async () => {
      await Promise.all([refreshEmergency(), refreshEmergency(true), refreshEmergency()]);
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("asks GET emergency_numbers", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(JSON.stringify({ data: { token: "g", ...serverDto() } })));
    await act(async () => {
      await refreshEmergency(true);
    });
    const call = fetchSpy.mock.calls.find((c) => new URL(String(c[0])).pathname.endsWith("/emergency_numbers"));
    expect(call).toBeDefined();
    expect(call?.[1]?.method ?? "GET").toBe("GET");
  });
});
