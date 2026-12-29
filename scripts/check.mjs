// Fails the build when the page and src/data/repos.json disagree, so that no
// repository can drop out unnoticed.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

/** Says what is wrong with the page, one line per problem. */
export function problems(html, repos) {
  const found = [];
  const cards = [...html.matchAll(/<li\b[^>]*\bclass="plot [^>]*>/g)].map(([tag]) => tag.match(/\bid="([^"]*)"/)?.[1]);
  const shown = new Set(cards);
  const wanted = new Set(repos.map((r) => `${r.owner}/${r.name}`.toLowerCase()));
  for (const id of wanted) if (!shown.has(id)) found.push(`${id} is missing from the page`);
  for (const id of shown) if (!wanted.has(id)) found.push(`${id} is on the page but not in the data`);
  if (cards.length !== shown.size) found.push('a repository is on the page twice');
  return found;
}

async function main() {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const { repos } = JSON.parse(await read('../src/data/repos.json'));
  const found = problems(await read('../dist/index.html'), repos);
  if (found.length) throw new Error(found.join('\n'));
  console.log(`All ${repos.length} repositories are on the page`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
