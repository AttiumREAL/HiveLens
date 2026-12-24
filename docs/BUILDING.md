# Building the Windows program

Needed: Windows 10 or 11, Node 22 or newer, stable Rust with the MSVC toolchain, and Visual Studio Build Tools with "Desktop development with C++".

```sh
npm ci
npm run build      # pages, program and installer
npm run package    # release/HiveLens-Setup.exe, HiveLens-Portable.zip and HiveLens-Source.zip
```

The first build downloads the Rust packages and the NSIS installer tool. `.github/workflows/windows.yml` does the same on GitHub for every push to `main`, or when started by hand. It runs three jobs side by side and keeps compiled libraries in a cache.

## Tests

```sh
npm test                    # planner, scan review, settings
npm run test:planner        # calculator, checklist, planner and sharing in hidden Chrome or Edge
npm run test:pages          # overlay, scanner, history and settings, the same way
npm run test:scanner        # recognition and scrolling
npm run test:native         # window placement and storage
cargo build -p bss-planner --bins --examples --features tauri/custom-protocol
npm run test:desktop:hidden # the real program on an invisible desktop
npm run test:desktop        # the same on your desktop, after 2 minutes without input
```

The window tests use a stand-in game window made from real inventory pictures. While they run, the program ignores every other window, so they cannot touch a game you are playing. Give either one a folder, for example `target/release`, to test another build.

## Parts

| Folder | Contents |
| --- | --- |
| `src/desktop` | Pages of the overlay, scanner, history and settings |
| `src-tauri/src/overlay.rs`, `win.rs` | Following the game window |
| `src-tauri/src/scan.rs` | Reading the screen during a scan, with its safety checks |
| `scanner` | Recognition, merging and scrolling, without any Windows code |
| `scanner/data` | Recognition data, made by `scripts/build-scanner-glyphs.mjs` and `scanner/examples/train.rs` |

`cargo run --release -p scanner --example evaluate` prints the accuracy figures.

The icons are drawn by `node scripts/build-icons.mjs` from `src/components/art.ts`.

## Publishing a version

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and both `Cargo.toml` files, and describe it in `CHANGELOG.md`.
2. `npm run build`, then `npm run package`.
3. Make a GitHub release named `v` and the version, with `HiveLens-Setup.exe`, `HiveLens-Portable.zip` and `latest.json` from `release/`. Installed copies read `latest.json` from the newest release.

Updates are signed with the key in `.tauri/hivelens.key` in the home folder. It is not in the project and must stay secret. Without it, installed copies refuse every new version, so keep a backup.
