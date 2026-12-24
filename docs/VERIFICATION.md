# Checks of the item database

Date: 24 December 2026. System: Windows 11, Node 24.

## Contents

| | Count |
| --- | --- |
| Items | 237 |
| Recipes and purchases | 116 (20 Blender, 57 shop crafts, 32 currency purchases, 7 amulet generators) |
| Raw / intermediate materials | 27 / 20 |
| Equipment | 95 |
| Pictures | 237, one per item, no placeholders |
| Wiki pages that supplied data | 294, listed in [COVERAGE.md](COVERAGE.md) |

## Test results

| Check | Result |
| --- | --- |
| Database check | 0 errors, 4 warnings (items the wiki gives no source for) |
| Independent recipe expansion | 78 of 78 craftable items agree |
| Blender recipes against the supplied screenshots | 20 of 20 match |

## Known limitations

- Data is as good as the wiki. 25 disagreements between pages were found; the choices are listed in [COVERAGE.md](COVERAGE.md).
- For 10 items, raw totals written by hand on the wiki differ from what the recipes add up to. The planner follows the recipes.
- Some drops have no published chance. These say so. Memory Match chances are estimates.
- Seasonal items and prices change with game updates. See [UPDATING.md](UPDATING.md).
