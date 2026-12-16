import { mkdir, readFile, writeFile } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('Set GITHUB_TOKEN to refresh profile data.');
  process.exit(0);
}

const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url)));
const username = config.username;
const excluded = new Set(config.excludedOrganizations.map(normalize));
const profileRepo = `${username}/${username}`.toLowerCase();
const featured = Object.keys(config.featuredProjects);
const excludedProjects = new Set(config.excludedProjects.map(name => name.toLowerCase()));
const apiBase = 'https://api.github.com';

function normalize(value) {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function request(path, options = {}, allowedStatuses = []) {
  const response = await fetch(new URL(path, apiBase), {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    signal: AbortSignal.timeout(30_000)
  });
  if (allowedStatuses.includes(response.status)) return null;
  if (!response.ok) {
    throw new Error(`GitHub ${path}: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function pages(path) {
  const items = [];
  for (let page = 1; ; page++) {
    const separator = path.includes('?') ? '&' : '?';
    const batch = await request(`${path}${separator}per_page=100&page=${page}`);
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

function includeRepo(name) {
  return name.toLowerCase() !== profileRepo && !excluded.has(normalize(name.split('/')[0]));
}

function includeProject(name) {
  return includeRepo(name) && !excludedProjects.has(name.toLowerCase());
}

async function publicCalendar() {
  // Fetch as a signed-out visitor so an authenticated token cannot widen visibility.
  const response = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
    headers: { 'Accept-Language': 'en-US' },
    signal: AbortSignal.timeout(30_000)
  });
  if (!response.ok) throw new Error(`GitHub public contribution graph: ${response.status}`);
  const html = await response.text();
  const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  const readCount = text => text === 'No' ? 0 : Number(text.replaceAll(',', ''));
  const counts = new Map([...html.matchAll(
    /<tool-tip\b[^>]*\bfor="(contribution-day-component-[^"]+)"[^>]*>\s*(No|[0-9,]+) contributions? on /g
  )].map(([, id, count]) => [id, readCount(count)]));
  const weeks = [];
  const dates = new Set();
  let totalContributions = 0;
  for (const [tag] of html.matchAll(/<td\b[^>]*\bclass="[^"]*\bContributionCalendar-day\b[^"]*"[^>]*>/g)) {
    const date = tag.match(/\bdata-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
    const id = tag.match(/\bid="(contribution-day-component-[^"]+)"/)?.[1];
    const week = tag.match(/\bdata-ix="(\d+)"/)?.[1];
    const level = tag.match(/\bdata-level="([0-4])"/)?.[1];
    const contributionCount = counts.get(id);
    if (!date || !week || level === undefined || !Number.isSafeInteger(contributionCount) || dates.has(date)) {
      throw new Error('Unexpected day in GitHub public contribution graph.');
    }
    dates.add(date);
    totalContributions += contributionCount;
    weeks[Number(week)] ??= { contributionDays: [] };
    weeks[Number(week)].contributionDays.push({ date, contributionCount, contributionLevel: levels[Number(level)] });
  }
  const total = html.match(/id="js-contribution-activity-description"[^>]*>\s*([0-9,]+)\s+contributions?/);
  if (dates.size < 365 || !total || readCount(total[1]) !== totalContributions) {
    throw new Error('Could not verify the GitHub public contribution graph.');
  }
  return { totalContributions, weeks: weeks.filter(Boolean) };
}

const query = `
  query Profile($username: String!) {
    user(login: $username) {
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        commitContributionsByRepository(maxRepositories: 25) {
          repository { nameWithOwner isPrivate }
        }
      }
    }
  }
`;

const [result, user, memberships, ownRepos, calendar] = await Promise.all([
  request('/graphql', { method: 'POST', body: JSON.stringify({ query, variables: { username } }) }),
  request(`/users/${username}`),
  pages(`/users/${username}/orgs`),
  pages(`/users/${username}/repos?type=owner&sort=pushed&direction=desc`),
  publicCalendar()
]);

if (result.errors || !result.data?.user) {
  throw new Error(`GitHub contribution query failed: ${JSON.stringify(result.errors)}`);
}
const contributions = result.data.user.contributionsCollection;

const organizations = (await Promise.all(memberships.map(({ login }) =>
  request(`/orgs/${login}`, {}, [404])
))).filter(org => org && !excluded.has(normalize(org.login)) && !excluded.has(normalize(org.name)))
  .map(org => ({ login: org.login, name: org.name || org.login, url: org.html_url }))
  .sort((a, b) => a.login.localeCompare(b.login));

const publicRepos = ownRepos.filter(repo => repo.visibility === 'public');
const owned = new Map(publicRepos.map(repo => [repo.full_name.toLowerCase(), repo]));
const candidates = new Map();
const contributing = contributions.commitContributionsByRepository
  .map(item => item.repository).filter(repo => !repo.isPrivate)
  .map(repo => repo.nameWithOwner);

for (const name of [...featured, ...contributing, ...publicRepos
  .filter(repo => !repo.fork && !repo.archived && includeProject(repo.full_name))
  .slice(0, 12).map(repo => repo.full_name)]) {
  if (includeProject(name)) candidates.set(name.toLowerCase(), name);
}

const newest = (a, b) => b.date.localeCompare(a.date);
function commitInfo({ sha, html_url, commit }, project, branch) {
  return {
    sha: sha.slice(0, 7),
    url: html_url,
    date: commit.committer?.date ?? commit.author.date,
    title: commit.message.split(/\r?\n/, 1)[0],
    project,
    branch
  };
}

const projectsWithCommits = (await Promise.all([...candidates].map(async ([key, name]) => {
  const repo = owned.get(key) ?? await request(`/repos/${name}`, {}, [404]);
  if (!repo || repo.visibility !== 'public' || repo.archived || !includeProject(repo.full_name)) return null;
  const branch = encodeURIComponent(repo.default_branch);
  const history = await request(
    `/repos/${repo.full_name}/commits?sha=${branch}&author=${username}&per_page=5`, {}, [409]
  );
  const commits = (history ?? []).filter(commit => commit.author?.login?.toLowerCase() === username.toLowerCase())
    .map(commit => commitInfo(commit, repo.full_name, repo.default_branch)).sort(newest);
  return {
    name: repo.name,
    fullName: repo.full_name,
    url: repo.html_url,
    description: config.featuredProjects[repo.full_name]?.description ?? repo.description,
    tags: config.featuredProjects[repo.full_name]?.tags ?? repo.topics.slice(0, 2),
    language: repo.language,
    branch: repo.default_branch,
    commits
  };
}))).filter(Boolean);

const commits = projectsWithCommits.flatMap(project => project.commits).sort(newest).slice(0, 5);
const active = projectsWithCommits.filter(project => project.commits.length)
  .sort((a, b) => newest(a.commits[0], b.commits[0]));
const selectedProjects = [...new Set([
  ...featured.map(name => projectsWithCommits.find(project => project.fullName === name)).filter(Boolean),
  ...active
])].slice(0, 4);
const projects = await Promise.all(selectedProjects.map(async ({ commits, branch, ...project }) => {
  const head = await request(`/repos/${project.fullName}/commits/${encodeURIComponent(branch)}`, {}, [404, 409]);
  return { ...project, latest: head ? commitInfo(head, project.fullName, branch) : null };
}));

const languageRepos = publicRepos.filter(repo => !repo.fork && includeRepo(repo.full_name));
const bytes = {};
for (let i = 0; i < languageRepos.length; i += 8) {
  const batch = await Promise.all(languageRepos.slice(i, i + 8).map(repo => request(repo.languages_url)));
  for (const repo of batch) {
    for (const [language, size] of Object.entries(repo)) bytes[language] = (bytes[language] ?? 0) + size;
  }
}

const data = {
  stats: {
    Commits: contributions.totalCommitContributions,
    PRs: contributions.totalPullRequestContributions,
    Issues: contributions.totalIssueContributions,
    Stars: publicRepos.reduce((sum, repo) => sum + repo.stargazers_count, 0),
    Repos: user.public_repos
  },
  calendar,
  languages: Object.entries(bytes).sort((a, b) => b[1] - a[1]),
  organizations,
  projects,
  commits
};

await mkdir(new URL('./data/', import.meta.url), { recursive: true });
await writeFile(new URL('./data/github.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
console.log(`Fetched ${organizations.length} public organizations, ${projects.length} projects and ${commits.length} recent commits.`);
