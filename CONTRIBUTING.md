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

## Check offline changes

Use a local test profile. Open the app while the server is running and wait for **Timetable ready offline**. Stop the local server, then reload the timetable, the library and the practice page. The saved school timetable should include a warning and its last successful check time. Restart the server and reload to confirm the warning clears.

Keep new static dependencies in the service worker’s file list. Bump the app cache version when changing that list. Bump the OCR cache version when replacing scanner models or runtime files. Never cache private backups or arbitrary requests.

## Submit a change

Before opening a pull request, review the changed files. The repository intentionally ignores unlisted paths. Add narrow exceptions for new source files and tests. Keep personal backups, generated schedules and debug photos outside the repository.

Explain the problem, the change and how you checked it. For visual changes include a screenshot using only the practice data. The [roadmap](README.md#roadmap) describes the next areas of work.
