<img src="icons/128.png" width="64" height="64" alt="LiveTab icon">

# LiveTab

A little motion behind your everyday tabs.

![Chrome extension](https://img.shields.io/badge/Chrome-extension-3867A6) ![Manifest V3](https://img.shields.io/badge/Manifest-V3-39584D)

LiveTab opens each new tab with a looping wallpaper, the local time and a shelf of shortcuts you choose. Type a search or an address in the middle of the page, or jump straight to a saved site.

![LiveTab running in Chromium with the default wallpaper, clock, search field and empty shortcut shelf](docs/screenshots/new-tab.png)

## Install in Chrome

1. Download [LiveTab.zip](https://github.com/md-suleiman/LiveTab/releases/latest/download/LiveTab.zip) and extract it into a folder you intend to keep. A clone of this repository also works.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Open a new tab and accept Chrome’s change prompt if shown. If another extension controls the new tab, disable that extension first.

To update an unpacked installation, replace the files in the same folder and click **Reload** on the LiveTab card. Keeping the installation in place preserves its local settings.

## Make it yours

| On the new tab | What you can do |
| --- | --- |
| Wallpaper | The bundled still appears while the muted video loads. Playback pauses on an inactive tab or window and resumes when you return. |
| Search | Press Enter to search with Chrome’s default provider. Enter a website address to go there directly. |
| Shortcuts | Click **+** to add a name and URL. Right-click to edit or remove a tile. Press **F2** to edit a focused tile. Ctrl-click or middle-click opens a separate tab. |
| Layout | Drag tiles to reorder them. Scroll over the two-row shelf to reach more shortcuts. Drag near either edge to scroll while reordering. |
| Groups | Hold a bookmark over the center of another until the two-icon preview appears, release, then name the group. Click a group to open it. Drag to reorder inside it, out to the shelf, or onto another group. Right-click a group to rename or ungroup it. |
| Clock | Choose 12- or 24-hour time and toggle seconds. The date follows your computer’s local time. |

Open **LiveTab → Details → Extension options** in `chrome://extensions`. Upload a playable video for offline use, or paste a direct video URL. LiveTab saves the remote video locally when its server permits the download and streams it otherwise. **Restore original wallpaper** changes only the background. Enable **Open bookmarks in a new tab** to make that your usual click behavior.

<details>
<summary>Wallpaper and clock settings</summary>

![LiveTab's wallpaper URL, file upload, clock and bookmark settings](docs/screenshots/settings.png)

</details>

## Privacy

Shortcuts and settings stay in the browser profile. Website icons, searches and remote wallpapers can make network requests. LiveTab requests `favicon` for Chrome’s cached icons, `search` for the default search engine and `unlimitedStorage` for local video storage. [Privacy and permissions](PRIVACY.md)

## Inside the extension

LiveTab uses Manifest V3, plain JavaScript, HTML and CSS. It runs directly from source without a build step.

| Files | Purpose |
| --- | --- |
| `manifest.json` | New-tab override, options page, icons and permissions |
| `newtab.*`, `site-icons.js` | Clock, search, shortcut shelf and icon resolution |
| `bookmarks.js`, `shelf.*`, `sorting.js` | Bookmark storage, folder menus and drag interactions |
| `startup.js`, `wallpaper.js` | First-frame display, video playback and pause/resume |
| `options.*`, `state.js` | Settings, URL validation, localStorage and IndexedDB |
| `assets/`, `icons/`, `docs/screenshots/` | Default wallpaper, extension branding and product captures |

## Project

Bug reports and feature ideas are welcome. [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

Developed by [md-suleiman](https://github.com/md-suleiman).
