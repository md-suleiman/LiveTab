# Changelog

## Current release

- Set the default wallpaper to a graphite wall with a slow sweep of light. The matching still appears while the video loads. Uploaded videos and custom URLs keep their existing settings.
- Open a shortcut only on a matched, stationary pointer release or an explicit keyboard command. Ignore replayed clicks, presses during a save and clicks that began on a moving tile.
- Cancel a drop back inside the original tile even when it was picked up in midair. Other tiles remain available as soon as the save finishes.
- Validate the full shortcut collection before writing. Preserve unreadable data and report the problem.
- Limit remote wallpaper caching to 32 MiB, validate video tracks and cancel superseded loads across options windows. Retain the last saved wallpaper on failure.
- Keep an older icon refresh from taking over a newer cache entry.
- Build the runtime ZIP in GitHub Actions and exercise it with browser, storage, media and seeded gesture tests.

## Earlier preview fixes

- Shortcuts open through a checked mouse gesture, keyboard command or focused accessibility action. Tiles and previews have no browser link destination.
- Track brief movements between frames, including a drag that comes back to the starting point. Interrupted gestures discard their permission to open a shortcut.
- Show both logos beside a small swap arrow. Dim the source, keep insertion lines inside the shelf and align the landing animation with the lifted logo.
- Check rendered artwork, wheel scrolling, interrupted presses and delayed clicks in Chromium.

## Earlier interaction fixes

- Only a matching press and release can activate a shortcut with the mouse. Dragging back to the starting point, losing capture or switching tabs cancels navigation.
- A line marks insertions and an arrow badge marks swaps. Passing over tiles leaves their positions unchanged. A swap moves only the selected pair.
- Bookmark, group and wallpaper forms show field-specific errors and focus the first invalid entry. Editing a clock preference in another tab preserves an unfinished video URL.
- Added Chromium regression tests that track navigation, sample tile coordinates during pointer gestures and check storage conflicts, validation and settings.

## Earlier shelf updates

- Drag to an edge to insert, release on the center to swap two tiles, or hold for about a second to group shortcuts. Distinct previews show the pending action.
- The shelf keeps the drag preview through a save. Changes from another tab are reconciled at drop or cancellation, with a warning if the saved order changed.
- Reuse loaded group thumbnails, ease wheel scrolling and tile movement, and respect reduced motion in menus, dialogs and groups.
- Refresh service artwork, including circular ChatGPT and unpadded Tinkercad icons. Adjust for visible image area and add a light edge to dark marks where needed.

- The shelf fills top to bottom in each column, starting below **+**. Resizing keeps the saved order.
- Dragging keeps the preview visible through the save and reuses loaded tiles and icons. Cancelling or encountering a conflicting change restores the saved layout.
- Pointer handling suppresses native link and image dragging. Group popups leave both shelf rows accessible for transfers.
- Website icons now favor service-specific artwork, site metadata and web app manifests. A fresh cache replaces older icons automatically. Logos and group previews keep their proportions within fixed bounds.
- Wallpaper playback follows tabs moved between windows and releases the captured frame after playback resumes.

## Earlier updates

- Center-hover folder creation, anchored folder popups and reversible drag sorting on both rows.
- Cross-tab bookmark updates, persistent icon caching and optional new-tab navigation.
- Chrome default-provider search and independent wallpaper restoration.

## Initial publication

- New-tab page with a looping wallpaper, first-frame poster and playback that follows tab and window activity.
- Local video uploads and direct video URLs with local caching where supported.
- Clock with 12- and 24-hour formats, optional seconds and a full local date.
- Google search, address navigation and a two-row shortcut shelf with drag ordering and favicon lookup.
- Installation, privacy and contribution documentation with screenshots from the running extension.
