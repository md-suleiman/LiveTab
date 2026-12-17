<img src="icons/128.png" width="64" height="64" alt="LiveTab icon">

# LiveTab

A little motion behind your everyday tabs.

![Chrome extension](https://img.shields.io/badge/Chrome-extension-3867A6) ![Manifest V3](https://img.shields.io/badge/Manifest-V3-39584D)

LiveTab opens each new tab with a soft sweep of light across a graphite wall, the local time and a two-row shelf of shortcuts. Search with Chrome’s default provider, type an address or open a saved site. New installations start with an empty shelf.

![LiveTab’s graphite wallpaper with the clock, search field and empty shortcut shelf](docs/screenshots/new-tab.png)

## Install in Chrome

1. Download [LiveTab.zip](https://github.com/md-suleiman/LiveTab/releases/latest/download/LiveTab.zip) and extract it into a folder you intend to keep. A clone of this repository also works.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Open a new tab and accept Chrome’s change prompt if shown. If another extension controls the new tab, disable that extension first.

**Updating an existing installation?** Keep the same Chrome profile and folder. The default wallpaper changes to graphite. Your custom wallpaper, shortcuts and preferences stay in your profile. Replace the extension files in place, click **Reload** on the LiveTab card in `chrome://extensions`, then open a fresh tab. Removing the extension can erase its local data.

## Make it yours

| On the new tab | What you can do |
| --- | --- |
| Wallpaper | The bundled still appears while the muted video loads. Playback pauses on an inactive tab or window and resumes when you return. |
| Search | Press Enter to search with Chrome’s default provider. Enter a website address to go there directly. |
| Shortcuts | Click **+** to add a name and URL. Right-click to edit or remove a tile. Press **Enter** or **Space** to open a focused tile and **F2** to edit it. Ctrl-click or middle-click opens a separate tab. |
| Layout | The first shortcut sits below **+**. Each column fills from top to bottom. Turn the mouse wheel over the shelf to scroll sideways. |
| Move | Drag to an edge or gap. A thin line marks where the shortcut will land. Hold near either end to scroll, or press **Esc** to cancel. |
| Swap | Drop on the center when the two logos appear side by side with **⇄**. Only those two tiles trade places. This also works inside a group. |
| Group | Hold a shortcut still over another’s center for about a second. When the two miniature logos appear, release and enter a name. Hold on a group until **+** appears to add a shortcut. |
| Manage groups | Click to open. Drag shortcuts within the popup, onto the shelf or into another group. Right-click a group to rename it or return its shortcuts to the shelf. |
| Clock | Choose 12- or 24-hour time and toggle seconds. The date follows your computer’s local time. |

The shelf stays still while you aim. The original shortcut dims so you can see where you started. Release to move the tiles. A quick center drop can swap whole groups on the shelf. Moving between the shelf and an open group always inserts the shortcut. Groups stay one level deep. You can pick up a moving tile again. To open it, click once it has settled.

Open **LiveTab → Details → Extension options** in `chrome://extensions`. Upload a playable video for offline use, or paste a direct video URL. LiveTab can save remote videos up to 32 MiB locally. Larger videos and playback-only links stream from the host. A new selection supersedes any earlier load, including one started in another options window. **Restore original wallpaper** brings back the graphite wall and keeps your other settings. Enable **Open bookmarks in a new tab** to make that your usual click behavior.

<details>
<summary>Wallpaper and clock settings</summary>

![LiveTab's wallpaper URL, file upload, clock and bookmark settings](docs/screenshots/settings.png)

</details>

## Privacy

Shortcuts and settings live in your Chrome profile. Changes appear in other open LiveTab tabs. LiveTab has no analytics and does not read your Chrome bookmarks.

Icon lookups can contact a site, its image host or Google’s favicon service. Searches and remote wallpapers also use the network. See [Privacy and permissions](PRIVACY.md) for details.

## Inside the extension

LiveTab uses Manifest V3, plain JavaScript, HTML and CSS. It runs directly from source without a build step.

| Files | Purpose |
| --- | --- |
| `manifest.json` | New-tab override, options page, icons and permissions |
| `newtab.*`, `site-icons.js` | Page layout, clock, search, website icons and caching |
| `bookmarks.js`, `shelf.*`, `sorting.js` | Shortcut storage, shelf layout, groups and drag interactions |
| `startup.js`, `wallpaper.js` | First-frame display, video playback and pause/resume |
| `options.*`, `state.js` | Settings, URL validation, localStorage and IndexedDB |
| `tests/`, `tools/package.py` | [Browser tests and packaging](CONTRIBUTING.md#browser-tests) for the unpacked release |
| `assets/`, `icons/`, `docs/screenshots/` | Default wallpaper, extension branding and product captures |

## Project

Bug reports and feature ideas are welcome. [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

Developed by [md-suleiman](https://github.com/md-suleiman).
