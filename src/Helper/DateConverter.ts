import { NepaliDate } from "../NepaliDate";
import { dayShiftMs } from "./Utils";

/**
 * Any `NepaliDate` class, including subclasses that plug in their own constants.
 */
type NepaliDateClass = (new (value?: Date | NepaliDate | number | string) => NepaliDate) &
  Pick<typeof NepaliDate, "getConstants">;

// Custom Error class for Date Conversion
class DateConversionError extends Error {
  public readonly cause: unknown;

  constructor(message: string, cause: unknown) {
    super(message);
    this.name = "DateConversionError";
    this.cause = cause;

    Object.setPrototypeOf(this, DateConversionError.prototype);
  }
}

/**
 * Converts a Anno Domini (AD) date to an Bikram Sambat(BS) Date.
 * @param adDate The Anno Domini (AD) date in "YYYY-MM-DD" format.
 * @param DateClass Optional NepaliDate subclass whose calendar data should be used (defaults to the bundled calendar).
 * @returns The corresponding Bikram Sambat(BS) date in "YYYY-MM-DD" format.
 */
export const ADtoBS = (adDate: string, DateClass: NepaliDateClass = NepaliDate): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(adDate)) {
    throw new Error("Invalid date format. Expected format: YYYY-MM-DD");
  }

  // CRITICAL FIX: Parse date as UTC to avoid timezone shifts
  const [year, month, day] = adDate.split("-").map(Number);
  const ad = new Date(Date.UTC(year, month - 1, day));

  // Date.UTC rolls days that do not exist over into the next month, so 2024-02-31 would become 2024-03-02.
  if (ad.getUTCMonth() !== month - 1 || ad.getUTCDate() !== day) {
    throw new Error(`Invalid date input '${adDate}'`);
  }

  try {
    const nepaliDate = new DateClass(new Date(ad.getTime() + dayShiftMs(DateClass.getConstants().utcOffsetMs)));
    return nepaliDate.format("YYYY-MM-DD");
  } catch (err) {
    throw new DateConversionError("Failed to convert AD to BS", err);
  }
};

/**
 * Converts a Bikram Sambat(BS) to an Anno Domini (AD) Date.
 * @param bsDate The Bikram Sambat(BS) date in "YYYY-MM-DD" format.
 * @param DateClass Optional NepaliDate subclass whose calendar data should be used (defaults to the bundled calendar).
 * @returns The corresponding Anno Domini (AD) date in "YYYY-MM-DD" format.
 */
export function BStoAD(bsDate: string, DateClass: NepaliDateClass = NepaliDate): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bsDate)) {
    throw new Error("Invalid date format. Expected format: YYYY-MM-DD");
  }
  try {
    const nepaliDateInstance = new DateClass(bsDate);
    const pad = (n: number) => (n < 10 ? `0${String(n)}` : String(n));
    // The AD date is the one on the calendar's own wall clock, whatever its UTC offset.
    const date = new Date(nepaliDateInstance.getTime() + nepaliDateInstance.getConstants().utcOffsetMs);

    return `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  } catch (err) {
    throw new DateConversionError("Failed to convert BS to AD", err);
  }
}
