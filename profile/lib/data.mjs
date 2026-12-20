import { readFile } from 'node:fs/promises';

const DAY_MS = 86_400_000;
const DATA_URL = new URL('../data/github.json', import.meta.url);

export function utcDate(value = new Date()) {
  return new Date(value).toISOString().slice(0, 10);
}

export function addDays(date, offset) {
  return utcDate(new Date(`${date}T00:00:00.000Z`).getTime() + offset * DAY_MS);
}

export function contributionPeriod(today = utcDate()) {
  return { from: addDays(today, -364), to: today };
}

const emptyStreak = () => ({ length: 0, start: null, end: null });

/**
 * Streaks are consecutive UTC calendar dates in the supplied window.
 * A contribution yesterday keeps the current streak alive until today ends.
 * Missing days break a streak; ties for longest select the most recent run.
 */
export function computeStreaks(days, today = utcDate()) {
  const counts = new Map();
  for (const day of days) {
    if (day.date <= today) counts.set(day.date, Math.max(0, Number(day.count) || 0));
  }
  const ordered = [...counts].sort(([a], [b]) => a.localeCompare(b));
  let longest = emptyStreak();
  let run = emptyStreak();
  for (const [date, count] of ordered) {
    if (count <= 0) {
      run = emptyStreak();
      continue;
    }
    run = run.end && addDays(run.end, 1) === date
      ? { length: run.length + 1, start: run.start, end: date }
      : { length: 1, start: date, end: date };
    if (run.length >= longest.length) longest = { ...run };
  }

  let end = today;
  if (!(counts.get(end) > 0)) end = addDays(today, -1);
  let current = emptyStreak();
  if (counts.get(end) > 0) {
    let start = end;
    let length = 1;
    while (counts.get(addDays(start, -1)) > 0) {
      start = addDays(start, -1);
      length += 1;
    }
    current = { length, start, end };
  }
  return { current, longest };
}

export function sampleData(username = 'USERNAME', today = utcDate()) {
  const period = contributionPeriod(today);
  let state = 19790517;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const calendar = Array.from({ length: 365 }, (_, index) => {
    const value = random();
    const forcedStreak = (index >= 218 && index <= 251) || index >= 356;
    const boundary = [217, 252, 355].includes(index);
    const count = boundary ? 0 : forcedStreak || value > 0.34 ? 1 + Math.floor(random() * 11) : 0;
    return {
      date: addDays(period.from, index),
      count,
      level: count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 8 ? 3 : 4,
    };
  });
  const totalContributions = calendar.reduce((sum, day) => sum + day.count, 0);
  return {
    schemaVersion: 1,
    username,
    sample: true,
    fetchedAt: null,
    period,
    stats: {
      commits: Math.floor(totalContributions * 0.74),
      prs: Math.floor(totalContributions * 0.065),
      issues: Math.floor(totalContributions * 0.035),
      stars: 128,
      repos: 24,
      followers: 64,
    },
    calendar,
    languages: [
      { name: 'TypeScript', color: '#3178C6', size: 460_000 },
      { name: 'JavaScript', color: '#F1E05A', size: 250_000 },
      { name: 'CSS', color: '#663399', size: 140_000 },
      { name: 'Python', color: '#3572A5', size: 90_000 },
      { name: 'HTML', color: '#E34C26', size: 60_000 },
    ],
    streaks: computeStreaks(calendar, today),
    totalContributions,
    scope: {
      contributions: 'Displayed trailing 365 UTC dates; generated demonstration data.',
      repositories: 'Owned public repositories, excluding forks.',
      languages: 'Language bytes across those repositories.',
    },
  };
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && utcDate(`${value}T00:00:00Z`) === value;
}

function validCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function validateData(data, username) {
  if (data?.schemaVersion !== 1 || data.sample !== false) return false;
  if (typeof username !== 'string' || typeof data.username !== 'string'
    || data.username.toLowerCase() !== username.toLowerCase()) return false;
  if (!validDate(data.period?.from) || !validDate(data.period?.to) || data.period.from > data.period.to) return false;
  if (addDays(data.period.from, 364) !== data.period.to) return false;
  if (!Number.isFinite(Date.parse(data.fetchedAt))) return false;
  if (!['commits', 'prs', 'issues', 'stars', 'repos', 'followers'].every(key => validCount(data.stats?.[key]))) return false;
  if (!Array.isArray(data.calendar) || data.calendar.length !== 365) return false;
  if (!data.calendar.every(day => validDate(day.date) && day.date >= data.period.from && day.date <= data.period.to
    && validCount(day.count) && Number.isInteger(day.level) && day.level >= 0 && day.level <= 4)) return false;
  if (new Set(data.calendar.map(day => day.date)).size !== data.calendar.length) return false;
  if (!validCount(data.totalContributions)
    || data.calendar.reduce((sum, day) => sum + day.count, 0) !== data.totalContributions) return false;
  if (!Array.isArray(data.languages) || !data.languages.every(language => typeof language.name === 'string'
    && language.name.length > 0 && validCount(language.size)
    && (language.color === null || /^#[0-9a-f]{6}$/i.test(language.color)))) return false;
  return true;
}

export async function loadData(config) {
  try {
    const data = JSON.parse(await readFile(DATA_URL, 'utf8'));
    if (!validateData(data, config.username)) {
      console.warn('Cached GitHub data is invalid or belongs to another username; rendering labeled sample data.');
      return sampleData(config.username);
    }
    // Streaks correspond to the snapshot date, rather than silently changing old data.
    return { ...data, streaks: computeStreaks(data.calendar, data.period.to) };
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.warn('Could not read cached GitHub data; rendering labeled sample data.');
    }
    return sampleData(config.username);
  }
}
