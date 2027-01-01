import { BUNDLED_CONSTANTS } from "./Helper/Constants";
import format from "./Helper/DateFormatter";
import { dayShiftMs, findYearIndex, MS_PER_DAY, processConstants } from "./Helper/Utils";
import type { NepaliConstants, ProcessedDateMapEntry, ProcessedNepaliConstants } from "./types";

/**
 * Processed snapshots keyed by the raw constants object a subclass returns.
 * Keyed weakly so dropping a custom calendar also drops its snapshot.
 */
const processedCache = new WeakMap<NepaliConstants, ProcessedNepaliConstants>();

/**
 * Static helpers use `this` to find the active calendar, which breaks when a method is
 * detached (`const { isValid } = NepaliDate`). Fall back to the base class in that case.
 */
function resolveClass(self: unknown): typeof NepaliDate {
  return typeof self === "function" ? (self as typeof NepaliDate) : NepaliDate;
}

/**
 * Converts an instant to Nepali date fields.
 * @throws Error if the instant is invalid or outside the calendar
 */
function toFields(constants: ProcessedNepaliConstants, time: number): { year: number; month: number; day: number } {
  const { dateMap, epoch, utcOffsetMs } = constants;
  let days = Math.floor((time + utcOffsetMs - epoch) / MS_PER_DAY);

  if (!(days >= 0 && days < dateMap[dateMap.length - 1].daysTillNow)) {
    throw new Error("Date is out of supported range");
  }

  const entry = dateMap[findYearIndex(dateMap, days)];
  days -= entry.daysTillNow - entry.totalDays;

  let month = 0;
  while (days >= entry.days[month]) {
    days -= entry.days[month];
    month += 1;
  }

  return { year: entry.year, month, day: days + 1 };
}

/** Days from the epoch to the first day of a month. */
function daysBeforeMonth(entry: ProcessedDateMapEntry, month: number): number {
  let days = entry.daysTillNow - entry.totalDays;
  for (let i = 0; i < month; i += 1) {
    days += entry.days[i];
  }
  return days;
}

function isValidIn(dateMap: readonly ProcessedDateMapEntry[], year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const yearIndex = year - dateMap[0].year;
  if (yearIndex < 0 || yearIndex >= dateMap.length || month < 0 || month > 11) {
    return false;
  }
  return day >= 1 && day <= dateMap[yearIndex].days[month];
}

/**
 * Builds a date for the static helpers, which have no instance to copy and so must go through the
 * subclass constructor. A constructor with other parameters would give a wrong date, so check it.
 */
function construct(cls: typeof NepaliDate, year: number, month: number, day: number): NepaliDate {
  const date = new cls(year, month, day);
  if (date.year !== year || date.month !== month || date.day !== day) {
    throw new Error(
      `${cls.name} must accept the NepaliDate constructor arguments (year, month, day) to use this static method`
    );
  }
  return date;
}

/**
 * Parses a date string into Nepali date components
 * @param dateString Date string in format YYYY-MM-DD, YYYY/MM/DD, or YYYY.MM.DD
 * @param dateMap Optional Nepali date map to validate against; falls back to BUNDLED_CONSTANTS
 * @returns Tuple containing [year, month, day] where month is 0-indexed
 * @throws Error if the date format is invalid or date is out of range
 * @private
 */
function _parse(
  dateString: string,
  dateMap: ProcessedDateMapEntry[] | NepaliConstants["dateMap"] = BUNDLED_CONSTANTS.dateMap
): [number, number, number] {
  const parts = dateString.split(/[-./]/, 3);

  const [year, month = 1, day = 1] = parts.map((d) => {
    const n = parseInt(d, 10);
    if (Number.isNaN(n)) {
      throw new Error("Invalid date");
    }
    return n;
  });

  if (year < dateMap[0].year || year >= dateMap[0].year + dateMap.length) {
    throw new Error("Nepal year out of range");
  }

  if (month < 1 || month > 12) {
    throw new Error("Invalid nepali month must be between 1 - 12");
  }

  const daysInMonth = dateMap[year - dateMap[0].year].days[month - 1];
  if (day < 1 || day > daysInMonth) {
    throw new Error(
      `Invalid nepali date must be between 1 - ${String(daysInMonth)} in ${String(year)} ${String(month)}`
    );
  }

  return [year, month - 1, day];
}

/**
 * Class representing a Nepali date (Bikram Sambat)
 * Provides methods to create, manipulate and format Nepali dates
 */
export class NepaliDate {
  /** JavaScript Date object representing the equivalent Gregorian date */
  public timestamp!: Date;

  /** Nepali year (BS) */
  public year!: number;

  /** Nepali month (0-11) */
  public month!: number;

  /** Nepali day of month (1-32) */
  public day!: number;

  /**
   * Extension point: override in a subclass to plug in your own calendar data.
   *
   * Return the same object every time (a module-level constant, not a fresh literal),
   * ideally one built with `defineConstants()`. The data is validated and snapshotted
   * the first time it is used; to change the calendar later, return a different object.
   *
   * @example
   * class MyNepaliDate extends NepaliDate {
   *   protected static override constants() {
   *     return MY_CONSTANTS;
   *   }
   * }
   */
  protected static constants(): NepaliConstants {
    return BUNDLED_CONSTANTS;
  }

  /**
   * Returns the validated, read-only calendar data this class works with.
   * Cheap to call: the result is cached per constants object.
   * @throws Error if the subclass supplies invalid constants
   */
  public static getConstants(): ProcessedNepaliConstants {
    const raw = resolveClass(this).constants();
    if (raw === BUNDLED_CONSTANTS) {
      return BUNDLED_CONSTANTS;
    }
    let processed = processedCache.get(raw);
    if (!processed) {
      processed = processConstants(raw);
      processedCache.set(raw, processed);
    }
    return processed;
  }

  /**
   * Returns the validated, read-only calendar data used by this instance.
   */
  public getConstants(): ProcessedNepaliConstants {
    return (this.constructor as typeof NepaliDate).getConstants();
  }

  /**
   * Creates a NepaliDate instance
   * @param year Nepali year (optional)
   * @param month Nepali month (0-11, optional)
   * @param day Nepali day (1-32, optional)
   * @param date Source date as Date, NepaliDate, timestamp, or string (optional)
   */
  constructor(yearOrDate?: Date | NepaliDate | number | string, month?: number, day?: number) {
    if (yearOrDate == undefined) {
      this.setEnglishDate(new Date());
    } else if (typeof yearOrDate === "object") {
      if (yearOrDate instanceof Date) {
        this.setEnglishDate(yearOrDate);
      } else if (yearOrDate instanceof NepaliDate) {
        if (yearOrDate.getConstants() === this.getConstants()) {
          this.timestamp = new Date(yearOrDate.timestamp.getTime());
          this.year = yearOrDate.year;
          this.month = yearOrDate.month;
          this.day = yearOrDate.day;
        } else {
          // Different calendar: recompute from the instant instead of trusting foreign fields.
          this.setEnglishDate(new Date(yearOrDate.timestamp.getTime()));
        }
      } else {
        throw new Error("Invalid argument syntax");
      }
    } else if (typeof yearOrDate === "string") {
      this.set(..._parse(yearOrDate, this.getConstants().dateMap));
    } else if (typeof yearOrDate === "number" && month !== undefined && day !== undefined) {
      this.set(yearOrDate, month, day);
    } else if (typeof yearOrDate === "number") {
      this.setEnglishDate(new Date(yearOrDate));
    } else {
      throw new Error("Invalid argument syntax");
    }
  }

  /**
   * Sets the internal properties based on the provided English (Gregorian) date
   * @param date JavaScript Date object
   * @private
   */
  private setEnglishDate(date: Date): void {
    const { year, month, day } = toFields(this.getConstants(), date.getTime());

    this.timestamp = new Date(date.getTime());
    this.year = year;
    this.month = month;
    this.day = day;
  }

  /**
   * Sets the Nepali date components and updates the internal timestamp
   * @param year Nepali year
   * @param month Nepali month (0-11)
   * @param date Nepali day (1-32)
   */
  public set(year: number, month: number, date: number): void {
    const { dateMap, epoch, utcOffsetMs } = this.getConstants();
    const idx = year + Math.floor(month / 12) - dateMap[0].year;
    if (!Number.isInteger(idx) || idx < 0 || idx >= dateMap.length) {
      throw new Error("Nepal year out of range!");
    }
    const m = month % 12;
    const days = daysBeforeMonth(dateMap[idx], m < 0 ? 12 + m : m) + date - 1;
    const utcDate = new Date(epoch + days * MS_PER_DAY + dayShiftMs(utcOffsetMs));

    this.setEnglishDate(utcDate);
  }

  /**
   * Formats the Nepali date according to the specified format string
   * @param formatStr Format string (see DateFormatter for syntax)
   * @returns Formatted date string
   */
  public format(formatStr: string): string {
    return format(this, formatStr);
  }

  /**
   * Creates a copy of the current NepaliDate instance
   *
   * The copy is made without calling the constructor, so subclasses may have any constructor and
   * keep their extra fields. Every method that returns a new date builds on this one: override it
   * if your subclass needs special copying, for example because it uses `#private` fields.
   * @returns A new instance of the same class with the same date and time
   */
  public clone(): this {
    const copy = Object.assign(Object.create(Object.getPrototypeOf(this) as object) as this, this);
    copy.timestamp = new Date(this.timestamp.getTime());
    return copy;
  }

  /** Copies this instance and moves the copy to another Nepali date. */
  private withDate(year: number, month: number, day: number): this {
    const result = this.clone();
    result.set(year, month, day);
    return result;
  }

  /** Like `withDate`, but keeps the time of day of this instance. */
  private withDateAndTime(year: number, month: number, day: number): this {
    const result = this.withDate(year, month, day);
    const days = this.dayNumber(result) - this.dayNumber(this);
    result.timestamp = new Date(this.timestamp.getTime() + days * MS_PER_DAY);
    return result;
  }

  /** Counts whole days on this calendar's wall clock, so the time of day makes no difference. */
  private dayNumber(date: NepaliDate): number {
    return Math.floor((date.timestamp.getTime() + this.getConstants().utcOffsetMs) / MS_PER_DAY);
  }

  /**
   * Returns the string representation of the Nepali date
   * @returns Date string in format YYYY/MM/DD where MM is 1-indexed
   */
  public toString(): string {
    return `${String(this.year)}/${String(this.month + 1)}/${String(this.day)}`;
  }

  /**
   * Returns the equivalent English (Gregorian) date
   * @returns JavaScript Date object representing the equivalent Gregorian date
   */
  public getEnglishDate(): Date {
    return new Date(this.timestamp.getTime());
  }

  /**
   * Parses a date string and updates the current instance
   * @param dateString Date string in format YYYY-MM-DD, YYYY/MM/DD, or YYYY.MM.DD
   * @throws Error if the date format is invalid or date is out of range
   */
  public parse(dateString: string): void {
    this.set(..._parse(dateString, this.getConstants().dateMap));
  }

  /**
   * Returns the Nepali year
   * @returns Nepali year
   */
  public getYear(): number {
    return this.year;
  }

  /**
   * Returns the Nepali month (0-11)
   * @returns Nepali month (0-11)
   */
  public getMonth(): number {
    return this.month;
  }

  /**
   * Returns the day of week (0-6, 0 = Sunday)
   * @returns Day of week (0-6, 0 = Sunday)
   */
  public getDay(): number {
    return new Date(this.timestamp.getTime() + this.getConstants().utcOffsetMs).getUTCDay();
  }

  /**
   * Returns the Nepali day of month
   * @returns Nepali day of month (1-32)
   */
  public getDate(): number {
    return this.day;
  }

  /**
   * Returns the hour (0-23)
   * @returns Hour (0-23)
   */
  public getHours(): number {
    return new Date(this.timestamp.getTime() + this.getConstants().utcOffsetMs).getUTCHours();
  }

  /**
   * Returns the minutes (0-59)
   * @returns Minutes (0-59)
   */
  public getMinutes(): number {
    return new Date(this.timestamp.getTime() + this.getConstants().utcOffsetMs).getUTCMinutes();
  }

  /**
   * Returns the seconds (0-59)
   * @returns Seconds (0-59)
   */
  public getSeconds(): number {
    return new Date(this.timestamp.getTime() + this.getConstants().utcOffsetMs).getUTCSeconds();
  }

  /**
   * Returns the milliseconds (0-999)
   * @returns Milliseconds (0-999)
   */
  public getMilliseconds(): number {
    return this.timestamp.getUTCMilliseconds();
  }

  /**
   * Returns the timestamp (milliseconds since Unix Epoch)
   * @returns Timestamp in milliseconds
   */
  public getTime(): number {
    return this.timestamp.getTime();
  }

  /**
   * Sets the Nepali year
   * @param year Nepali year
   */
  public setYear(year: number): void {
    this.set(year, this.month, this.day);
  }

  /**
   * Sets the Nepali month
   * @param month Nepali month (0-11)
   */
  public setMonth(month: number): void {
    this.set(this.year, month, this.day);
  }

  /**
   * Sets the Nepali day of month
   * @param day Nepali day of month (1-32)
   */
  public setDate(day: number): void {
    this.set(this.year, this.month, day);
  }

  /**
   * Adds the specified number of days to the current Nepali date
   * @param days Number of days to add (can be negative)
   * @returns A new NepaliDate instance with the added days
   */
  public addDays(days: number): this {
    const newTimestamp = new Date(this.timestamp.getTime() + days * 86400000);
    const result = this.clone();
    result.setEnglishDate(newTimestamp);
    return result;
  }

  /**
   * Adds the specified number of months to the current Nepali date, keeping the time of day
   * @param months Number of months to add (can be negative)
   * @returns A new NepaliDate instance with the added months
   */
  public addMonths(months: number): this {
    let newYear = this.year;
    let newMonth = this.month + months;

    newYear += Math.floor(newMonth / 12);
    newMonth = newMonth % 12;

    if (newMonth < 0) {
      newMonth += 12;
    }

    const { dateMap } = this.getConstants();
    const yearIndex = newYear - dateMap[0].year;
    if (yearIndex < 0 || yearIndex >= dateMap.length) {
      throw new Error("Resulting date is out of supported range");
    }

    const daysInNewMonth = dateMap[yearIndex].days[newMonth];

    const newDay = Math.min(this.day, daysInNewMonth);

    return this.withDateAndTime(newYear, newMonth, newDay);
  }

  /**
   * Adds the specified number of years to the current Nepali date, keeping the time of day
   * @param years Number of years to add (can be negative)
   * @returns A new NepaliDate instance with the added years
   */
  public addYears(years: number): this {
    const newYear = this.year + years;

    const { dateMap } = this.getConstants();
    if (newYear < dateMap[0].year || newYear >= dateMap[0].year + dateMap.length) {
      throw new Error("Resulting date is out of supported range");
    }

    const yearIndex = newYear - dateMap[0].year;

    const daysInMonth = dateMap[yearIndex].days[this.month];
    const newDay = Math.min(this.day, daysInMonth);

    return this.withDateAndTime(newYear, this.month, newDay);
  }

  /**
   * Returns the earliest date supported by the NepaliDate class
   * @returns JavaScript Date object representing the minimum supported date
   */
  public static minimum(): Date {
    const { epoch, utcOffsetMs } = resolveClass(this).getConstants();
    return new Date(epoch + dayShiftMs(utcOffsetMs));
  }

  /**
   * Returns the latest date supported by the NepaliDate class
   * @returns JavaScript Date object representing the maximum supported date
   */
  public static maximum(): Date {
    const { dateMap, epoch, utcOffsetMs } = resolveClass(this).getConstants();
    return new Date(epoch + (dateMap[dateMap.length - 1].daysTillNow - 1) * MS_PER_DAY + dayShiftMs(utcOffsetMs));
  }

  /**
   * Returns the number of days in the current month
   * @returns Number of days in the month
   */
  public daysInMonth(year?: number, month?: number): number {
    if (month !== undefined && (month < 0 || month > 11)) {
      throw new Error("Invalid month index, must be between 0-11");
    }
    const { dateMap } = this.getConstants();
    const yearIndex = (year ?? this.year) - dateMap[0].year;
    if (yearIndex < 0 || yearIndex >= dateMap.length) {
      throw new Error("Year is out of supported range");
    }
    return dateMap[yearIndex].days[month ?? this.month];
  }

  /**
   * Checks if the current year is a leap year in the Nepali calendar
   * @returns true if the year is a leap year, false otherwise
   */
  public isLeapYear(): boolean {
    const { dateMap } = this.getConstants();
    const yearIndex = this.year - dateMap[0].year;
    return dateMap[yearIndex].totalDays >= 366;
  }

  /**
   * Calculates the number of weeks in the current month
   * @returns Number of weeks in the month
   */
  public getWeeksInMonth(): number {
    const firstDay = this.withDate(this.year, this.month, 1);
    const firstDayOfWeek = firstDay.getDay();
    const totalDays = this.daysInMonth();
    return Math.ceil((firstDayOfWeek + totalDays) / 7);
  }

  /**
   * Calculates the difference between two dates in the specified unit.
   * Only the calendar dates count, not the time of day.
   * @param date NepaliDate to compare with
   * @param unit Unit for the difference calculation ('year', 'month', or 'day')
   * @returns Difference value in the specified unit
   */
  public diff(date: NepaliDate, unit: "year" | "month" | "day"): number {
    switch (unit) {
      case "day":
        return this.dayNumber(this) - this.dayNumber(date);

      case "month": {
        const yearDiff = this.year - date.year;
        const monthDiff = this.month - date.month;
        return yearDiff * 12 + monthDiff;
      }

      case "year":
        return this.year - date.year;

      default:
        throw new Error("Invalid unit for diff calculation");
    }
  }

  /**
   * Returns a new NepaliDate representing the start of the current day (00:00:00)
   * @returns A new NepaliDate set to the start of the day
   */
  public startOfDay(): this {
    const result = this.clone();
    const { utcOffsetMs } = this.getConstants();
    const nepalTime = this.timestamp.getTime() + utcOffsetMs;
    const nepalDayStart = Math.floor(nepalTime / 86400000) * 86400000;
    result.timestamp = new Date(nepalDayStart - utcOffsetMs);
    return result;
  }

  /**
   * Returns a new NepaliDate representing the end of the current day (23:59:59.999)
   * @returns A new NepaliDate set to the end of the day
   */
  public endOfDay(): this {
    const result = this.clone();
    const { utcOffsetMs } = this.getConstants();
    const nepalTime = this.timestamp.getTime() + utcOffsetMs;
    const nepalDayStart = Math.floor(nepalTime / 86400000) * 86400000;
    result.timestamp = new Date(nepalDayStart + 86400000 - 1 - utcOffsetMs);
    return result;
  }

  /**
   * Returns a new NepaliDate representing the start of the week containing this date
   * By default, weeks start on Sunday (day 0)
   * @param startOfWeek Day to consider as start of week (0-6, where 0 = Sunday, 1 = Monday, etc.)
   * @returns A new NepaliDate set to the first day of the week
   */
  startOfWeek(startOfWeek = 0): this {
    // Validate startOfWeek parameter
    if (startOfWeek < 0 || startOfWeek > 6 || !Number.isInteger(startOfWeek)) {
      throw new Error("startOfWeek must be an integer between 0 and 6");
    }

    // Get current day of week
    const currentDay = this.getDay();

    // Calculate days to subtract to reach start of week
    // We add 7 before taking modulo to handle negative results
    const daysToSubtract = (currentDay - startOfWeek + 7) % 7;

    // Create a new date at the start of the current day
    const result = this.clone().startOfDay();

    // Subtract the required number of days
    return result.addDays(-daysToSubtract);
  }

  /**
   * Returns a new NepaliDate representing the end of the week containing this date
   * By default, weeks end on Saturday (day 6)
   * @param startOfWeek Day to consider as start of week (0-6, where 0 = Sunday, 1 = Monday, etc.)
   * @returns A new NepaliDate set to the last day of the week
   */
  endOfWeek(startOfWeek = 0): this {
    if (startOfWeek < 0 || startOfWeek > 6 || !Number.isInteger(startOfWeek)) {
      throw new Error("startOfWeek must be an integer between 0 and 6");
    }
    // Get the start of the week
    const weekStart = this.startOfWeek(startOfWeek);

    // End of week is 6 days after start of week
    const result = weekStart.addDays(6);

    // Set time to end of day
    return result.endOfDay();
  }

  /**
   * Returns a new NepaliDate representing the start of the current month (1st day, 00:00:00)
   * @returns A new NepaliDate set to the first day of the month
   */
  public startOfMonth(): this {
    return this.withDate(this.year, this.month, 1).startOfDay();
  }

  /**
   * Returns a new NepaliDate representing the end of the current month (last day)
   * @returns A new NepaliDate set to the last day of the month
   */
  public endOfMonth(): this {
    const daysInMonth = this.daysInMonth();
    return this.withDate(this.year, this.month, daysInMonth).endOfDay();
  }

  /**
   * Returns a new NepaliDate representing the start of the current year (1st Baisakh, 00:00:00)
   * @returns A new NepaliDate set to the first day of the year
   */
  public startOfYear(): this {
    return this.withDate(this.year, 0, 1).startOfDay();
  }

  /**
   * Returns a new NepaliDate representing the end of the current year (last day of Chaitra)
   * @returns A new NepaliDate set to the last day of the year
   */
  public endOfYear(): this {
    const { dateMap } = this.getConstants();
    const yearIndex = this.year - dateMap[0].year;
    const daysInChaitra = dateMap[yearIndex].days[11];
    return this.withDate(this.year, 11, daysInChaitra).endOfDay();
  }

  /**
   * Returns the name of the specified Nepali month
   * @param month Month index (0-11)
   * @param short Whether to return the short form of the month name
   * @returns Month name in Nepali or English
   */
  public static getMonthName(month: number, short = false, nepali = false): string {
    if (month < 0 || month > 11) {
      throw new Error("Invalid month index, must be between 0-11");
    }
    const c = resolveClass(this).getConstants();
    if (nepali) {
      return short ? c.monthShortNp[month] : c.monthNp[month];
    }
    return short ? c.monthShortEn[month] : c.monthEn[month];
  }

  /**
   * Returns the name of the specified day of week
   * @param day Day of week (0-6, where 0 is Sunday)
   * @param short Whether to return the short form of the day name
   * @returns Day name in Nepali or English
   */
  public static getDayName(day: number, short = false, nepali = false): string {
    if (day < 0 || day > 6) {
      throw new Error("Invalid day index, must be between 0-6");
    }

    const c = resolveClass(this).getConstants();
    if (nepali) {
      return short ? c.weekShortNp[day] : c.weekNp[day];
    }
    return short ? c.weekShortEn[day] : c.weekEn[day];
  }

  /**
   * Checks if the specified Nepali date is valid
   * @param year Nepali year to validate
   * @param month Nepali month to validate (0-11)
   * @param day Nepali day to validate
   * @returns true if the date is valid, false otherwise
   */
  public static isValid(year: number, month: number, day: number): boolean {
    return isValidIn(resolveClass(this).getConstants().dateMap, year, month, day);
  }

  /**
   * Checks if the current NepaliDate instance contains a valid date
   * @returns true if the date is valid, false otherwise
   */
  public isValid(): boolean {
    return isValidIn(this.getConstants().dateMap, this.year, this.month, this.day);
  }

  /**
   * Generate calendar days for a given month, including trailing/leading days from adjacent months
   * @param year Nepali year
   * @param month Nepali month (0-11)
   * @returns An object containing the calendar days for the previous month, current month, and next month.
   * The object also includes the remaining days and the day objects for each month,
   * with each day object containing the date and a flag indicating whether it is part of the current month.
   */
  public static getCalendarDays(
    year: number,
    month: number
  ): {
    prevRemainingDays: number;
    prevMonth: { year: number; month: number; days: number[] };
    currentMonth: { year: number; month: number; days: number[] };
    nextMonth: { year: number; month: number; days: number[] };
    remainingDays: number;
  } {
    const cls = resolveClass(this);
    if (!cls.isValid(year, month, 1)) {
      throw new Error("Invalid year or month");
    }

    const { dateMap, epoch } = cls.getConstants();

    const prevMonthMap: { year: number; month: number; days: number[] } = {
      year: 0,
      month: 0,
      days: [],
    };
    const currentMonthMap: { year: number; month: number; days: number[] } = {
      year: 0,
      month: 0,
      days: [],
    };
    const nextMonthMap: { year: number; month: number; days: number[] } = {
      year: 0,
      month: 0,
      days: [],
    };

    const yearIndex = year - dateMap[0].year;

    const firstDayOfWeek = new Date(epoch + daysBeforeMonth(dateMap[yearIndex], month) * MS_PER_DAY).getUTCDay();

    const daysInMonth = dateMap[yearIndex].days[month];

    currentMonthMap.year = year;
    currentMonthMap.month = month;

    let prevMonth = month - 1;
    let prevYear = year;

    let nextMonth = month + 1;
    let nextYear = year;

    if (prevMonth < 0) {
      prevMonth = 11;
      prevYear--;
    }

    if (prevYear >= dateMap[0].year) {
      prevMonthMap.year = prevYear;
      prevMonthMap.month = prevMonth;
    }

    if (prevYear >= dateMap[0].year && firstDayOfWeek > 0) {
      const prevMonthIndex = prevYear - dateMap[0].year;
      const daysInPrevMonth = dateMap[prevMonthIndex].days[prevMonth];

      for (let i = 0; i < firstDayOfWeek; i++) {
        prevMonthMap.days.push(daysInPrevMonth - firstDayOfWeek + i + 1);
      }
    }

    for (let i = 1; i <= daysInMonth; i++) {
      currentMonthMap.days.push(i);
    }

    if (nextMonth > 11) {
      nextMonth = 0;
      nextYear++;
    }

    if (nextYear < dateMap[0].year + dateMap.length) {
      nextMonthMap.year = nextYear;
      nextMonthMap.month = nextMonth;
    }

    const remainingDays = 42 - firstDayOfWeek - currentMonthMap.days.length;

    if (nextYear < dateMap[0].year + dateMap.length && remainingDays > 0) {
      for (let i = 1; i <= remainingDays; i++) {
        nextMonthMap.days.push(i);
      }
    }

    return {
      prevRemainingDays: firstDayOfWeek,
      prevMonth: prevMonthMap,
      currentMonth: currentMonthMap,
      nextMonth: nextMonthMap,
      remainingDays: remainingDays,
    };
  }

  /**
   * Checks if this date comes after the specified date
   * @param date Date to compare with
   * @returns true if this date is after the specified date, false otherwise
   */
  public isAfter(date: NepaliDate): boolean {
    return this.timestamp.getTime() > date.timestamp.getTime();
  }

  /**
   * Checks if this date comes before the specified date
   * @param date Date to compare with
   * @returns true if this date is before the specified date, false otherwise
   */
  public isBefore(date: NepaliDate): boolean {
    return this.timestamp.getTime() < date.timestamp.getTime();
  }

  /**
   * Checks if this date is equal to the specified date
   * @param date Date to compare with
   * @returns true if dates are exactly equal (year, month, day), false otherwise
   */
  public isEqual(date: NepaliDate): boolean {
    return this.year === date.year && this.month === date.month && this.day === date.day;
  }

  /**
   * Checks if this date is the same as the specified date for the given unit
   * @param date Date to compare with
   * @param unit Unit to use for comparison ('year', 'month', or 'day')
   * @returns true if dates are the same for the specified unit, false otherwise
   */
  public isSame(date: NepaliDate, unit: "year" | "month" | "day"): boolean {
    switch (unit) {
      case "year":
        return this.year === date.year;

      case "month":
        return this.year === date.year && this.month === date.month;

      case "day":
        return this.isEqual(date);

      default:
        throw new Error("Invalid unit for comparison");
    }
  }

  /**
   * Returns the start and end dates for a specific quarter in the specified year
   * @param quarter Quarter number (1-4)
   * @param year Nepali year (defaults to current year if not specified)
   * @returns Object containing start and end dates for the specified quarter
   * @throws Error if quarter is not between 1 and 4
   */
  static getQuarter(quarter: number, year?: number): { start: NepaliDate; end: NepaliDate } {
    if (quarter < 1 || quarter > 4 || !Number.isInteger(quarter)) {
      throw new Error("Quarter must be an integer between 1 and 4");
    }

    const cls = resolveClass(this);
    const nepaliYear = year ?? toFields(cls.getConstants(), Date.now()).year;
    const startMonth = (quarter - 1) * 3;

    const start = construct(cls, nepaliYear, startMonth, 1).startOfDay();
    const end = construct(cls, nepaliYear, startMonth + 2, 1).endOfMonth();

    return { start, end };
  }

  /**
   * Returns the quarter number (1-4) for the current date
   * @returns Quarter number (1-4)
   */
  getCurrentQuarter(): number {
    return Math.floor(this.month / 3) + 1;
  }

  /**
   * Returns all quarters for a specified fiscal year
   * @param year Fiscal year (defaults to current fiscal year if not specified)
   * @returns Object containing start and end dates for each quarter of the fiscal year
   */
  static getQuarters(year?: number): {
    Q1: { start: NepaliDate; end: NepaliDate };
    Q2: { start: NepaliDate; end: NepaliDate };
    Q3: { start: NepaliDate; end: NepaliDate };
    Q4: { start: NepaliDate; end: NepaliDate };
  } {
    const cls = resolveClass(this);
    const nepaliYear = year ?? toFields(cls.getConstants(), Date.now()).year;

    return {
      Q1: cls.getQuarter(1, nepaliYear),
      Q2: cls.getQuarter(2, nepaliYear),
      Q3: cls.getQuarter(3, nepaliYear),
      Q4: cls.getQuarter(4, nepaliYear),
    };
  }

  /**
   * Returns the current fiscal year based on the current date
   * Nepali fiscal year starts from Shrawan 1st (month 3, day 1)
   * @returns Current fiscal year
   */
  static getCurrentFiscalYear(): number {
    const { year, month } = toFields(resolveClass(this).getConstants(), Date.now());

    return month < 3 ? year - 1 : year;
  }

  /**
   * Returns the start and end dates for a specific fiscal year quarter
   * @param quarter Fiscal year quarter number (1-4)
   * @param fiscalYear Fiscal year (defaults to current fiscal year if not specified)
   * @returns Object containing start and end dates for the specified fiscal year quarter
   * @throws Error if quarter is not between 1 and 4
   */
  static getFiscalYearQuarter(quarter: number, fiscalYear?: number): { start: NepaliDate; end: NepaliDate } {
    if (quarter < 1 || quarter > 4 || !Number.isInteger(quarter)) {
      throw new Error("Quarter must be an integer between 1 and 4");
    }

    const cls = resolveClass(this);
    const currentFiscalYear = fiscalYear ?? cls.getCurrentFiscalYear();

    let startYear = currentFiscalYear;
    let startMonth = (quarter - 1) * 3 + 3;

    if (quarter === 4) {
      startYear = currentFiscalYear + 1;
      startMonth = 0;
    }

    if (startMonth > 11) {
      startYear++;
      startMonth -= 12;
    }

    let endMonth = startMonth + 2;
    let endYear = startYear;

    if (endMonth > 11) {
      endYear++;
      endMonth -= 12;
    }

    const start = construct(cls, startYear, startMonth, 1).startOfDay();
    const end = construct(cls, endYear, endMonth, 1).endOfMonth();

    return { start, end };
  }

  /**
   * Returns the current fiscal year quarter number (1-4) for the current date
   * @returns Current fiscal year quarter number (1-4)
   */
  getCurrentFiscalYearQuarter(): number {
    const month = this.getMonth();

    if (month >= 3 && month <= 5) return 1;
    if (month >= 6 && month <= 8) return 2;
    if (month >= 9 && month <= 11) return 3;

    return 4;
  }

  /**
   * Returns the start and end dates of the fiscal year quarter that contains this date
   * @returns Object containing start and end dates of the current fiscal year quarter
   */
  getCurrentFiscalYearQuarterDates(): { start: NepaliDate; end: NepaliDate } {
    const currentQuarter = this.getCurrentFiscalYearQuarter();
    // Fiscal quarters match calendar quarters: Q4 is Baisakh to Ashadh of this same BS year.
    const startMonth = currentQuarter === 4 ? 0 : currentQuarter * 3;

    return {
      start: this.withDate(this.year, startMonth, 1).startOfDay(),
      end: this.withDate(this.year, startMonth + 2, 1).endOfMonth(),
    };
  }

  /**
   * Returns all quarters for a specified fiscal year
   * @param fiscalYear Fiscal year (defaults to current fiscal year if not specified)
   * @returns Object containing start and end dates for each quarter of the fiscal year
   */
  static getFiscalYearQuarters(fiscalYear?: number): {
    Q1: { start: NepaliDate; end: NepaliDate };
    Q2: { start: NepaliDate; end: NepaliDate };
    Q3: { start: NepaliDate; end: NepaliDate };
    Q4: { start: NepaliDate; end: NepaliDate };
  } {
    const cls = resolveClass(this);
    const year = fiscalYear ?? cls.getCurrentFiscalYear();

    return {
      Q1: cls.getFiscalYearQuarter(1, year),
      Q2: cls.getFiscalYearQuarter(2, year),
      Q3: cls.getFiscalYearQuarter(3, year),
      Q4: cls.getFiscalYearQuarter(4, year),
    };
  }
}
