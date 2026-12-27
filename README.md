# Still alive

A timeline of someone's public GitHub repositories, from the first one to today. The ones still going get a lit window. The archived ones get a gravestone with their years on it.

Live at <https://kanywst.github.io/still-alive/>.

## Make your own

1. Fork this repository.
2. In your fork, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and enable workflows. If the **Deploy** workflow is listed as disabled, open it and enable it too. GitHub turns scheduled workflows off in forks.
4. Edit `still-alive.config.json` on `main` and put your name in `owners`.

The commit in step 4 starts the deploy. Your site appears at `https://<you>.github.io/still-alive/`, or under the new name if you renamed the fork. No other file needs changing.

The site rebuilds once a day. GitHub pauses scheduled workflows in a public repository after 60 days without activity, and you can turn it back on from the Actions tab.

## Settings

Everything is in `still-alive.config.json`.

```json
{
  "title": "Still alive",
  "description": "Every public repository, from the day it was created to today.",
  "owners": ["your-name", { "login": "your-org", "label": "Work", "color": "#257de0" }],
  "includeForks": false
}
```

| Key | What it does |
| --- | --- |
| `title` | Heading and browser tab title |
| `description` | Description for search engines and link previews |
| `owners` | GitHub users and organizations, one or more. Use a name, or an object to set its label and color |
| `includeForks` | `true` to show forks as well. Default `false` |

Colors are given out in order. After the eighth owner they are gray unless you set one.

## Run it locally

Needs Node.js 22.23.4 or later.

```sh
npm install
GITHUB_TOKEN=$(gh auth token) npm run build
npm run preview
```

`npm run fetch` alone refreshes the data, and `npm run dev` starts the dev server on it.

The token is optional. Only GitHub's GraphQL API says when a repository was archived, and it needs a token. Without one, the last push is used instead and the card says so. The deploy workflow uses the token GitHub Actions provides, so there is nothing to set up.

## How it works

`scripts/fetch.mjs` reads the public repositories of each owner and writes `src/data/repos.json`, which is not committed. Private repositories are never requested, and are dropped if one ever shows up. Astro turns that file into one static page.

## License

[MIT](LICENSE)
