# Your profile, in squares

This project creates 16 animated SVG cards in both light and dark themes, plus the `README.md` that arranges them for a GitHub profile. All personal details live in `profile/config.json`. It is configured for `trannguyennguyen174200943-arch`, with four public projects, fetched GitHub statistics, and a face crop from the supplied portrait photo. The original image is kept in `profile/assets/portrait.png`; its crop is configured in `profile/config.json`. Instagram and LinkedIn remain unconfigured.

## Run locally

Install Node.js 22 or newer, then run:

```sh
npm ci
npm run fetch
npm run render
npm run validate
npm test
npm run preview
```

Open `http://127.0.0.1:4173`. The preview displays both themes as image assets at GitHub README width. Its Light, Dark, and Both controls change the preview layout. After editing your configuration, run `npm run render` and refresh the page. To use another port, set `PORT` before starting the preview server.

On Windows, if PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm` in these commands.

Fetching without `GITHUB_TOKEN` prints a helpful message and exits successfully. Rendering works offline with bundled example data; cards that use example GitHub figures display **Sample data**. A successful fetch saves public GitHub data to `profile/data/github.json`, which is ignored by Git.

## Customize one file

Edit `profile/config.json`:

- Set your GitHub username, short display name (up to eight letters), role, and location.
- Replace the four about entries with your own messages and dates, newest first.
- List up to 16 tools. Supported Simple Icons names get their logos; other tools get a small line icon.
- Replace the four featured projects with real names, URLs, descriptions, languages, and two or three tags.
- Set your Instagram, GitHub, LinkedIn, and email destinations. Use `"url": null` for a contact you have not configured: its card stays visible with “Not linked yet” and has no clickable link. Project URLs are always required.
- Point `photo.path` at your own local portrait. Set `photo.crop.left`, `top`, `width`, and `height` as fractions of the original image (each between 0 and 1), with a crop that encloses your face. Set `photo.background` to the plain background color and adjust `photo.backgroundTolerance` to leave matching background squares empty. The renderer uses Sharp to turn the crop into a grid of squares. The default fallback is a clearly illustrative pixel portrait.

The configuration also contains rendering and color options. Follow the existing field names and types rather than changing the renderer. Avoid putting tokens or other secrets in the configuration.

Keep `animation.duration` between 10 and 14 seconds. The default is 12. The pixel name supports Latin letters, digits, spaces, and hyphens; accents are folded to their Latin base letters.

For local live data, set `GITHUB_TOKEN` in your shell and rerun `npm run fetch`, then `npm run render`. The token is used only to authenticate GitHub GraphQL requests; the fetcher requests your public profile, public repository data, and contribution calendar. Public totals and the visible contribution calendar may differ from private activity. With a built-in Actions token, visibility and permissions are limited to what GitHub permits for that token; the fetcher never requests private repository access.

Commits, pull requests, and issues cover the displayed 365 UTC dates. Stars, repository counts, and language bytes come from all owned public repositories excluding forks, including archived repositories. Followers are fetched and saved in the snapshot. Streaks cover the displayed window; yesterday keeps the current streak alive while today is unfinished. Language shares use byte sizes and are rounded to 100 squares. The top five languages appear individually, with any remaining languages grouped as Other.

## Use it on GitHub

Create the public profile repository `trannguyennguyen174200943-arch/trannguyennguyen174200943-arch`. Put these files in that repository, review your configuration, and commit the generated `profile/cards/` assets and `README.md`, along with the source, `package.json`, and `package-lock.json`. Push the repository yourself.

The included workflow runs daily, can be started by hand from Actions, and runs after relevant `profile/` source changes. It installs the exact locked dependencies, fetches with GitHub’s built-in `GITHUB_TOKEN`, renders, validates, and commits changed generated files only. The workflow requests `contents: write`; your repository or organization must permit workflow write access. No personal token secret is required. GitHub may delay scheduled runs, and the first scheduled run uses the workflow from the default branch.

`node_modules/` and `profile/data/` stay untracked. Keep the generated SVGs tracked because the README loads them directly from the repository. Updating a generated card alone does not trigger another profile rebuild.

## Fonts and animation

JetBrains Mono is bundled with its license under `profile/assets/`. It is licensed under the SIL Open Font License; retain its accompanying license when redistributing the font. The renderer subsets the font to each card’s characters and embeds it as a base64 font, so the SVG has no external font dependency. Simple Icons provides the tool and social logos; logo trademarks belong to their respective owners.

The cards use CSS keyframes inside the SVG, loop through build/hold/clear phases, and spend most of each cycle in a readable finished state. Browsers that honor `prefers-reduced-motion` display the finished composition without animation. The cards contain no scripts or external assets. Projects and social links are individually linked in the README because SVG image contents cannot provide working inline links there.

## Verify changes

`npm run validate` parses every SVG as XML, checks dimensions and both themes, confirms embedded fonts and reduced-motion support, rejects scripts or external asset references, and checks the README’s pictures, links, alt text, and widths. `npm test` checks malformed-asset rejection and local preview path isolation.

The local preview is a convenient image-context check. GitHub may cache image assets, so a newly pushed card can take time to appear on your profile.
