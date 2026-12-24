# Known limitations of the Windows program

## Overlay

- In exclusive full screen the game draws over every other window, so no overlay can be seen. Use a window or Roblox's normal borderless full screen. The program does not try to get around this.
- It attaches to one game window at a time.
- If the game runs as administrator and the planner does not, Windows blocks some control over it. The planner never asks for administrator rights.
- Roblox inside a virtual machine or remote window has to be chosen by hand. Installing the planner inside that machine works better.
- When the game closes, the overlay can stay for up to a second.

## Scanner

- It knows the 237 items in the database. New or renamed items are not recognised until the database and pictures are updated, see [UPDATING.md](UPDATING.md).
- It was built from one real inventory screenshot and 29 row pictures from the wiki. Other display settings may read less well.
- Small game windows give more rows to check by hand.
- The end of the list is only called reached when the scroll bar or repeated attempts confirm it.
- Reading a lower amount than before is not treated as a craft. Crafting stages are ticked by you.

## Live tracking

- It was built from one real screenshot of messages, and both were honey. How the game writes messages for items, and whether they always have the same blue bar, is assumed from that.
- Messages that appear and vanish within about a second can be missed. So can messages hidden by another window or pushed away by many others.
- Items that are used, traded or donated are not noticed. A scan corrects the amounts.
- Each opened material lists its own raw materials against your whole stock. If two materials need the same raw material, the **Raw materials** list shows the true total.

## Program

- It is not signed, so Windows SmartScreen warns on first start.
- 64-bit Intel and AMD Windows only. There is no macOS or Linux version.
- Updates are offered, never installed by themselves. The portable version only opens the download page.
