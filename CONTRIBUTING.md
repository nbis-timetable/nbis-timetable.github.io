# Contributing to Classframe

You can help by reporting a confusing translation, testing the timetable on a phone, or improving the code. English and Mongolian reports are welcome.

Алдаа мэдээлэхдээ [жишээ хуваарь](https://nbis-timetable.github.io/practice.html) ашиглаарай. Хүний нэр, холбоо барих мэдээлэл, сургуулийн эх зураг, хувийн нөөц файлаа нийтлэхгүй байхыг хүсье.

## Reproduce a problem

1. Try the [practice week](https://nbis-timetable.github.io/practice.html). Choose a language, class and day.
2. Note the device type, browser and exact steps. Explain what you saw and what you expected.
3. Search [existing issues](https://github.com/nbis-timetable/nbis-timetable.github.io/issues) before [opening a report](https://github.com/nbis-timetable/nbis-timetable.github.io/issues/new?template=problem.yml). Use fictional examples. Public reports should never contain a real backup, school photo, roster or contact details.

For example, on Monday in the practice week, 9A starts with Computer science and 9B starts with History. Switch between English and Mongolian, then choose **Student export**. The subjects and times should stay consistent and the tutor names should disappear.

## Test a change

Follow the [local setup](README.md#run-locally). Use a branch for one change at a time. Try to reproduce the issue with the smallest possible test and run `node --test` from the repository root with Node.js 24.

- **Translation changes** should cover both input languages and preserve unfamiliar labels for review.
- **Scanning changes** should use invented data. Include the expected cells and describe what the old reading missed.
- **Timetable changes** should check lesson boundaries and the school time zone. Keep class groups distinct from individual users.
- **Export changes** should verify that private names, images and room numbers stay out of the public file.
- **School changes** should exercise direct requests using separate schools and accounts. Test read and write permissions, revoked access, unsupported fields, stale revisions and the original public NBIS path. Keep all fixtures fictional.

## Check photo recognition

Run `node --test test/scanner.test.mjs` for the image, grid and extraction tests. For real OCR, use Node.js 24, Python 3, Google Chrome and the same Playwright package as CI. The browser check starts its own local server and uses a fresh profile.

```sh
npm install --no-save --no-package-lock --ignore-scripts --no-audit --no-fund playwright-core@1.62.1
node checks/ocr-browser.mjs
node checks/ocr-browser.mjs --benchmark
node checks/offline-browser.mjs
node checks/schools-browser.mjs
```

The browser checks accept `CHROME_PATH` if you have Chromium, for example `CHROME_PATH=/usr/bin/chromium node checks/ocr-browser.mjs`. The OCR check saves the scanner, takes the browser offline and reads the practice roster and Monday sheet using the suggested crop. It asserts the roster fields, time ranges, lessons, empty cells and review status. It also tests rotated source crops, saved days on cancellation, same-language worker reuse and a fresh worker after a language change. In a separate check, a repeated identical sheet must require no new recognition jobs. A fresh browser profile checks language selection, worker cleanup after a missing model, a successful retry and manual period corrections.

The 25-sheet benchmark reports mismatches for the roster, all five practice days and 19 generated sheets with varied type, subscripts, contrast, vertical headings in both directions, shadows, noise, JPEG downsampling and custom class labels. It measures the largest suggested corner error in source pixels, then uses the known crop to isolate recognition. As in the editor, prior period definitions are available. It scores the suggested fields before supplying the correct IDs and times to continue. Compare the following on the same machine, browser and fonts over several runs.

- `correct / filled` counts matching roster fields or lesson codes. Code comparisons ignore spaces and case. The six custom fixtures include multi-word class names, hyphenated codes and Mongolian labels.
- `assigned` counts custom readings that resolve to the expected class using the tested checkout’s parser. `wrongClass` counts nonempty assignments that differ from the expected class. Inspect both to catch incorrect matches even if a reading looks right.
- `empty / blanks` counts expected blanks with no returned text. `falseBlanks` counts printed lessons incorrectly accepted as verified blanks.
- `times` counts columns with the correct period ID and both times. `calls` counts recognition jobs including retries. `reused` counts exact matches with identical OCR settings in the same worker’s bounded in-memory cache. The benchmark starts a new worker per sheet. `ms` measures elapsed time per sheet including calibration, worker startup and automated UI interactions.

The final JSON summary gives matching and total counts as pairs. To compare revisions, run the same script by absolute path from each checkout’s root so it serves that revision’s `docs/`. Use the reported differences to inspect regressions. The benchmark permits recognition mismatches so difficult inputs remain measurable. Its synthetic scores do not estimate accuracy on real phone photos.

When updating Tesseract.js, run the OCR and offline browser checks. The image helper sends grayscale PGM data directly to the bundled reader. The startup script in `docs/scanner-worker.js` uses the worker’s initialization messages to close it on failure, before the library exposes a termination handle. Check both behaviors against the new runtime.

## Check school files

Run `node --test test/profiles.test.mjs test/offline.test.mjs` and `node checks/offline-browser.mjs`. The browser check stops the server and tries the [Example Academy school file](docs/examples/Example-Academy.json), class switching, a blank draft from its format, import, duplicate detection, removal and invalid links. It also checks that a private school link takes precedence over local options. Keep local file identifiers in the URL fragment and student data out of the shared feed cache.

## Check private schools

Run `node --test test/schools.test.mjs test/profiles.test.mjs` and `node checks/schools-browser.mjs`. The browser check starts an isolated local Node server with a temporary in-memory database. It covers switching roles between schools, reviewing a student export, copying a format into a private draft, conflicting membership changes, replacing a file during review, switching accounts during edits, signing out across tabs and reconnecting after losing access. See [the server guide](SCHOOLS.md) for manual testing.

## Check offline changes

Use a local test profile. Open the app while the server is running and wait for **Timetable ready offline**. Stop the local server, then reload the timetable, the library and the practice page. The saved school timetable should include a warning and its last successful check time. Restart the server and reload to confirm the warning clears.

Keep new static dependencies in the service worker’s file list and the server’s public asset list. Bump the app cache version when changing that list. Bump the OCR cache version when replacing scanner models or runtime files. Keep API requests, private schedules and backups out of the cache.

## Submit a change

Before opening a pull request, review the changed files. The repository intentionally ignores unlisted paths. Add narrow exceptions for new source files and tests. Keep personal backups, generated schedules and debug photos outside the repository.

Explain the problem, the change and how you checked it. For visual changes include a screenshot using only the practice data. The [roadmap](README.md#roadmap) describes the next areas of work.
