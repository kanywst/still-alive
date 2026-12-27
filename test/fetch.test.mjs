import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeConfig, snapshotKey } from '../scripts/config.mjs';
import { pickFromFiles, pickFromReadme, resolve } from '../scripts/logos.mjs';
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
    owners: ['octo', { login: 'acme', label: 'Work' }],
  });
  assert.deepEqual(owners, [
    { login: 'octo', label: 'octo' },
    { login: 'acme', label: 'Work' },
  ]);
  assert.equal(includeForks, false);
});

test('names that end in a hyphen are real accounts', () => {
  assert.equal(normalizeConfig({ owners: ['john-'] }).owners[0].login, 'john-');
});

test('a snapshot key changes with the owners, not with their order', () => {
  const key = (...owners) => snapshotKey(normalizeConfig({ owners }));
  assert.equal(key('a', 'B'), key('b', 'A'));
  assert.notEqual(key('a'), key('a', 'b'));
});

test('a fork is never archived before it was created', () => {
  const fork = rest({ archived: true, fork: true, pushed_at: '2019-01-01T00:00:00Z' });
  assert.equal(fork.archivedAt, '2020-01-01T00:00:00Z');
});

test('a bad config is refused', () => {
  for (const raw of [
    [],
    {},
    { owners: [] },
    { owners: ['../x'] },
    { owners: ['octo', 'Octo'] },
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

test('the README logo wins over badges, demos and dark variants', () => {
  const readme = `
    [![CI](https://img.shields.io/badge/ci-passing.svg)](x)
    <picture><source srcset="https://raw.githubusercontent.com/octo/.github/main/marks/tool-dark.png">
    <img src="https://raw.githubusercontent.com/octo/.github/main/marks/tool-light.png"></picture>
    ![demo](demo.gif)`;
  assert.match(pickFromReadme(readme, 'tool'), /tool-light\.png$/);
  assert.equal(pickFromReadme('![shot](docs/screenshot.png)', 'tool'), null);
});

test('files are matched on whole words, best name first', () => {
  assert.equal(pickFromFiles(['public/favicon.svg', 'assets/logo.png'], 'tool'), 'assets/logo.png');
  assert.equal(pickFromFiles(['benchmark.png', 'docs/bookmarks.svg', 'logo.txt'], 'tool'), null);
});

test('logos are only downloaded from GitHub', () => {
  assert.equal(
    resolve('./assets/logo.png', 'octo', 'tool'),
    'https://raw.githubusercontent.com/octo/tool/HEAD/assets/logo.png',
  );
  assert.equal(
    resolve('https://github.com/octo/tool/blob/main/logo.png?raw=true', 'octo', 'tool'),
    'https://github.com/octo/tool/raw/main/logo.png?raw=true',
  );
  for (const src of ['http://127.0.0.1/logo.png', 'https://example.com/logo.png', 'http://github.com/logo.png']) {
    assert.equal(resolve(src, 'octo', 'tool'), null);
  }
});
