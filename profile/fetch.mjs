// Reads public GitHub data with the GraphQL API and saves it to profile/data/github.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'profile/config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set, so nothing was fetched. The cards will use sample data.');
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const login = cfg.username;

const base = await gql(
  `query($login:String!){ user(login:$login){
     name createdAt
     followers{ totalCount }
     pullRequests{ totalCount }
     issues{ totalCount }
     contributionsCollection{
       contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } }
     }
   } }`,
  { login },
);
const u = base.user;

// Repos (owned, not forks), paged, for stars, repo count and language sizes.
let repos = [];
let cursor = null;
let repoCount = 0;
for (let page = 0; page < 5; page++) {
  const d = await gql(
    `query($login:String!,$after:String){ user(login:$login){
       repositories(ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC,first:100,after:$after){
         totalCount pageInfo{ hasNextPage endCursor }
         nodes{ stargazerCount languages(first:10,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } }
       } } }`,
    { login, after: cursor },
  );
  const r = d.user.repositories;
  repoCount = r.totalCount;
  repos = repos.concat(r.nodes);
  if (!r.pageInfo.hasNextPage) break;
  cursor = r.pageInfo.endCursor;
}

const langs = {};
let stars = 0;
for (const r of repos) {
  stars += r.stargazerCount;
  for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size;
}

// Lifetime commits: add up each calendar year since the account was created.
let commits = 0;
const startYear = new Date(u.createdAt).getUTCFullYear();
const thisYear = new Date().getUTCFullYear();
for (let y = startYear; y <= thisYear; y++) {
  const d = await gql(
    `query($login:String!,$from:DateTime!,$to:DateTime!){ user(login:$login){
       contributionsCollection(from:$from,to:$to){ totalCommitContributions } } }`,
    { login, from: `${y}-01-01T00:00:00Z`, to: `${y}-12-31T23:59:59Z` },
  );
  commits += d.user.contributionsCollection.totalCommitContributions;
}

const cal = u.contributionsCollection.contributionCalendar;
const out = {
  login,
  name: u.name,
  fetchedAt: new Date().toISOString(),
  followers: u.followers.totalCount,
  commits,
  prs: u.pullRequests.totalCount,
  issues: u.issues.totalCount,
  stars,
  repos: repoCount,
  languages: Object.entries(langs).map(([name, size]) => ({ name, size })).sort((a, b) => b.size - a.size),
  calendar: {
    total: cal.totalContributions,
    weeks: cal.weeks.map((w) => ({ days: w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount })) })),
  },
};

fs.mkdirSync(path.join(ROOT, 'profile/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'profile/data/github.json'), JSON.stringify(out, null, 2));
console.log(`Saved data for ${login}: ${commits} commits, ${out.prs} PRs, ${out.issues} issues, ${stars} stars, ${repoCount} repos.`);
