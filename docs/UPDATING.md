# Updating the database and pictures

```sh
npm run db:update
npm test
npm run package
```

`db:update` runs these steps. Each can be run alone.

| Step | What it does |
| --- | --- |
| `npm run db:fetch` | Downloads the wiki's text through its public API into `wiki-cache/` |
| `npm run db:build` | Reads that text and writes `src/data/*.json` |
| `node scripts/fetch-guide-images.mjs` | Downloads the bee, bear and boss pictures of the guide, listed in `scripts/data/guide-images.json` |
| `npm run db:images` | Finds each item's picture, downloads new ones, trims, resizes and saves them as WebP |
| `npm run db:check` | Fails on missing pictures, unknown ingredients, loops, duplicate ids and bad amounts |
| `npm run db:report` | Compares totals with the wiki's own and rewrites `docs/COVERAGE.md` |

`wiki-cache/` is not in the source zip. `db:fetch` recreates it.

## Read the output

- **CONFLICT:** two wiki pages give different amounts. The version most pages agree on is used. Check new ones by hand.
- **Problems:** a fact in `scripts/data/curated.json` is no longer on its wiki page, so it needs another look.

## Facts the parser cannot read

`scripts/data/curated.json` holds locations, unlocks, shop prices, amulet generators, claimable eggs and abbreviations. Every fact except abbreviations has a `page` and an `assert`: a piece of text that must still be on that page. Never add a fact without both.

## Replacing a picture

Add the item to `scripts/data/image-overrides.json` with the name of the wiki file to use, then run `npm run db:images`. The original URL, uploader and date are recorded in `src/data/images.json`. Pictures should have a transparent background; the script lists those that do not.

## Access

The scripts identify themselves with a generic name, contain no personal details and send requests slowly. Only the public API and the image server are used. The wiki's normal web pages sit behind a bot check, which the scripts leave alone.
