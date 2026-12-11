# Privacy and permissions

LiveTab has no account system, analytics, advertising or developer-operated backend.

## In your Chrome profile

LiveTab keeps shortcut names, URLs, order, folder contents, opening behavior, clock preferences and wallpaper settings in localStorage. Wallpaper settings can include the supplied video URL, a file name and a small JPEG preview. Uploaded videos and downloadable remote videos live in IndexedDB. Settings are shared between LiveTab tabs in the same profile. They are not sent to Chrome Sync by LiveTab.

Deleting a shortcut removes its saved entry. Replacing a locally saved wallpaper schedules the old video for deletion. **Restore original wallpaper** affects the background only. Readable icon images are cached locally by site origin. LiveTab refreshes cached images after seven days when possible and limits the disk cache to 256 entries. Uninstalling LiveTab removes its extension storage.

## When LiveTab contacts another service

| Action | Destination and data |
| --- | --- |
| Open a tab with the default wallpaper | The bundled video and poster load from the extension. Any saved shortcuts can trigger the icon requests below. |
| Display a shortcut | Recognized brands can request fixed image URLs from GitHub, Google or jsDelivr. Fallbacks check Chrome’s local favicon service using the shortcut URL, request the site's own `/favicon.ico`, and can send its hostname to Google’s favicon service. The site request can also occur for local addresses. Remote icon URLs omit the saved path and query. |
| Submit a text search | Chrome sends the query to your configured search provider. Entering an address or opening a shortcut navigates directly to the destination. |
| Set a remote wallpaper | The extension requests the video URL from its host. If it cannot cache the download, new tabs stream from that host. Uploading a local file avoids contacting a video host. |

External services receive normal connection information, including your IP address. Image requests suppress the referrer. Chrome’s cookie and privacy settings govern browser requests.

## Requested permissions

- **search** delegates typed searches to Chrome’s default provider.
- **favicon** gives the extension access to Chrome’s cached favicon images.
- **unlimitedStorage** supports storing large videos in the extension’s IndexedDB. Disk space still limits storage.

LiveTab declares no host permissions, content scripts or background service worker. It executes packaged JavaScript. Optional brand images are loaded at runtime from [Dashboard Icons](https://dashboardicons.com/), [selfh.st Icons](https://selfh.st/icons/) and [LobeHub Icons](https://lobehub.com/icons).

selfh.st distributes its icon collection under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). LiveTab references the hosted images. The release ZIP includes the LiveTab icon and bundled wallpaper.
