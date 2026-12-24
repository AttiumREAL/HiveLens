# Inventory scanner

The scanner reads pictures of your inventory list on your own computer. It matches item pictures and reads names and amounts. Nothing is uploaded, and pictures are thrown away after reading unless you turn on keeping them.

## Ways to scan

Press **Scan** at the top. That starts an automatic scan. If it does not work, the planner offers a guided one. All ways are in the menu under **More**, **Inventory scanner**.

| | What you do | What the program does |
| --- | --- | --- |
| Guided | Open the inventory, scroll slowly from top to bottom | Only looks at the game window |
| Automatic | Keep your hands off the mouse | Clicks the egg button, turns the mouse wheel, closes the inventory again. Before each step it moves the mouse 3 pixels aside and back, because the game only notices a mouse that moves |
| Visible part only | Open the inventory | Reads the rows on screen once |
| Pictures | Drop, paste or choose screenshots | Reads them, works without Roblox |

The first automatic scan asks for your permission. Esc cancels any scan. A scan also stops when you switch windows, when something covers the inventory, or, in an automatic scan, when you move the mouse.

## Live tracking

Turn it on with **Live** at the top. While Roblox is in front, the planner reads two small places on the screen and nothing else:

- **Pickup messages** at the bottom right, such as "+3 Blueberries (from Blue Flower Field)". The items are added to your inventory.
- **The honey counter** at the top. Your honey is set to that number.

It sends no input, keeps no pictures, and pauses when another window is in front or covers those places. The dot shows its state: green reads, yellow waits for Roblox.

It counts from your last scan onwards. It only sees gains, so scan again after using up or trading items. When a message cannot be read for certain it is not counted. Messages that are already on screen when tracking starts are not counted either.

## Is this allowed by Roblox?

Nobody but Roblox can say. Its [Terms of Use](https://en.help.roblox.com/hc/en-us/articles/115004647846-Roblox-Terms-of-Use) and [Community Standards](https://about.roblox.com/community-standards), read on 24 December 2026, prohibit exploits and getting around protections. They do not mention overlays, screen reading or simulated clicks by name. The program never touches the game's files, memory or network traffic. Even so, it is not guaranteed to be permitted or to go unnoticed. Guided scans, live tracking and pictures send no input to the game. Choose those if you want to be careful.

## What the results mean

- **Sure:** used when you press Update.
- **Check:** probably right. Tick it, or correct it, to use it.
- **Not read:** type the amount yourself.

Items that were not seen keep their amounts. An item that shows no amount in the game is left alone, never counted as 1. **Undo last scan** takes back what the last scan changed.

## When something goes wrong

| Problem | Try this |
| --- | --- |
| "Roblox wasn't detected" | Start Roblox. If it runs in a virtual machine, a remote window or another launcher, choose **More**, **Choose window** and press **Always treat as Roblox**. |
| No rows are found | Open the inventory, then look at **See what the scanner sees**. If rows are not outlined, make a calibration in Settings. |
| Many rows need checking | Make the game window larger. Small text is the most common reason. Turn off colour filters and HDR. |
| "Some rows went by too fast" | Scroll back up a little, then more slowly. Two wheel notches at a time works well. |
| The end is not confirmed | Keep the last row in view for a second, then press Finish. |
| An automatic scan skips rows | Settings, Scanner, Fine-tuning: lower the scroll step and raise the wait. |
| An automatic scan cannot find the egg button | Mark it in a calibration, or open the inventory first. |
| The picture is black | Exclusive full screen or a protected window. Use a normal window or borderless full screen. |

## Calibration

Most people do not need it. Settings, **Scanner**, **Calibration**, **New calibration** takes one picture of the game. You mark the egg button, the list, and on one example row its picture, name and amount. Then you test and save it. Places are kept relative to the window size. Make one for each layout you use. The scroll bar is found automatically and has no step of its own.

## Measured accuracy

See the [testing report](TESTING.md).
