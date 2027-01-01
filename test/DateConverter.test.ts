import { describe, it, expect } from "vitest";
import { ADtoBS, BStoAD } from "../src/index";

describe("DateConverter", () => {
  it("ADtoBS converts a known date", () => {
    expect(ADtoBS("2023-04-14")).toBe("2080-01-01");
  });

  it("BStoAD converts a known date", () => {
    expect(BStoAD("2080-01-01")).toBe("2023-04-14");
  });

  it("round-trips AD -> BS -> AD", () => {
    const ad = "2023-04-28";
    const bs = ADtoBS(ad);
    expect(BStoAD(bs)).toBe(ad);
  });

  it("ADtoBS rejects malformed input", () => {
    expect(() => ADtoBS("2023/04/14")).toThrow("Invalid date format. Expected format: YYYY-MM-DD");
  });

  it("BStoAD rejects malformed input", () => {
    expect(() => BStoAD("2080/01/01")).toThrow("Invalid date format. Expected format: YYYY-MM-DD");
  });

  it("ADtoBS rejects an out-of-range date", () => {
    expect(() => ADtoBS("1800-01-01")).toThrow("Failed to convert AD to BS");
  });

  it("BStoAD rejects an out-of-range year", () => {
    expect(() => BStoAD("1800-01-01")).toThrow("Failed to convert BS to AD");
  });

  it.each(["2024-02-31", "2023-02-29", "2024-04-31", "2024-13-01", "2024-00-10", "2024-01-00"])(
    "ADtoBS rejects %s, which does not exist",
    (date) => {
      expect(() => ADtoBS(date)).toThrow(`Invalid date input '${date}'`);
    }
  );

  it("ADtoBS accepts 29 February in a leap year", () => {
    expect(ADtoBS("2024-02-29")).toBe("2080-11-17");
  });
});
