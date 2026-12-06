import { assert } from "./auth";
export const today = () => new Date().toISOString().slice(0, 10);
export function validateDates(start: string, end: string) {
  for (const date of [start, end])
    assert(
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date,
      "Use a valid calendar date.",
    );
  assert(start >= today(), "Start date must be today or later (UTC).");
  assert(end >= start, "Return date must be on or after the start date.");
  assert(
    (Date.parse(end) - Date.parse(start)) / 86400000 <= 90,
    "Loans can last at most 90 days.",
  );
}
export const overlaps = (a: string, b: string, c: string, d: string) =>
  a <= d && c <= b;
