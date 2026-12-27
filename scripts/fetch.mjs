// Fetches the public repositories of every configured owner into src/data/repos.json.
//
// With GITHUB_TOKEN (or GH_TOKEN) it uses GraphQL, the only API that says when a
// repository was archived. Without one it uses REST and falls back to the last push.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadConfig } from './config.mjs';

const OUT = new URL('../src/data/repos.json', import.meta.url);
const API = 'https://api.github.com';

const QUERY = `query ($login: String!, $cursor: String) {
  repositoryOwner(login: $login) {
    repositories(first: 100, after: $cursor, privacy: PUBLIC, ownerAffiliations: OWNER) {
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
  return {
    owner: repo.owner.login,
    name: repo.name,
    description: repo.description ?? '',
    url: repo.html_url,
    createdAt: repo.created_at,
    pushedAt: repo.pushed_at ?? repo.created_at,
    archived: repo.archived,
    archivedAt: repo.archived ? (repo.pushed_at ?? repo.created_at) : null,
    archivedAtIsEstimate: repo.archived,
    stars: repo.stargazers_count,
    language: repo.language ?? null,
    topics: repo.topics ?? [],
    fork: repo.fork,
    private: repo.private,
  };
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
  do {
    const response = await request(`${API}/graphql`, token, {
      method: 'POST',
      body: JSON.stringify({ query: QUERY, variables: { login, cursor } }),
    });
    const { data, errors } = await response.json();
    if (errors?.length) throw new Error(errors.map((e) => e.message).join('; '));
    if (!data.repositoryOwner) throw notFound(login);
    const { nodes, pageInfo } = data.repositoryOwner.repositories;
    repos.push(...nodes.map(fromGraphQL));
    cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (cursor);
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

  // What the snapshot depends on, so one made for other settings is never reused.
  const key = JSON.stringify([
    config.owners.map((o) => o.login.toLowerCase()).sort(),
    config.includeForks,
  ]);
  try {
    const all = [];
    for (const { login } of config.owners) {
      const repos = await fetchOwner(login, token);
      console.log(`${login}: ${repos.length} public repositories`);
      all.push(...repos);
    }
    const repos = select(all, config);
    await mkdir(new URL('.', OUT), { recursive: true });
    await writeFile(
      OUT,
      JSON.stringify({ key, generatedAt: new Date().toISOString(), repos }, null, 2) + '\n',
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
