import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { normalizeConfig, snapshotKey } from '../../scripts/config.mjs';

export interface Repo {
  owner: string;
  name: string;
  description: string;
  url: string;
  createdAt: string;
  pushedAt: string;
  archived: boolean;
  archivedAt: string | null;
  archivedAtIsEstimate: boolean;
  stars: number;
  language: string | null;
  topics: string[];
  fork: boolean;
}

export interface Logo {
  file: string;
  width: number;
  height: number;
  /** The background the picture brings along, if it has a plain one. */
  plate: string | null;
  opaque: boolean;
  /** Nearly white on transparent, so it needs a dark plate. */
  pale: boolean;
}

export interface Owner {
  login: string;
  label: string;
  logo: Logo | undefined;
}

const json = async (path: string) => JSON.parse(await readFile(join(process.cwd(), path), 'utf8'));

export async function loadSite() {
  const config = normalizeConfig(await json('still-alive.config.json'));
  const data: { key: string; generatedAt: string; repos: Repo[]; logos: Record<string, Logo> } = await json(
    'src/data/repos.json',
  ).catch(() => {
    throw new Error('src/data/repos.json is missing. Run "npm run fetch" first.');
  });
  if (data.key !== snapshotKey(config) || !data.logos) {
    throw new Error('src/data/repos.json was made for other settings. Run "npm run fetch" again.');
  }
  const owners: Owner[] = config.owners.map((o) => ({ ...o, logo: data.logos[o.login] }));
  return { ...config, ...data, owners };
}

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY));

/** 1 for a push within a week, falling to 0 at a year. Logarithmic: the first weeks matter most. */
export function freshness(pushedAt: string, now: string) {
  const days = Math.max(7, daysBetween(pushedAt, now));
  return Math.max(0, 1 - Math.log(days / 7) / Math.log(365 / 7));
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export function duration(days: number) {
  if (days < 1) return 'less than a day';
  if (days < 60) return plural(days, 'day');
  const months = Math.round(days / 30.44);
  if (months < 24) return plural(months, 'month');
  return plural(Math.round((days / 365.25) * 10) / 10, 'year');
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });
  return (iso: string) => formatter.format(new Date(iso));
};
export const longDate = format({ day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = format({ day: 'numeric', month: 'short', year: 'numeric' });
export const monthYear = format({ month: 'short', year: 'numeric' });
export const monthName = format({ month: 'long' });
const shortMonth = format({ month: 'short' });
export const yearOf = (iso: string) => Number(iso.slice(0, 4));

/** "2019 - 2026", or the months when it began and ended within one year. */
export function span(from: string, to: string) {
  const year = yearOf(to);
  if (yearOf(from) !== year) return `${yearOf(from)} - ${year}`;
  const [first, last] = [shortMonth(from), shortMonth(to)];
  return first === last ? `${first} ${year}` : `${first} - ${last} ${year}`;
}

/** The card already says it is archived, so a leading "[Archived]" only repeats it. */
export const epitaph = (text: string) => text.replace(/^\s*[[(]archived[\])]\s*/i, '');
