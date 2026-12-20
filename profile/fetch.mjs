import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { computeStreaks, contributionPeriod, utcDate, validateData } from './lib/data.mjs';

const PROFILE_QUERY = `
  query Profile($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login
      followers { totalCount }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { date contributionCount contributionLevel }
          }
        }
      }
    }
  }
`;

const REPOSITORIES_QUERY = `
  query Repositories($login: String!, $after: String) {
    user(login: $login) {
      repositories(
        first: 50, after: $after, ownerAffiliations: [OWNER],
        visibility: PUBLIC, isFork: false, orderBy: {field: NAME, direction: ASC}
      ) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          stargazerCount
          languages(first: 100, orderBy: {field: SIZE, direction: DESC}) {
            edges { size node { name color } }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    }
  }
`;

const LANGUAGES_QUERY = `
  query MoreLanguages($id: ID!, $after: String!) {
    node(id: $id) {
      ... on Repository {
        languages(first: 100, after: $after, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name color } }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;

const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

async function graphql(query, variables, { token, fetchImpl }) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetchImpl('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'profile-svg-cards',
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status >= 500 && attempt < 2) {
      await new Promise(done => setTimeout(done, 500 * (attempt + 1)));
      continue;
    }
    if (!response.ok) {
      throw new Error(`GitHub GraphQL returned HTTP ${response.status}. Check token permissions and rate limits.`);
    }
    const result = await response.json();
    if (result.errors?.length) {
      // Do not print headers, tokens, or complete API responses.
      const kinds = [...new Set(result.errors.map(error => error.type || 'QUERY_ERROR'))].join(', ');
      throw new Error(`GitHub GraphQL could not complete the query (${kinds}). No data was overwritten.`);
    }
    if (!result.data) throw new Error('GitHub GraphQL returned no data.');
    return result.data;
  }
  throw new Error('GitHub GraphQL is temporarily unavailable.');
}

function nextCursor(connection, previous) {
  if (!connection?.pageInfo) throw new Error('GitHub returned an incomplete pagination response.');
  if (!connection.pageInfo.hasNextPage) return null;
  const cursor = connection.pageInfo.endCursor;
  if (!cursor || cursor === previous) throw new Error('GitHub returned an invalid pagination cursor.');
  return cursor;
}

export async function fetchGithubData(config, { token, fetchImpl = fetch, now = new Date() } = {}) {
  if (!token) throw new Error('GITHUB_TOKEN is required when fetching live GitHub data.');
  const today = utcDate(now);
  const period = contributionPeriod(today);
  const client = { token, fetchImpl };
  const result = await graphql(PROFILE_QUERY, {
    login: config.username,
    from: `${period.from}T00:00:00Z`,
    to: new Date(now).toISOString(),
  }, client);
  if (!result.user) throw new Error(`GitHub user ${config.username} was not found.`);

  const languages = new Map();
  const repositories = new Set();
  let stars = 0;
  let repositoryCursor = null;
  do {
    const page = await graphql(REPOSITORIES_QUERY, { login: config.username, after: repositoryCursor }, client);
    const connection = page.user?.repositories;
    if (!Array.isArray(connection?.nodes)) throw new Error('GitHub returned an incomplete repository response.');
    for (const repository of connection.nodes) {
      if (!repository || repositories.has(repository.id)) continue;
      repositories.add(repository.id);
      stars += repository.stargazerCount;
      let languagePage = repository.languages;
      let languageCursor = null;
      do {
        if (!Array.isArray(languagePage?.edges)) throw new Error('GitHub returned an incomplete language response.');
        for (const edge of languagePage.edges) {
          const existing = languages.get(edge.node.name) || { name: edge.node.name, color: edge.node.color, size: 0 };
          existing.size += edge.size;
          languages.set(existing.name, existing);
        }
        languageCursor = nextCursor(languagePage, languageCursor);
        if (languageCursor) {
          const more = await graphql(LANGUAGES_QUERY, { id: repository.id, after: languageCursor }, client);
          languagePage = more.node?.languages;
        }
      } while (languageCursor);
    }
    repositoryCursor = nextCursor(connection, repositoryCursor);
  } while (repositoryCursor);

  const contributions = result.user.contributionsCollection;
  const calendar = contributions.contributionCalendar.weeks
    .flatMap(week => week.contributionDays)
    .filter(day => day.date >= period.from && day.date <= period.to)
    .map(day => ({
      date: day.date,
      count: day.contributionCount,
      level: LEVELS[day.contributionLevel],
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const data = {
    schemaVersion: 1,
    username: result.user.login,
    sample: false,
    fetchedAt: new Date(now).toISOString(),
    period,
    stats: {
      commits: contributions.totalCommitContributions,
      prs: contributions.totalPullRequestContributions,
      issues: contributions.totalIssueContributions,
      stars,
      repos: repositories.size,
      followers: result.user.followers.totalCount,
    },
    calendar,
    languages: [...languages.values()].filter(language => language.size > 0)
      .sort((a, b) => b.size - a.size || a.name.localeCompare(b.name)),
    streaks: computeStreaks(calendar, today),
    totalContributions: calendar.reduce((sum, day) => sum + day.count, 0),
    scope: {
      contributions: 'GitHub contribution totals for the displayed trailing 365 UTC dates. The calendar can include anonymous private activity when the user publishes it.',
      repositories: 'Owned public repositories, excluding forks. Stars and repo counts are current totals.',
      languages: 'Language bytes summed across all owned public nonfork repositories, including archived repositories.',
    },
  };
  if (!validateData(data, config.username)) throw new Error('Fetched GitHub data failed validation. No data was overwritten.');
  return data;
}

export async function main() {
  if (!process.env.GITHUB_TOKEN) {
    console.log('No GITHUB_TOKEN found. Skipping GitHub fetch; rendering uses cached data or labeled sample data.');
    return;
  }
  const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
  if (!config.username || /^(USERNAME|\[USERNAME\])$/i.test(config.username)) {
    console.log('Set your username in profile/config.json to fetch live data. Rendering will use labeled sample data.');
    return;
  }
  const data = await fetchGithubData(config, { token: process.env.GITHUB_TOKEN });
  const destination = fileURLToPath(new URL('./data/github.json', import.meta.url));
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(`${destination}.tmp`, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(`${destination}.tmp`, destination);
  console.log(`Fetched ${data.calendar.length} contribution days and ${data.stats.repos} public nonfork repositories for ${data.username}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(`Profile fetch failed: ${error.message}`);
    process.exitCode = 1;
  });
}
