# HiveLens

**Scan. Plan. Craft.**

A crafting calculator, checklist and resource planner for Bee Swarm Simulator. A standalone Windows program with an overlay for Roblox and an inventory scanner.

Everything is stored on your computer. There is no account and no tracking, and it works offline. The only connection it makes by itself is to GitHub, to look for a new version. You can turn that off. It never asks for Roblox details.

## Install

Download from [Releases](https://github.com/AttiumREAL/HiveLens/releases/latest). Run `HiveLens-Setup.exe`, or unzip `HiveLens-Portable.zip` and start `HiveLens.exe`. Details and the Windows warning: [docs/INSTALL.md](docs/INSTALL.md).

## The bee, overlay and scanner

- **The bee:** sits on your screen. Click it and the menu flows out of it, click again and it folds back. Drag it anywhere. Its ring fills up with your plan, and it hops when a pickup is counted. It can be turned off in Settings.
- **Overlay:** a small tab at the edge of the Roblox window that opens into your checklist. It follows the window, hides with it, and never takes the keyboard unless you type in a field.
- **Look:** separate see-through settings for the planner and the overlay, sizes, colours, click-through and always on top.
- **Live tracking:** while you play, reads the pickup messages and the honey counter and updates your materials. Off until you turn it on.
- **Inventory scanner:** automatic, guided, one screen, or from screenshots. You review doubtful readings, and every scan can be undone. See [docs/SCANNER.md](docs/SCANNER.md).
- **Scan history**, notifications, tray menu and shortcuts that work in every program.

It does not read or change the game's files, memory or network traffic, and it plays no part of the game for you. Roblox's rules do not mention tools like this by name, so no one can promise that they are allowed.

## Planner

- **Guide:** what to buy and do next, in four stages, with its own route for a mixed, blue, red or white hive, with pictures and arrows. Its items go into your goals with one click.
- **Calculator:** any item, any amount, down to raw materials. Views for materials, raw materials, what is missing and the crafting order. Look at the recipe for another amount at any level without changing the total.
- **Goals:** several saved plans, each with many goals, priorities, notes and drag-to-reorder. Shared materials are counted once.
- **Checklist:** the materials of your goals first. Click a crafted one to see its raw materials. Honey is one of the entries. Partial amounts, pins, notes, undo and redo. Counts come from your inventory unless you turn that link off.
- **Inventory:** used in every calculation. "Mark crafted" removes the ingredients and adds the result.
- **What can I craft?**, item comparison and a shopping list.
- **Item guide:** picture, recipe, location, unlocks, ways to obtain, drops, uses and the wiki page for every item.
- **Sharing:** text, Discord messages split to fit, images in six layouts and four themes, and plan codes. Your inventory is left out unless you tick it.
- **Time:** Blender time, tickets to skip it, and a real-world estimate from your daily playtime and the Offline Voucher.

Press `/` to search. Try `uses glue`, `PPOH` or a misspelling.

### Good to know

- The time estimate covers the Blender only, not collecting materials.
- "Obtain instead of craft" is remembered per item and applies everywhere.
- Amounts are limited to 10,000,000 of an item.

## Development

See [docs/BUILDING.md](docs/BUILDING.md).

| Folder | Contents |
| --- | --- |
| `src/calculator` | Recipe engine and crafting time, no interface code |
| `src/checklist`, `src/sharing`, `src/search` | Checklist rules, text/image/code output, search |
| `src/data` | The generated database |
| `src/state`, `src/storage` | Saved data, undo, syncing between windows |
| `src/planner`, `src/components`, `src/desktop` | Interface |
| `src-tauri` | Windows program: windows, tray, overlay, live scans |
| `scanner` | Picture and text recognition |
| `scripts` | Database, picture and packaging scripts |

## More

- [Updating the database and pictures](docs/UPDATING.md)
- [Database coverage, conflicts and sources](docs/COVERAGE.md)
- [Building and testing](docs/BUILDING.md)
- [Testing report](docs/TESTING.md) and its [known limitations](docs/LIMITATIONS.md)
- [Checks of the item database](docs/VERIFICATION.md)
- [Attribution and licences](ATTRIBUTION.md)

A fan project. Not made or endorsed by Onett, Roblox or Fandom.
