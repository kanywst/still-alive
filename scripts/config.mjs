import { readFile } from 'node:fs/promises';

export const CONFIG_URL = new URL('../still-alive.config.json', import.meta.url);

const LOGIN = /^[a-z\d](?:[a-z\d_-]*[a-z\d])?$/i;
const HEX = /^#[\da-f]{6}$/i;

/**
 * Validates the raw config and fills in defaults. Throws a message a fork owner can act on.
 *
 * @param {any} raw
 * @returns {{
 *   title: string,
 *   description: string,
 *   owners: { login: string, label: string, color: string | null }[],
 *   includeForks: boolean,
 * }}
 */
export function normalizeConfig(raw) {
  const fail = (message) => {
    throw new Error(`still-alive.config.json: ${message}`);
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('must be a JSON object');
  if (!Array.isArray(raw.owners) || raw.owners.length === 0) {
    fail('"owners" must list at least one GitHub user or organization');
  }

  const seen = new Set();
  const owners = raw.owners.map((entry) => {
    const owner = typeof entry === 'string' ? { login: entry } : entry;
    const login = owner?.login;
    if (typeof login !== 'string' || !LOGIN.test(login)) {
      fail(`"${login}" is not a GitHub user or organization name`);
    }
    if (seen.has(login.toLowerCase())) fail(`"${login}" is listed twice in "owners"`);
    seen.add(login.toLowerCase());
    if (owner.color !== undefined && !HEX.test(owner.color)) {
      fail(`the color of "${login}" must look like "#2a7de1"`);
    }
    return { login, label: owner.label || login, color: owner.color ?? null };
  });

  if (raw.includeForks !== undefined && typeof raw.includeForks !== 'boolean') {
    fail('"includeForks" must be true or false');
  }
  return {
    title: raw.title || 'Still alive',
    description: raw.description || '',
    owners,
    includeForks: raw.includeForks ?? false,
  };
}

export async function loadConfig(url = CONFIG_URL) {
  return normalizeConfig(JSON.parse(await readFile(url, 'utf8')));
}
