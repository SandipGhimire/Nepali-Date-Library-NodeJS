// Loads the package by name through its "exports" map, as an ES module. Needs Node 14 or newer.
import assert from "assert";
import Default, { NepaliDate, ADtoBS, BStoAD } from "nepali-date-library";

assert.strictEqual(Default, NepaliDate);
assert.strictEqual(new NepaliDate(2081, 5, 29).format("YYYY-MM-DD"), "2081-06-29");
assert.strictEqual(ADtoBS("2024-10-15"), "2081-06-29");
assert.strictEqual(BStoAD("2081-06-29"), "2024-10-15");

console.log(`ES module smoke test passed on Node ${process.version}`);
