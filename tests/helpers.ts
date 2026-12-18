import type { User } from "@/api/types";

/** A fake fetch Response with a JSON body (or none). */
export const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

/** A complete user, for signing in during a test. */
export const testUser = (over: Partial<User> = {}): User => ({
  id: 1,
  name: "Ali",
  phone: "01012345678",
  email: null,
  role: "user",
  ...over,
});

type SentInit = Omit<RequestInit, "headers"> & { headers: Record<string, string> };

/** The URL and init of a call a `vi.spyOn(globalThis, "fetch")` spy recorded (default: the last). */
export function sent(spy: { mock: { calls: unknown[][] } }, index = -1) {
  const call = spy.mock.calls.at(index);
  if (!call) throw new Error("fetch was not called");
  const [url, init] = call as [URL | string, SentInit | undefined];
  return { url: new URL(String(url)), init: { headers: {}, ...init } as SentInit };
}

/**
 * A stand-in for XMLHttpRequest (api/client upload()). `FakeXhr.last` is the newest request; drive it
 * with progress() and respond(), or fail it with fail() / timeOut(). `FakeXhr.reply` answers every
 * request as soon as it is sent.
 */
export class FakeXhr {
  static all: FakeXhr[] = [];
  static reply: ((xhr: FakeXhr) => void) | null = null;
  static get last() {
    return FakeXhr.all.at(-1);
  }
  static install() {
    FakeXhr.all = [];
    FakeXhr.reply = null;
    globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
  }

  method = "";
  url = "";
  headers: Record<string, string> = {};
  body: FormData | null = null;
  timeout = 0;
  status = 0;
  responseText = "";
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  send(body: FormData) {
    this.body = body;
    FakeXhr.all.push(this);
    FakeXhr.reply?.(this);
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  respond(status: number, body?: unknown) {
    this.status = status;
    this.responseText = body === undefined ? "" : JSON.stringify(body);
    this.onload?.();
  }
  fail() {
    this.onerror?.();
  }
  timeOut() {
    this.ontimeout?.();
  }
}
