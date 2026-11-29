import { z } from 'zod';

const midnight = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const at = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day));
function nth(year: number, month: number, weekday: number, occurrence: number) {
  const date = at(year, month, occurrence > 0 ? 1 : 32);
  if (occurrence < 0) {
    date.setUTCDate(0);
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() - weekday + 7) % 7);
  } else date.setUTCDate(1 + (weekday - date.getUTCDay() + 7) % 7 + (occurrence - 1) * 7);
  return date;
}

/** Gregorian Easter, Meeus/Jones/Butcher computus. */
function easter(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const f = Math.floor((b + 8) / 25);
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - f + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const date = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return at(year, Math.floor(date / 31), date % 31 + 1);
}

const federal = [
  ['new-year', 'New Year’s Day', (y: number) => at(y, 1, 1)],
  ['mlk', 'Birthday of Martin Luther King, Jr.', (y: number) => nth(y, 1, 1, 3)],
  ['washington', 'Washington’s Birthday', (y: number) => nth(y, 2, 1, 3)],
  ['memorial', 'Memorial Day', (y: number) => nth(y, 5, 1, -1)],
  ['juneteenth', 'Juneteenth National Independence Day', (y: number) => at(y, 6, 19)],
  ['independence', 'Independence Day', (y: number) => at(y, 7, 4)],
  ['labor', 'Labor Day', (y: number) => nth(y, 9, 1, 1)],
  ['columbus', 'Columbus Day', (y: number) => nth(y, 10, 1, 2)],
  ['veterans', 'Veterans Day', (y: number) => at(y, 11, 11)],
  ['thanksgiving', 'Thanksgiving Day', (y: number) => nth(y, 11, 4, 4)],
  ['christmas', 'Christmas Day', (y: number) => at(y, 12, 25)],
] as const;

const celebrations = [
  ['valentines', 'Valentine’s Day', (y: number) => at(y, 2, 14)],
  ['mothers', 'Mother’s Day', (y: number) => nth(y, 5, 0, 2)],
  ['fathers', 'Father’s Day', (y: number) => nth(y, 6, 0, 3)],
  ['easter', 'Easter', easter],
  ['halloween', 'Halloween', (y: number) => at(y, 10, 31)],
  ['christmas-eve', 'Christmas Eve', (y: number) => at(y, 12, 24)],
  ['new-years-eve', 'New Year’s Eve', (y: number) => at(y, 12, 31)],
] as const;

export const hospitalityOccasions = [
  { id: 'cocktail', title: 'World Cocktail Day', date: (y: number) => at(y, 5, 13) },
  { id: 'tourism', title: 'World Tourism Day', date: (y: number) => at(y, 9, 27) },
  { id: 'coffee', title: 'International Coffee Day', date: (y: number) => at(y, 10, 1) },
  { id: 'world-food', title: 'World Food Day', date: (y: number) => at(y, 10, 16) },
  { id: 'beaujolais', title: 'Beaujolais Nouveau Day', date: (y: number) => nth(y, 11, 4, 3) },
] as const;

export type HospitalityOccasion = (typeof hospitalityOccasions)[number]['id'];
export const hospitalityOptions = z.array(z.enum(hospitalityOccasions.map(({ id }) => id)))
  .max(hospitalityOccasions.length).refine((ids) => new Set(ids).size === ids.length);
export type OccasionCategory = 'federal' | 'celebration' | 'hospitality';
export interface MarketingOccasion {
  id: string;
  day: string;
  title: string;
  category: OccasionCategory;
  observed?: true;
}

export function addCalendarDays(day: string, count: number) {
  const date = midnight(day);
  date.setUTCDate(date.getUTCDate() + count);
  return iso(date);
}

/** Use Pacific civil dates at the boundary and UTC arithmetic for recurring all-day rules. */
export function marketingOccasions(from: string, through: string, enabled: readonly HospitalityOccasion[] = []): MarketingOccasion[] {
  const entries: MarketingOccasion[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(through.slice(0, 4)) + 1; year++) {
    for (const [id, title, dateIn] of federal) {
      if (id === 'juneteenth' && year < 2021 || id === 'mlk' && year < 1986) continue;
      const date = dateIn(year);
      const day = iso(date);
      entries.push({ id, title, day, category: 'federal' });
      if (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
        entries.push({ id, title, day: addCalendarDays(day, date.getUTCDay() === 0 ? 1 : -1), category: 'federal', observed: true });
      }
    }
    for (const [id, title, dateIn] of celebrations) entries.push({ id, title, day: iso(dateIn(year)), category: 'celebration' });
    for (const { id, title, date } of hospitalityOccasions) {
      if (enabled.includes(id)) entries.push({ id, title, day: iso(date(year)), category: 'hospitality' });
    }
  }
  return entries.filter(({ day }) => day >= from && day <= through)
    .sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}
