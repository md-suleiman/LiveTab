# Contributing to LiveTab

Use a bug report for reproducible behavior or a feature request to describe a change. Include the Chrome version, operating system and LiveTab version for bugs. Remove private shortcut URLs and local paths from screenshots and logs.

For code changes, load the repository as an unpacked extension in a separate Chrome profile. Keep the change focused and describe how you tested it. Use sample shortcuts and keep browser data, backups and personal screenshots out of commits.

- Check an empty installation, keyboard editing and the embedded options page.
- For shelf changes, test edge insertion, a quick center swap and a one-second center hold. Check both rows, horizontal scrolling, cancelled drops and group transfers. Compare shortcut IDs and order after a reload and in another open tab.
- For icon changes, check the actual artwork at several display scales. Verify the source, offline fallback and cache refresh.
- For wallpaper changes, check a local upload, a direct URL, tab switching and restoring the original wallpaper.

Only submit assets you have permission to distribute. Include the source, author, applicable terms and required attribution for any third-party material.

## Browser tests

The runtime has no dependencies. To run the regression suite, use Python 3.10 or newer in a virtual environment from the repository root.

```sh
python -m pip install playwright Pillow
python -m playwright install chromium
python -B tests/test_stability.py -v
```

The suite loads LiveTab into a fresh temporary Chromium profile. It creates 48 synthetic shortcuts and serves click destinations on a temporary loopback port. It never opens your normal Chrome profile. Set the environment variable `LIVETAB_EXTENSION` to an extracted release directory to check the packaged build instead.

The tests sample tile rectangles on animation frames, check actual navigation requests and use browser mouse input to swap, insert, group and cancel. They also simulate missing events, capture failure and unavailable storage. Pillow checks screenshot pixels for the target, lifted icon and group thumbnails. The suite also measures the first frames of the landing animation. Tests and their dependencies stay out of the release ZIP.

Run `python -B tests/stress.py` for seeded mouse input with 60 synthetic links and three groups. The test prints the seed and failing case for replay. Set `LIVETAB_COUNT` for the number of paths, `LIVETAB_SEED` for the random seed, `LIVETAB_SCALE` for the device scale factor and `LIVETAB_HEADED=1` to see the browser. Frame timing can vary by machine.

Run `python tools/package.py` to validate the manifest and referenced files and create `build/LiveTab.zip` from the runtime allowlist. GitHub Actions checks JavaScript syntax and runs both suites against an extracted copy on Windows.
