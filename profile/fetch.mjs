import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(join(root, 'profile/config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set — skipping fetch. Cards will use labelled sample data.');
  process.exit(0);
}

const query = `
query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
    contributionsCollection {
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
}`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `${config.username}-profile-cards`,
  },
  body: JSON.stringify({ query, variables: { login: config.username } }),
});

if (!response.ok) throw new Error(`GitHub GraphQL failed: ${response.status} ${await response.text()}`);
const payload = await response.json();
if (payload.errors?.length) throw new Error(`GitHub GraphQL errors: ${JSON.stringify(payload.errors)}`);

const user = payload.data.user;
const calendar = user.contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((week) => week.contributionDays);
const levelMap = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

function streaks(list) {
  let longest = { length: 0, start: null, end: null };
  let run = { length: 0, start: null, end: null };
  for (const day of list) {
    if (day.count > 0) {
      if (!run.length) run.start = day.date;
      run.length += 1;
      run.end = day.date;
      if (run.length > longest.length) longest = { ...run };
    } else {
      run = { length: 0, start: null, end: null };
    }
  }
  // Current streak: count back from today, allowing today to still be empty.
  let i = list.length - 1;
  if (i >= 0 && list[i].count === 0) i -= 1;
  let current = { length: 0, start: null, end: null };
  while (i >= 0 && list[i].count > 0) {
    current.length += 1;
    current.start = list[i].date;
    if (!current.end) current.end = list[i].date;
    i -= 1;
  }
  return { current, longest };
}

const languageTotals = new Map();
let stars = 0;
for (const repo of user.repositories.nodes) {
  stars += repo.stargazerCount || 0;
  for (const edge of repo.languages?.edges || []) {
    const prev = languageTotals.get(edge.node.name) || { name: edge.node.name, color: edge.node.color, size: 0 };
    prev.size += edge.size;
    languageTotals.set(edge.node.name, prev);
  }
}
const totalLanguageSize = [...languageTotals.values()].reduce((sum, item) => sum + item.size, 0) || 1;
const languages = [...languageTotals.values()]
  .sort((a, b) => b.size - a.size)
  .slice(0, 6)
  .map((item) => ({ name: item.name, color: item.color, percent: (item.size / totalLanguageSize) * 100 }));

const normalizedDays = days.map((day) => ({
  date: day.date,
  count: day.contributionCount,
  level: levelMap[day.contributionLevel] ?? 0,
}));

const data = {
  sample: false,
  fetchedAt: new Date().toISOString(),
  stats: {
    commits: user.contributionsCollection.totalCommitContributions,
    pullRequests: user.contributionsCollection.totalPullRequestContributions,
    issues: user.contributionsCollection.totalIssueContributions,
    stars,
    repos: user.repositories.totalCount,
    followers: user.followers.totalCount,
  },
  languages,
  calendar: { total: calendar.totalContributions, days: normalizedDays },
  streaks: streaks(normalizedDays),
};

await mkdir(join(root, 'profile/data'), { recursive: true });
await writeFile(join(root, 'profile/data/github.json'), `${JSON.stringify(data, null, 2)}\n`);
console.log(`Fetched GitHub data for ${config.username}: ${data.calendar.total} contributions.`);
