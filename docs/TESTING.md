# Testing report of the Windows program

Date: 25 December 2026. System: Windows 11 Pro, WebView2 159, one computer.

## Results

| Check | Result |
| --- | --- |
| TypeScript, strict | No errors |
| Unit tests (planner, materials, honey, scan review, history, settings, guide) | 143 of 143 |
| Recognition, merging, scrolling, cancelling, end of list | 17 of 17 |
| Pickup messages and honey counter, on four real cut-outs, also at eleven other sizes, and drawn messages | 17 of 17 |
| Window placement, storage, the bee's place, the menu beside it and the places live tracking reads | 10 of 10 |
| Desktop pages in hidden Chrome, with the bee and the opening of the menu, and its holiday outfits and its bubbles, and all four stages of the guide in all four colours | 17 of 17 |
| Version 1.1.0 against a stand-in game window, on the real desktop | 21 of 21 |
| Version 1.9.1 against the stand-in, on an invisible desktop | 22 of 22. Four tests that need the screen were skipped: guided scan, cancelling, automatic scan, live tracking |
| Updating itself from 1.6.0 to a made-up 1.6.1, from a server on this computer | Offered at the start, installed and restarted. A changed file was refused |
| Installer replacing the program under its old name | Tried with two made-up names: old program removed, data kept |
| Portable zip | Starts and keeps its data in its own folder |
| Installer | Silent install and uninstall for the current user: program, both shortcuts and registration were created, then removed |
| Calculator, checklist, planner, sharing and offline use in hidden Chrome | 19 of 19 |

The stand-in game is a normal window that shows a scrolling inventory made from real row pictures. The program treats it like Roblox. The tests cover popping out, following moves, resizing, maximising and minimising, all edges and sizes, the checklist, click-through and its rescue, importing the reference screenshot, undo, settings, clashing shortcuts, restart and exit. A guided scan read the scrolling list from the screen to the end: 30 items in 12.4 seconds, 26 marked sure and 4 for checking. The game window kept the keyboard when the overlay appeared and opened. The overlay was back in place within 75 ms of each move.

## Recognition accuracy

Measured on the reference screenshot and 29 wiki row pictures. The pictures an answer came from were left out when it was tested.

| Size of the picture | Rows | Found | Name right | Amount right | Marked sure | Sure but wrong |
| --- | --- | --- | --- | --- | --- | --- |
| Original | 37 | 36 | 36 | 35 | 32 | 0 |
| 80 % and 90 % | 74 | 72 | 70 | 65 | 53 | 0 |
| 125 % and 150 % | 74 | 72 | 72 | 67 | 57 | 0 |
| 110 % and 200 % | 74 | 72 | 72 | 66 | 54 | 0 |

This is a small sample. "0 wrong" does not mean that it can never happen, so look over a review before you apply it. In the reference screenshot six of the seven readable amounts are marked sure. Stinger is read correctly as 10 but marked for checking. The cut-off Field Dice row and Sprinkler Builder get no amount, as intended.

## Not tested

- **How the menu looks on a real screen.** The invisible desktop shows that the bee and the menu stay together, not that no frame flashes when the menu closes.
- **Hiding the PLAN tab inside a remote computer** when another program covers the game there. It depends on the honey counter being out of sight, and on live tracking being on.
- **Real Roblox.** No result here comes from a running Roblox client. The overlay and all kinds of live scan still need a try in the real game.
- **The real mouse in automatic scans,** including the new 3 pixel movement. Clicking and scrolling were tested with a simulated inventory only.
- **The bee on a visible desktop.** Clicking, dragging and the opening were tested in Chrome and through the program's commands, not with a physical mouse.
- **Live tracking as a whole.** Reading, counting and storing were each tested, but not yet together on a visible window. No real picture of an item pickup was available, only of honey.
- Hiding the overlay when another program comes to the front.
- Dragging and resizing the overlay with a physical mouse, tray menu clicks, desktop notifications and starting with Windows.
- Several monitors with different scaling. The placement arithmetic is tested for 100 to 200 % and for monitors left of the main one.
- Windows 10, and a computer without WebView2.
- The GitHub Actions workflow. It has not been run.
