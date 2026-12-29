<img src="public/logo.svg" alt="" width="88">

# Still alive

Still alive is a website that shows a person's public GitHub repositories as a timeline. Active repositories have their logo in color, and archived ones have it carved in stone, with their years.

<https://kanywst.github.io/still-alive/>

<img src="docs/screenshot.webp" alt="The site: repository logos on plates and gravestones, in the order they were created" width="100%">

## Make your own

1. Fork this repository.
2. In your fork, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and enable workflows. If the **Deploy** workflow is listed as disabled, open it and enable it too. GitHub turns scheduled workflows off in forks.
4. Edit `still-alive.config.json` on `main` and put your name in `owners`.

The commit in step 4 starts the deploy. Your site appears at `https://<you>.github.io/still-alive/`, or under the new name if you renamed the fork.

The site rebuilds once a day. GitHub pauses scheduled workflows in a public repository after 60 days without activity, and you can turn it back on from the Actions tab.

## Settings

Everything is in `still-alive.config.json`.

```json
{
  "title": "Still alive",
  "description": "Every public repository, from the day it was created to today.",
  "owners": ["your-name", { "login": "your-org", "label": "Work" }],
  "includeForks": false
}
```

| Key | What it does |
| --- | --- |
| `title` | Heading and browser tab title |
| `description` | Description for search engines and link previews |
| `owners` | GitHub users and organizations, one or more. Use a name, or an object to give it another label. With more than one, each repository shows its owner |
| `includeForks` | `true` to show forks as well. Default `false` |

## Logos

Owners appear with their GitHub avatar. For each repository the build looks for a logo in two places, in this order:

1. The first image in the README that has a word like `logo`, `mark`, `icon` or `mascot` in its file name, sits in a `logos` or `marks` folder, or is named after the repository.
2. A file with such a name in a usual folder: the root, `assets`, `public`, `docs`, `.github` and similar.

PNG, JPEG, WebP and SVG work. Raster images under 48 pixels are skipped, and so is a picture found in three or more repositories, which is usually a template's default favicon. A repository without a logo shows its description, or a plain stone once it is archived.

## Run it locally

Needs Node.js 22.23.4 or later.

```sh
npm install
GITHUB_TOKEN=$(gh auth token) npm run build
npm run preview
```

`npm run fetch` alone refreshes the data, and `npm run dev` starts the dev server on it.

The token is optional. Without one, the date of the last push stands in for the date a repository was archived, and logos are only taken from READMEs. The deploy workflow uses the token GitHub Actions provides.

## How it works

All data comes from the GitHub API at build time. `scripts/fetch.mjs` reads the public repositories of each owner, `scripts/logos.mjs` saves their logos, and Astro builds one static page. Private repositories are never requested, and are dropped if one shows up. `scripts/check.mjs` fails the build if a repository is missing from the page.

## License

[MIT](LICENSE)
