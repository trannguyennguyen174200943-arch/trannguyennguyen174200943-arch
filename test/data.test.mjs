import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  addDays,
  computeStreaks,
  contributionPeriod,
  sampleData,
  utcDate,
  validateData,
} from '../profile/lib/data.mjs';
import { fetchGithubData } from '../profile/fetch.mjs';

const TODAY = '2026-12-21';
const NOW = new Date(`${TODAY}T12:34:56Z`);
const DONE = { hasNextPage: false, endCursor: null };
const ROOT = fileURLToPath(new URL('..', import.meta.url));

const language = (name, size, color = '#123456') => ({ size, node: { name, color } });
const calendar = () => sampleData('example', TODAY).calendar.map(day => ({
  date: day.date,
  contributionCount: day.count,
  contributionLevel: ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'][day.level],
}));

function profile(days = calendar()) {
  return {
    user: {
      login: 'example',
      followers: { totalCount: 3 },
      contributionsCollection: {
        totalCommitContributions: 127,
        totalPullRequestContributions: 11,
        totalIssueContributions: 7,
        contributionCalendar: {
          totalContributions: days.reduce((sum, day) => sum + day.contributionCount, 0),
          weeks: [{ contributionDays: days }],
        },
      },
    },
  };
}

function responseQueue(responses, observed = []) {
  return async (url, options) => {
    observed.push({ url, ...JSON.parse(options.body) });
    assert.ok(responses.length > 0, 'No unexpected API requests');
    return { ok: true, status: 200, json: async () => ({ data: responses.shift() }) };
  };
}

function validSnapshot() {
  return {
    ...sampleData('example', TODAY),
    sample: false,
    fetchedAt: NOW.toISOString(),
  };
}

test('date helpers use UTC and cover exactly 365 inclusive dates across leap years', () => {
  assert.equal(utcDate('2026-12-21T01:00:00+07:00'), '2026-12-20');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2024-02-29', 1), '2024-03-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  for (const today of [TODAY, '2024-03-01', '2024-02-29', '2025-02-28']) {
    const period = contributionPeriod(today);
    assert.equal(period.to, today);
    assert.equal((Date.parse(period.to) - Date.parse(period.from)) / 86_400_000 + 1, 365);
  }
});

test('current streak allows today to be unfinished and expires after a missed whole day', () => {
  const days = [
    { date: '2026-12-17', count: 1 }, { date: '2026-12-18', count: 1 },
    { date: '2026-12-19', count: 0 }, { date: '2026-12-20', count: 1 },
    { date: '2026-12-21', count: 0 },
  ];
  assert.deepEqual(computeStreaks(days, TODAY), {
    current: { length: 1, start: '2026-12-20', end: '2026-12-20' },
    longest: { length: 2, start: '2026-12-17', end: '2026-12-18' },
  });
  assert.equal(computeStreaks(days, '2026-12-22').current.length, 0);
});

test('streaks handle missing days, unordered input, equal runs, and future entries', () => {
  const days = [
    { date: '2026-12-22', count: 10 },
    { date: '2026-12-20', count: 1 },
    { date: '2026-12-17', count: 1 },
    { date: '2026-12-21', count: 1 },
    { date: '2026-12-18', count: 1 },
  ];
  assert.deepEqual(computeStreaks(days, TODAY), {
    current: { length: 2, start: '2026-12-20', end: '2026-12-21' },
    longest: { length: 2, start: '2026-12-20', end: '2026-12-21' },
  });
  assert.deepEqual(computeStreaks([], TODAY), {
    current: { length: 0, start: null, end: null },
    longest: { length: 0, start: null, end: null },
  });
});

test('sample data remains visibly identified and deterministic for a particular date', () => {
  const sample = sampleData('USERNAME', TODAY);
  assert.equal(sample.sample, true);
  assert.equal(sample.fetchedAt, null);
  assert.equal(sample.calendar.length, 365);
  assert.equal(sample.calendar[0].date, '2025-12-22');
  assert.equal(sample.calendar.at(-1).date, TODAY);
  assert.equal(sample.streaks.current.length, 9);
  assert.equal(sample.streaks.longest.length, 34);
  assert.equal(sample.totalContributions, sample.calendar.reduce((sum, day) => sum + day.count, 0));
  assert.deepEqual(sampleData('USERNAME', TODAY), sample);
  assert.equal(validateData(sample, 'USERNAME'), false, 'Sample data cannot masquerade as a live cache');
});

test('cache validation rejects incomplete calendars, invalid totals, and another account', () => {
  const data = validSnapshot();
  assert.equal(validateData(data, 'EXAMPLE'), true);
  assert.equal(validateData(data, 'someone-else'), false);
  assert.equal(validateData(data, undefined), false);
  assert.equal(validateData({ ...data, calendar: data.calendar.slice(1) }, 'example'), false);
  assert.equal(validateData({ ...data, period: { ...data.period, from: '2025-12-21' } }, 'example'), false);
  assert.equal(validateData({ ...data, totalContributions: data.totalContributions + 1 }, 'example'), false);
  assert.equal(validateData({ ...data, stats: { ...data.stats, commits: -1 } }, 'example'), false);
  assert.equal(validateData({ ...data, languages: [{ name: 'CSS', color: 'red', size: 5 }] }, 'example'), false);
  const duplicate = structuredClone(data);
  duplicate.calendar[0] = duplicate.calendar[1];
  assert.equal(validateData(duplicate, 'example'), false);
  const invalidDate = structuredClone(data);
  invalidDate.calendar[0].date = '2026-02-30';
  assert.equal(validateData(invalidDate, 'example'), false);
});

test('fetch sums every repository and every language page without double counting repositories', async () => {
  const observations = [];
  const responses = [
    profile(),
    {
      user: { repositories: {
        pageInfo: { hasNextPage: true, endCursor: 'repo-next' },
        nodes: [{
          id: 'one', stargazerCount: 3,
          languages: { edges: [language('JavaScript', 10)], pageInfo: { hasNextPage: true, endCursor: 'lang-next' } },
        }],
      } },
    },
    { node: { languages: { edges: [language('CSS', 4, null)], pageInfo: DONE } } },
    {
      user: { repositories: {
        pageInfo: DONE,
        nodes: [
          { id: 'one', stargazerCount: 3, languages: { edges: [language('JavaScript', 10)], pageInfo: DONE } },
          { id: 'two', stargazerCount: 5, languages: { edges: [language('JavaScript', 20)], pageInfo: DONE } },
          { id: 'empty', stargazerCount: 0, languages: { edges: [], pageInfo: DONE } },
        ],
      } },
    },
  ];
  const data = await fetchGithubData({ username: 'example' }, {
    token: 'fake-test-token', now: NOW, fetchImpl: responseQueue(responses, observations),
  });
  assert.equal(responses.length, 0);
  assert.deepEqual(observations[0].variables, {
    login: 'example', from: '2025-12-22T00:00:00Z', to: NOW.toISOString(),
  });
  assert.equal(observations[2].variables.after, 'lang-next');
  assert.equal(observations[3].variables.after, 'repo-next');
  assert.match(observations[1].query, /ownerAffiliations:\s*\[OWNER\]/);
  assert.match(observations[1].query, /visibility:\s*PUBLIC/);
  assert.match(observations[1].query, /isFork:\s*false/);
  assert.equal(data.sample, false);
  assert.deepEqual(data.stats, { commits: 127, prs: 11, issues: 7, stars: 8, repos: 3, followers: 3 });
  assert.deepEqual(data.languages, [
    { name: 'JavaScript', color: '#123456', size: 30 },
    { name: 'CSS', color: null, size: 4 },
  ]);
  assert.equal(data.totalContributions, data.calendar.reduce((sum, day) => sum + day.count, 0));
  assert.equal(validateData(data, 'example'), true);
});

test('fetch trims API week padding and derives contributions only from the displayed date window', async () => {
  const days = calendar();
  days.unshift({ date: '2025-12-21', contributionCount: 100, contributionLevel: 'FOURTH_QUARTILE' });
  days.push({ date: '2026-12-22', contributionCount: 100, contributionLevel: 'FOURTH_QUARTILE' });
  const data = await fetchGithubData({ username: 'example' }, {
    token: 'fake-test-token', now: NOW,
    fetchImpl: responseQueue([profile(days), { user: { repositories: { nodes: [], pageInfo: DONE } } }]),
  });
  assert.equal(data.calendar.length, 365);
  assert.equal(data.totalContributions, sampleData('example', TODAY).totalContributions);
  assert.equal(data.stats.repos, 0);
  assert.equal(data.stats.stars, 0);
  assert.deepEqual(data.languages, []);
});

test('fetch rejects incomplete real data instead of presenting missing days as zero', async () => {
  await assert.rejects(fetchGithubData({ username: 'example' }, {
    token: 'fake-test-token', now: NOW,
    fetchImpl: responseQueue([profile(calendar().slice(1)), { user: { repositories: { nodes: [], pageInfo: DONE } } }]),
  }), /failed validation/);
});

test('fetch fails safely on API errors and prevents broken pagination loops', async () => {
  await assert.rejects(fetchGithubData({ username: 'example' }, {}), /GITHUB_TOKEN/);
  await assert.rejects(fetchGithubData({ username: 'example' }, {
    token: 'fake',
    fetchImpl: async () => ({
      ok: true, status: 200,
      json: async () => ({ errors: [{ type: 'FORBIDDEN', message: 'Sensitive details must not be logged' }] }),
    }),
  }), error => error.message.includes('FORBIDDEN') && !error.message.includes('Sensitive details'));
  await assert.rejects(fetchGithubData({ username: 'example' }, {
    token: 'fake',
    fetchImpl: async () => ({ ok: false, status: 401 }),
  }), /HTTP 401/);
  await assert.rejects(fetchGithubData({ username: 'example' }, {
    token: 'fake', now: NOW,
    fetchImpl: responseQueue([
      profile(),
      { user: { repositories: { nodes: [], pageInfo: { hasNextPage: true, endCursor: null } } } },
    ]),
  }), /invalid pagination cursor/);
});

test('no-token fetch exits successfully and explains the sample fallback', () => {
  const result = spawnSync(process.execPath, ['profile/fetch.mjs'], {
    cwd: ROOT,
    env: { ...process.env, GITHUB_TOKEN: '' },
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No GITHUB_TOKEN found/);
  assert.match(result.stdout, /labeled sample data/);
});

test('installed sharp version supports the workflow Node 22 runtime', async () => {
  const sharp = JSON.parse(await readFile(new URL('../node_modules/sharp/package.json', import.meta.url), 'utf8'));
  // This fixture checks the actual pinned package, not a presumed compatibility range.
  assert.equal(sharp.engines.node, '>=20.9.0');
  const workflow = await readFile(new URL('../.github/workflows/profile-cards.yml', import.meta.url), 'utf8');
  assert.match(workflow, /node-version:\s*"22"/);
});
