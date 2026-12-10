import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDate, isValidIsoDate, todayIso } from "./dates";

describe("formatDate", () => {
  it("formats ISO dates without time zone drift", () => {
    expect(formatDate("2026-01-01")).toBe("January 1, 2026");
    expect(formatDate("2026-12-31")).toBe("December 31, 2026");
  });

  it("handles leap days and single-digit days", () => {
    expect(formatDate("2028-02-29")).toBe("February 29, 2028");
    expect(formatDate("2026-03-05")).toBe("March 5, 2026");
  });

  it("returns an empty string instead of 'Invalid Date' for bad input", () => {
    for (const bad of ["", "202612-05-05", "10001-12-08", "2026-02-30", "2026-13-01", "not a date"]) {
      expect(formatDate(bad)).toBe("");
    }
  });
});

describe("isValidIsoDate", () => {
  it("accepts real dates within the supported years", () => {
    for (const ok of ["1900-01-01", "2026-12-08", "2028-02-29", "2199-12-31"]) expect(isValidIsoDate(ok)).toBe(true);
  });

  it("rejects malformed, impossible and out-of-range dates", () => {
    for (const bad of [
      "",
      "2026-1-1",
      "202612-05-05", // what Chrome's date input produces when a long year is typed
      "10001-12-08",
      "0001-01-01",
      "1899-12-31",
      "2200-01-01",
      "2026-02-29", // not a leap year
      "2026-02-30",
      "2026-04-31",
      "2026-00-10",
      "2026-12-08T00:00",
    ]) {
      expect(isValidIsoDate(bad), bad).toBe(false);
    }
  });
});

describe("todayIso", () => {
  afterEach(() => vi.useRealTimers());

  it("uses the local date, zero-padded", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 5, 23, 59)); // January 5, 2027, late evening local time
    expect(todayIso()).toBe("2027-01-05");
  });
});
