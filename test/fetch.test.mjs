import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeConfig } from '../scripts/config.mjs';
import { fromGraphQL, fromREST, select } from '../scripts/fetch.mjs';

const rest = (over = {}) =>
  fromREST({
    owner: { login: 'octo' },
    name: 'a',
    description: null,
    html_url: 'https://github.com/octo/a',
    created_at: '2020-01-01T00:00:00Z',
    pushed_at: '2021-01-01T00:00:00Z',
    archived: false,
    stargazers_count: 0,
    language: null,
    fork: false,
    private: false,
    ...over,
  });

const graphql = (over = {}) =>
  fromGraphQL({
    owner: { login: 'octo' },
    name: 'a',
    description: null,
    url: 'https://github.com/octo/a',
    createdAt: '2020-01-01T00:00:00Z',
    pushedAt: '2021-01-01T00:00:00Z',
    archivedAt: null,
    isArchived: false,
    isFork: false,
    isPrivate: false,
    stargazerCount: 0,
    primaryLanguage: null,
    repositoryTopics: { nodes: [{ topic: { name: 'cli' } }] },
    ...over,
  });

test('owners can be names or objects', () => {
  const { owners, includeForks } = normalizeConfig({
    owners: ['octo', { login: 'acme', label: 'Work', color: '#123abc' }],
  });
  assert.deepEqual(owners, [
    { login: 'octo', label: 'octo', color: null },
    { login: 'acme', label: 'Work', color: '#123abc' },
  ]);
  assert.equal(includeForks, false);
});

test('a bad config is refused', () => {
  for (const raw of [
    [],
    {},
    { owners: [] },
    { owners: ['../x'] },
    { owners: ['octo', 'Octo'] },
    { owners: [{ login: 'octo', color: 'red' }] },
    { owners: ['octo'], includeForks: 'no' },
  ]) {
    assert.throws(() => normalizeConfig(raw), /still-alive\.config\.json/);
  }
});

test('private repositories never get through, forks only when asked for', () => {
  const repos = [
    rest({ name: 'secret', private: true }),
    rest({ name: 'fork', fork: true }),
    rest({ name: 'own' }),
  ];
  const names = (includeForks) => select(repos, { includeForks }).map((r) => r.name);
  assert.deepEqual(names(false), ['own']);
  assert.deepEqual(names(true), ['fork', 'own']);
});

test('repositories are sorted oldest first', () => {
  const repos = [rest({ name: 'new', created_at: '2024-01-01T00:00:00Z' }), rest({ name: 'old' })];
  assert.deepEqual(select(repos, { includeForks: false }).map((r) => r.name), ['old', 'new']);
});

test('GraphQL gives the archive date, REST estimates it from the last push', () => {
  const exact = graphql({ isArchived: true, archivedAt: '2022-01-01T00:00:00Z' });
  assert.equal(exact.archivedAt, '2022-01-01T00:00:00Z');
  assert.equal(exact.archivedAtIsEstimate, false);
  const estimate = rest({ archived: true });
  assert.equal(estimate.archivedAt, '2021-01-01T00:00:00Z');
  assert.equal(estimate.archivedAtIsEstimate, true);
  assert.equal(graphql().archivedAt, null);
  assert.deepEqual(graphql().topics, ['cli']);
});
