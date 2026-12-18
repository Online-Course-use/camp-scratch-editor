import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LOCALE, readLocale, saveLocale } from "../src/editor/locale-preference";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

const blockedStorage = {
  getItem: (): string | null => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("SecurityError");
  },
};

describe("locale preference", () => {
  it("defaults to Traditional Chinese when nothing was saved", () => {
    expect(readLocale(memoryStorage())).toBe(DEFAULT_LOCALE);
    expect(DEFAULT_LOCALE).toBe("zh-tw");
  });

  it("reads back the saved locale", () => {
    const storage = memoryStorage();
    saveLocale("en", storage);
    expect(readLocale(storage)).toBe("en");
  });

  it("falls back to the default when storage is blocked", () => {
    expect(() => saveLocale("en", blockedStorage)).not.toThrow();
    expect(readLocale(blockedStorage)).toBe(DEFAULT_LOCALE);
  });

  it("does not throw when merely touching window.localStorage throws (storage blocked for the iframe)", () => {
    vi.stubGlobal("localStorage", undefined);
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => { throw new Error("SecurityError"); } });
    expect(readLocale()).toBe(DEFAULT_LOCALE);
    expect(() => saveLocale("en")).not.toThrow();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
