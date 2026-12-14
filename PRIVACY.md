# Privacy and permissions

LiveTab has no account system, analytics, advertising or developer-operated backend.

## In your Chrome profile

LiveTab starts with no shortcuts or groups. It stores shortcut IDs, names, URLs, order, group membership, opening behavior, clock preferences and wallpaper settings in `localStorage`. Wallpaper settings can include a video URL, a file name and a small JPEG preview. Uploaded videos and downloaded remote videos live in IndexedDB. A temporary random ID in local storage coordinates wallpaper changes across options windows. Open LiveTab tabs in the same profile share these changes. LiveTab does not send them to Chrome Sync.

Deleting a shortcut removes its shelf entry. A cached icon may remain after deletion. Replacing a locally saved wallpaper schedules the previous video for deletion. **Restore original wallpaper** affects the background only. Uninstalling LiveTab can remove its local data.

### Icon cache

LiveTab keeps up to 256 icon entries in Cache Storage, keyed by site origin and recognized service. Where Chrome allows it, the cache holds a small PNG and display hints based on the icon’s dimensions, transparency and brightness. If the site restricts access to pixels, LiveTab keeps the image URL and Chrome’s HTTP cache determines when another request is needed. Display checks run locally on the icon and do not sample the wallpaper. LiveTab normally checks for a newer icon on the next lookup after seven days. It retries some low-resolution or failed refreshes sooner and keeps a usable cached image during refresh.

## When LiveTab contacts another service

| Action | Destination and data |
| --- | --- |
| Open a tab with the default wallpaper | The bundled video and poster load from the extension. Any saved shortcuts can trigger the icon requests below. |
| Display a recognized service | LiveTab can request a fixed artwork URL from the service or its image host. It selects the service locally, including when several products share a domain. |
| Find a site icon | LiveTab can request the site’s HTTPS homepage, same-origin web app manifest and icon files. If needed, it can check Chrome’s local favicon cache using the full shortcut URL and send the hostname to Google’s favicon service. External icon lookups omit the saved path, query and fragment. |
| Submit a text search | Chrome sends the query to your configured search provider. Entering an address or opening a shortcut navigates directly to the destination. |
| Set a remote wallpaper | The extension requests the video URL from its host. LiveTab limits its local copy to 32 MiB. Larger videos and videos that only allow playback stream from the host. Uploading a local file avoids contacting a video host. |

Icon discovery skips external lookups for IP literals, single-label hosts and common local suffixes such as `.local` and `.internal`. This check uses the hostname, so a private site with a public-looking domain can still trigger requests.

External services receive normal connection information, including your IP address. Icon discovery requests omit the referrer. Homepage and manifest requests omit credentials. Ordinary image and video requests follow Chrome’s cookie and privacy settings.

## Requested permissions

- **search** delegates typed searches to Chrome’s default provider.
- **favicon** gives the extension access to Chrome’s cached favicon images.
- **unlimitedStorage** supports storing large videos in the extension’s IndexedDB. Disk space still limits storage.

LiveTab declares no host permissions, bookmarks permission, content scripts or background service worker. Chrome’s cross-origin rules limit which sites allow metadata and image data to be read. All executable code ships with the extension.
