import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { ADtoBS, BStoAD, BUNDLED_CONSTANTS, defineConstants, NepaliConstants, NepaliDate } from "../src/index";

const HOUR = 3600000;
const DAY = 24 * HOUR;

function withOffset(utcOffsetMs: number): typeof NepaliDate {
  const constants = defineConstants({ utcOffsetMs });
  return class extends NepaliDate {
    protected static override constants(): NepaliConstants {
      return constants;
    }
  };
}

describe("Any UTC offset keeps the requested day", () => {
  it.each([-12 * HOUR, -5 * HOUR, -1, -0.5, -5 * HOUR - 0.5, 0, 20700000, DAY - 1, DAY, 30 * HOUR])(
    "offset %s",
    (o) => {
      const Cal = withOffset(o);
      expect(new Cal(2081, 0, 15).toString()).toBe("2081/1/15");
      expect(new Cal("2081-01-15").toString()).toBe("2081/1/15");
      expect(new Cal(1976, 0, 1).toString()).toBe("1976/1/1");
      expect(new Cal(2100, 11, 31).toString()).toBe("2100/12/31");
      expect(new Cal(Cal.minimum()).toString()).toBe("1976/1/1");
      expect(new Cal(Cal.maximum()).toString()).toBe("2100/12/31");
      expect(new Cal(2081, 0, 15).addMonths(1).toString()).toBe("2081/2/15");
      expect(new Cal(2081, 0, 15).endOfMonth().toString()).toBe("2081/1/31");
      expect(new Cal(2081, 0, 1).getDay()).toBe(6);
      expect(Cal.getCalendarDays(2081, 0)).toEqual(NepaliDate.getCalendarDays(2081, 0));
      expect(BStoAD("2081-01-01", Cal)).toBe("2024-04-13");
      expect(ADtoBS("2024-04-13", Cal)).toBe("2081-01-01");
    }
  );

  it("does not move the instant for Nepal time", () => {
    expect(new NepaliDate(2081, 0, 1).getTime()).toBe(Date.UTC(2024, 3, 13));
    expect(NepaliDate.minimum().getTime()).toBe(BUNDLED_CONSTANTS.epoch);
  });
});

describe("Invalid input", () => {
  it("rejects invalid dates instead of returning NaN fields", () => {
    const d = new NepaliDate(2081, 0, 1);
    expect(() => new NepaliDate(new Date("x"))).toThrowError("out of supported range");
    expect(() => new NepaliDate(NaN)).toThrowError("out of supported range");
    expect(() => new NepaliDate(2081, 0, NaN)).toThrowError("out of supported range");
    expect(() => new NepaliDate(2081, NaN, 1)).toThrowError("out of range");
    expect(() => new NepaliDate(2081.5, 0, 1)).toThrowError("out of range");
    expect(() => d.addDays(NaN)).toThrowError("out of supported range");
  });

  it("leaves the date untouched when set() fails", () => {
    const d = new NepaliDate(2081, 0, 1);
    const time = d.getTime();
    expect(() => d.set(2100, 11, 40)).toThrowError();
    expect(d.getTime()).toBe(time);
    expect(d.toString()).toBe("2081/1/1");
  });

  it("isValid() and getCalendarDays() reject fractions", () => {
    expect(NepaliDate.isValid(2081, 0.5, 1)).toBe(false);
    expect(NepaliDate.isValid(2081, 0, 1.5)).toBe(false);
    expect(NepaliDate.isValid(2081.5, 0, 1)).toBe(false);
    expect(() => NepaliDate.getCalendarDays(2081, 0.5)).toThrowError("Invalid year or month");
  });

  it("defineConstants() explains null input", () => {
    expect(() => defineConstants(null as never)).toThrowError("Invalid Nepali constants: overrides must be an object");
    expect(() => defineConstants({ dateMap: [null] as never })).toThrowError(
      "Invalid Nepali constants: dateMap[0].year must be an integer"
    );
  });
});

describe("Date objects are not shared", () => {
  it("is not affected by changes to the input or returned Date", () => {
    const input = new Date(Date.UTC(2024, 3, 13));
    const d = new NepaliDate(input);
    input.setUTCFullYear(2000);
    d.getEnglishDate().setUTCFullYear(2000);
    expect(d.getTime()).toBe(Date.UTC(2024, 3, 13));
  });
});

class Labelled extends NepaliDate {
  constructor(
    public label: string,
    date: Date
  ) {
    super(date);
  }
}

describe("Subclass with its own constructor", () => {
  const d = new Labelled("x", new Date(Date.UTC(2024, 3, 13)));

  it("keeps class, fields and the right date in every derived date", () => {
    const cases: [Labelled, string][] = [
      [d.clone(), "2081/1/1"],
      [d.addDays(1), "2081/1/2"],
      [d.addMonths(1), "2081/2/1"],
      [d.addYears(1), "2082/1/1"],
      [d.startOfDay(), "2081/1/1"],
      [d.endOfDay(), "2081/1/1"],
      [d.startOfWeek(), "2080/12/25"],
      [d.endOfWeek(), "2081/1/1"],
      [d.startOfMonth(), "2081/1/1"],
      [d.endOfMonth(), "2081/1/31"],
      [d.startOfYear(), "2081/1/1"],
      [d.endOfYear(), "2081/12/31"],
    ];
    for (const [result, expected] of cases) {
      expect(result).toBeInstanceOf(Labelled);
      expect(result.label).toBe("x");
      expect(result.toString()).toBe(expected);
    }
    expect(d.getWeeksInMonth()).toBe(6);
    expect(d.toString()).toBe("2081/1/1");
  });

  it("copies are independent", () => {
    const copy = d.clone();
    copy.set(2070, 0, 1);
    copy.label = "y";
    expect(d.toString()).toBe("2081/1/1");
    expect(d.label).toBe("x");
  });

  it("static helpers never return a wrong date silently", () => {
    const Cls = Labelled as unknown as typeof NepaliDate;
    expect(() => Cls.getQuarter(1, 2081)).toThrowError();
    expect(() => Cls.getFiscalYearQuarters(2081)).toThrowError();
    class Ignores extends NepaliDate {
      constructor() {
        super(2070, 0, 1);
      }
    }
    expect(() => (Ignores as typeof NepaliDate).getQuarter(1, 2081)).toThrowError(
      "must accept the NepaliDate constructor"
    );
    expect(Cls.getCurrentFiscalYear()).toBe(NepaliDate.getCurrentFiscalYear());
    expect(Cls.getCalendarDays(2081, 0)).toEqual(NepaliDate.getCalendarDays(2081, 0));
  });

  it("clone() is the single hook for #private fields", () => {
    class Private extends NepaliDate {
      #note = "a";
      public get note(): string {
        return this.#note;
      }
      public override clone(): this {
        return new Private(this) as this;
      }
    }
    const p = new Private(2081, 0, 1).addMonths(1);
    expect(p.note).toBe("a");
    expect(p.toString()).toBe("2081/2/1");
  });

  it("types derived dates as the subclass", () => {
    expectTypeOf(d.clone()).toEqualTypeOf<Labelled>();
    expectTypeOf(d.addDays(1).endOfMonth()).toEqualTypeOf<Labelled>();
  });
});

describe("getCurrentFiscalYearQuarterDates()", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["2080-01-05", "2080/1/1", "2080/3/31"],
    ["2081-05-15", "2081/4/1", "2081/6/30"],
    ["2081-07-01", "2081/7/1", "2081/9/29"],
    ["2081-12-31", "2081/10/1", "2081/12/31"],
  ])("uses the instance, not today: %s", (input, start, end) => {
    const date = new NepaliDate(input);
    const quarter = date.getCurrentFiscalYearQuarterDates();
    expect(quarter.start.toString()).toBe(start);
    expect(quarter.end.toString()).toBe(end);
    const fiscalYear = date.getMonth() < 3 ? date.getYear() - 1 : date.getYear();
    const same = NepaliDate.getFiscalYearQuarter(date.getCurrentFiscalYearQuarter(), fiscalYear);
    expect(quarter.start.getTime()).toBe(same.start.getTime());
    expect(quarter.end.getTime()).toBe(same.end.getTime());
  });

  it("works on a calendar that does not include today", () => {
    const constants = defineConstants({ dateMap: [{ year: 3000, days: Array<number>(12).fill(30) }] });
    class Far extends NepaliDate {
      protected static override constants(): NepaliConstants {
        return constants;
      }
    }
    vi.useFakeTimers({ now: Date.UTC(2026, 0, 1) });
    expect(new Far(3000, 0, 5).getCurrentFiscalYearQuarterDates().end.toString()).toBe("3000/3/30");
    expect(() => Far.getCurrentFiscalYear()).toThrowError("out of supported range");
  });
});
