// Fetches the public repositories of every configured owner into src/data/repos.json.
//
// With GITHUB_TOKEN (or GH_TOKEN) it uses GraphQL, the only API that says when a
// repository was archived. Without one it uses REST and falls back to the last push.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadConfig, snapshotKey } from './config.mjs';
import { LOGO_DIRS, pickFromFiles, pickFromReadme, resolve, saveLogos } from './logos.mjs';

const OUT = new URL('../src/data/repos.json', import.meta.url);
const LOGOS = new URL('../public/logos/', import.meta.url);
const API = 'https://api.github.com';

const QUERY = `query ($login: String!, $cursor: String) {
  repositoryOwner(login: $login) {
    repositories(first: 100, after: $cursor, privacy: PUBLIC, ownerAffiliations: OWNER) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        name description url createdAt pushedAt archivedAt
        isArchived isFork isPrivate stargazerCount
        owner { login }
        primaryLanguage { name }
        repositoryTopics(first: 20) { nodes { topic { name } } }
      }
    }
  }
}`;

export function fromGraphQL(node) {
  return {
    owner: node.owner.login,
    name: node.name,
    description: node.description ?? '',
    url: node.url,
    createdAt: node.createdAt,
    pushedAt: node.pushedAt ?? node.createdAt,
    archived: node.isArchived,
    archivedAt: node.isArchived ? (node.archivedAt ?? node.pushedAt ?? node.createdAt) : null,
    archivedAtIsEstimate: node.isArchived && !node.archivedAt,
    stars: node.stargazerCount,
    language: node.primaryLanguage?.name ?? null,
    topics: node.repositoryTopics.nodes.map((t) => t.topic.name),
    fork: node.isFork,
    private: node.isPrivate,
  };
}

export function fromREST(repo) {
  // A fork can carry a last push from before it was forked.
  const lastSeen = repo.pushed_at > repo.created_at ? repo.pushed_at : repo.created_at;
  return {
    owner: repo.owner.login,
    name: repo.name,
    description: repo.description ?? '',
    url: repo.html_url,
    createdAt: repo.created_at,
    pushedAt: repo.pushed_at ?? repo.created_at,
    archived: repo.archived,
    archivedAt: repo.archived ? lastSeen : null,
    archivedAtIsEstimate: repo.archived,
    stars: repo.stargazers_count,
    language: repo.language ?? null,
    topics: repo.topics ?? [],
    fork: repo.fork,
    private: repo.private,
  };
}

const READMES = ['README.md', 'readme.md', 'Readme.md', '.github/README.md'];
const LOGO_FIELDS = [
  ...READMES.map((file, i) => `r${i}: object(expression: "HEAD:${file}") { ... on Blob { text } }`),
  ...LOGO_DIRS.map((dir, i) => `d${i}: object(expression: "HEAD:${dir}") { ... on Tree { entries { name type } } }`),
].join('\n');

/** Where each repository's logo might be, best first. */
async function logoCandidates(repos, token) {
  const jobs = [];
  const add = (repo, readme, files) => {
    const picks = [readme && pickFromReadme(readme, repo.name), pickFromFiles(files, repo.name)];
    const urls = picks.flatMap((src) => (src && resolve(src, repo.owner, repo.name)) || []);
    if (urls.length) jobs.push({ key: `${repo.owner}/${repo.name}`, urls });
  };
  const queue = [];
  for (let i = 0; i < repos.length; i += 10) queue.push(repos.slice(i, i + 10));
  const viaToken = async (batch) => {
    const query = `query {${batch
      .map((r, i) => `q${i}: repository(owner: ${JSON.stringify(r.owner)}, name: ${JSON.stringify(r.name)}) { ${LOGO_FIELDS} }`)
      .join('\n')}}`;
    const response = await request(`${API}/graphql`, token, { method: 'POST', body: JSON.stringify({ query }) });
    const { data } = await response.json();
    batch.forEach((repo, i) => {
      const found = data?.[`q${i}`];
      if (!found) return;
      const readme = READMES.map((_, n) => found[`r${n}`]?.text).find(Boolean);
      const files = LOGO_DIRS.flatMap((dir, n) =>
        (found[`d${n}`]?.entries ?? []).filter((e) => e.type === 'blob').map((e) => (dir ? `${dir}/${e.name}` : e.name)),
      );
      add(repo, readme, files);
    });
  };
  // Without a token there is no cheap way to list files, so only the README is read.
  const viaRaw = (batch) =>
    Promise.all(
      batch.map(async (repo) => {
        const response = await fetch(resolve('README.md', repo.owner, repo.name));
        if (response.ok) add(repo, await response.text(), []);
      }),
    );
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let batch; (batch = queue.shift()); ) {
        await (token ? viaToken(batch) : viaRaw(batch)).catch((error) =>
          console.warn(`Skipped the logos of ${batch.length} repositories: ${error.message}`),
        );
      }
    }),
  );
  return jobs;
}

/** Drops anything private, drops forks unless asked for, and sorts oldest first. */
export function select(repos, { includeForks }) {
  return repos
    .filter((r) => !r.private && (includeForks || !r.fork))
    .map(({ private: _private, ...repo }) => repo)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
}

async function request(url, token, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'still-alive',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  }).catch((error) => {
    throw new Error(`Could not reach ${url} (${error.cause?.code ?? error.message})`);
  });
  if (!response.ok) {
    const hint =
      response.headers.get('x-ratelimit-remaining') === '0'
        ? ' (rate limit reached: set GITHUB_TOKEN)'
        : '';
    const error = new Error(`${response.status} ${response.statusText}${hint} from ${url}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

async function viaGraphQL(login, token) {
  const repos = [];
  let cursor = null;
  let total;
  do {
    const response = await request(`${API}/graphql`, token, {
      method: 'POST',
      body: JSON.stringify({ query: QUERY, variables: { login, cursor } }),
    });
    const { data, errors } = await response.json();
    if (errors?.length) throw new Error(errors.map((e) => e.message).join('; '));
    if (!data.repositoryOwner) throw notFound(login);
    const { nodes, pageInfo, totalCount } = data.repositoryOwner.repositories;
    total = totalCount;
    repos.push(...nodes.map(fromGraphQL));
    cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (cursor);
  if (repos.length !== total) throw new Error(`got ${repos.length} of ${total} repositories`);
  return repos;
}

async function viaREST(login, token) {
  const repos = [];
  for (let page = 1; ; page++) {
    let batch;
    try {
      const url = `${API}/users/${login}/repos?type=owner&per_page=100&page=${page}`;
      batch = await (await request(url, token)).json();
    } catch (error) {
      throw error.status === 404 ? notFound(login) : error;
    }
    repos.push(...batch.map(fromREST));
    if (batch.length < 100) return repos;
  }
}

function notFound(login) {
  return Object.assign(new Error(`GitHub has no user or organization called "${login}"`), {
    fatal: true,
  });
}

async function fetchOwner(login, token) {
  if (!token) return viaREST(login);
  try {
    return await viaGraphQL(login, token);
  } catch (error) {
    if (error.fatal) throw error;
    console.warn(`${login}: GraphQL failed (${error.message}), using REST`);
    return viaREST(login, token);
  }
}

async function main() {
  const config = await loadConfig();
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) console.warn('No GITHUB_TOKEN: archive dates will be estimated from the last push.');

  const key = snapshotKey(config);
  try {
    const all = [];
    for (const { login } of config.owners) {
      const repos = await fetchOwner(login, token);
      const forks = config.includeForks ? 0 : repos.filter((repo) => repo.fork).length;
      console.log(`${login}: ${repos.length} public repositories${forks ? `, ${forks} forks left out` : ''}`);
      // Group by the name as configured, whatever its capitalization.
      all.push(...repos.map((repo) => ({ ...repo, owner: login })));
    }
    const repos = select(all, config);
    const logos = await saveLogos(
      [
        ...config.owners.map(({ login }) => ({ key: login, urls: [`https://github.com/${login}.png?size=200`] })),
        ...(await logoCandidates(repos, token)),
      ],
      LOGOS,
    );
    console.log(`Found ${Object.keys(logos).filter((key) => key.includes('/')).length} repository logos`);
    await mkdir(new URL('.', OUT), { recursive: true });
    await writeFile(
      OUT,
      JSON.stringify({ key, generatedAt: new Date().toISOString(), repos, logos }, null, 2) + '\n',
    );
    console.log(`Wrote ${repos.length} repositories to src/data/repos.json`);
  } catch (error) {
    const old = error.fatal ? null : await readFile(OUT, 'utf8').then(JSON.parse, () => null);
    if (old?.key !== key) throw error;
    console.warn(`${error.message}. Keeping the data from ${old.generatedAt}.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
