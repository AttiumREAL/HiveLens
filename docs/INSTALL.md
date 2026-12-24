# Installing HiveLens for Windows

Needs Windows 10 or 11, 64-bit. No account, no administrator rights, nothing else to install.

## Installer

1. Run `HiveLens-Setup.exe`.
2. Windows may show "Windows protected your PC", because the program is not signed with a paid certificate. If you got the file from a source you trust, choose **More info**, then **Run anyway**.
3. Follow the steps. The last page offers a desktop shortcut.

It installs for your Windows user only. Remove it in Windows Settings under Apps.

The program uses Microsoft WebView2, which Windows 11 and current Windows 10 already have. If it is missing, the installer gets it from Microsoft, and that needs internet once.

If you had **BSS Planner** (version 1.4 or older): exit it from its tray icon, then run the installer. It removes the old program and keeps your plans, inventory and settings.

## Portable version

1. Unzip `HiveLens-Portable.zip` into a folder you can write to.
2. Run `HiveLens.exe`.

Everything is stored in the `data` folder next to it. Coming from the BSS Planner portable version? Copy its `data` folder here. It cannot start with Windows. If the window does not appear on an older Windows 10, install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) from Microsoft.

## Bring your plans from the old browser extension

1. In the extension: **Settings**, **Export backup**.
2. In the program: **Settings**, **Data and about**, then import that file.

The extension is no longer made. Do this before you remove it, because its data goes with it.

## First use

1. Click the bee at the left side of your screen to open the menu.
2. Search for an item and add it to your goals.
3. Start Roblox in a window or in its normal full screen, then press **Show on Roblox**.
4. Click the tab at the edge of the game to open the checklist.
5. Optional: press **Scan** to read your inventory, and **Live** to count pickups and honey while you play.

Closing the menu folds it into the bee. **Exit** in the tray menu ends it completely.

If a window has become invisible or lets clicks through, press **Ctrl+Alt+R** or choose **Restore windows and clicks** in the tray menu.
