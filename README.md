# Classframe

[![Classframe tests](https://github.com/nbis-timetable/nbis-timetable.github.io/actions/workflows/test.yml/badge.svg)](https://github.com/nbis-timetable/nbis-timetable.github.io/actions/workflows/test.yml) · [Release notes for v1.0.0](https://github.com/nbis-timetable/nbis-timetable.github.io/releases/tag/v1.0.0)

**[Open the timetable](https://nbis-timetable.github.io/)** · [Try a practice week](https://nbis-timetable.github.io/practice.html) · [Offline access](#offline-access) · [Roadmap](#roadmap) · [Run locally](#run-locally) · [Report a problem](https://github.com/nbis-timetable/nbis-timetable.github.io/issues)

Classframe turns photos of printed timetables into daily and weekly schedules. Students can check the current lesson, see what comes next and switch between English and Mongolian. Text recognition runs on the device, so the original photos stay in the browser.

**Монгол хэлээр** · Ангийнхаа хуваарийг өдөр, долоо хоногоор харах боломжтой. Хэлийг солихын тулд **Settings → Language → Монгол → Save settings** гэж сонгоорой.

## Who uses it

I built Classframe with Codex for students at New Beginning International School in Mongolia. The shared timetable covers 14 groups across grades 6–12, sections A and B. As of December 2026, I estimate that 10–50 people use the app.

The clock uses Ulaanbaatar time even if a device is set to a different time zone. The viewer handles split classes, different lunch periods and lessons that still need verification.

## Roadmap

I plan to add **multi-school support** so other schools can use Classframe without maintaining their own copy of the code. Today, the shared timetable is specific to New Beginning International School.

- **School profiles.** Make class names, bell times, lunch periods, working days and time zones configurable. Start with a second fictional school and check that switching schools keeps each schedule separate.
- **Better text recognition (OCR).** Improve how Classframe reads faint grid lines, small room numbers and mixed English and Mongolian text. Use fictional scans with known answers to measure errors and keep uncertain readings available for review.

## Offline access

1. Open [the school timetable](https://nbis-timetable.github.io/) with an internet connection. Wait for **Timetable ready offline** below the timetable.
2. Reopen the same address in the same browser. If the school server is unreachable, Classframe shows the last valid schedule and the time it was checked in Ulaanbaatar. Changes made by the school will appear after the next successful refresh.
3. For photo recognition without a connection, choose **Save scanner for offline use (7 MB)** while online. Wait for **Scanning ready offline**. Viewing the timetable does not require this download.

**Монгол хэлээр** · Интернэттэй үедээ хуваарийг нээгээд **Хуваарийг интернэтгүй үзэхэд бэлэн** гэсэн бичиг гарч ирэхийг хүлээгээрэй. Зураг таних бол **Зураг таних багцыг татах (7 МБ)** товчийг дарна уу.

Offline use requires a browser that supports service workers and site storage. Clearing site data removes offline files and can erase personal drafts. Back up personal timetables before clearing storage.

## Try a practice week

**[Open the interactive example](https://nbis-timetable.github.io/practice.html)** and try **Student export** to see which details stay private. Switch between English and Mongolian or change the class and day. The example uses four fictional tutors, five weekday grids and 40 lessons. It leaves your own library untouched.

To try the editor too, choose **Download practice file** on the example page. You can also [download the JSON file from GitHub](docs/examples/Classframe-demo.json).

1. Open [My timetables](https://nbis-timetable.github.io/?library) and select **Import backup**. Choose the example JSON file.
2. Open **Practice week · 9A & 9B**. Choose **9A** and look at Monday. Change the language under **Settings** to check the same timetable in both languages.
3. To inspect the practice sheets, go to **Library → Edit → Weekday photos → View photo**. **Rescan** lets you try the text recognition. Review any changes before saving.
4. Return to **Library → View school timetable** to see the shared schedule. If you previously selected a personal timetable, reopen it from **Library** to make it active again.

| Monday · 9A | English | Монгол |
| --- | --- | --- |
| 08:00–08:40 | Computer science | Компьютерын ухаан |
| 08:45–09:25 | Mathematics | Математик |
| 09:30–10:10 | History | Түүх |
| 10:20–11:00 | Chemistry | Хими |

## Create a timetable from photos

Classframe reads English and Mongolian text on the device using the bundled Tesseract models. You can review and correct the readings before saving. No account or API key is required.

1. Choose **Create timetable**, name the draft, then select **Save draft and open library**. Under **Drafts**, choose **Continue** and enter the academic year and term.
2. Choose a clear JPEG, PNG or WebP image of the numbered teacher list. Each image can be up to 16 MiB and 32 megapixels. Select the row numbers, names and subjects, excluding the headings.
3. Check the grid lines and choose **Read selected cells**. Correct the rows, then select **Confirm teacher database**. Start each new timetable with its own roster.
4. Add a photo for each weekday. If the first image also contains Monday’s lessons, choose **Use teacher photo**. Check the crop, row lines and period times. Faint lines and small room numbers can be hard to read.
5. Compare uncertain entries with the original. Mark all five days reviewed, check lunch settings, then choose **Save and activate**.

## Data and privacy

Personal schedules, source images and corrections stay in this browser’s IndexedDB. Anyone using the same browser profile can access them. Private browsing or clearing site data can erase them.

| Library action | What the file contains | How to use it |
| --- | --- | --- |
| **Private backup** | Personal timetable, roster and images | Keep it private. Use **Import backup** to restore it on another device. |
| **Export student timetable** | Approved subject names, class groups, periods, lunch and review flags, without the roster or images | Review the schedule and get permission before sharing. This export cannot restore a private timetable. |

Saving a personal version leaves the shared timetable unchanged. Only the fictional practice file belongs in the examples folder. Please keep real backups, names and photos out of public issues and pull requests.

## Run locally

From the repository root, start a local server with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open [localhost](http://127.0.0.1:8000/) or the [local practice page](http://127.0.0.1:8000/practice.html). Use the same browser, hostname and port to revisit local drafts. The live site and your local preview keep separate libraries.

Run the tests from the repository root with Node.js 24. No package installation is needed.

```sh
node --test
```

The tests cover both languages, the school clock, lunch periods, scan review, private and student exports, offline navigation and recovery after a failed timetable update. GitHub Actions also runs a [mobile-width browser check](checks/offline-browser.mjs) that takes Chrome offline, reloads the app and reconnects.

## Maintenance and contributions

I maintain [the deployed repository](https://github.com/nbis-timetable/nbis-timetable.github.io/commits/main/) as [@Cozu0205](https://github.com/Cozu0205). Recent fixes include [keeping keyboard focus when the clock updates](https://github.com/nbis-timetable/nbis-timetable.github.io/commit/fe805ba17bd192616449e00ff1c9f9bf4786911e) and [inferring lunch periods from the weekly grid](https://github.com/nbis-timetable/nbis-timetable.github.io/commit/4a0246ed8941778df7276dbbd56132e37e12c80d).

Use the [bilingual issue form](https://github.com/nbis-timetable/nbis-timetable.github.io/issues/new?template=problem.yml) to report a problem. Contributions in English and Mongolian are welcome. See [how to contribute](CONTRIBUTING.md) for examples and checks.

| If you want to change… | Start here |
| --- | --- |
| Subject names or student export fields | [public-schema.js](docs/public-schema.js) and [public-export.js](docs/public-export.js) |
| Photo scanning and grid alignment | [scanner.js](docs/scanner.js) and [scanner-geometry.js](docs/scanner-geometry.js) |
| Lesson timing and lunch | [clock.js](docs/clock.js) and [public-model.js](docs/public-model.js) |
| Offline files and schedule updates | [sw.js](docs/sw.js), [school-feed.js](docs/school-feed.js) and [offline.js](docs/offline.js) |
| Drafts and backups | [storage.js](docs/storage.js) and [manage.js](docs/manage.js) |

The current layout assumes five school days, a numbered teacher roster, grades 6–12 with A/B sections and the Asia/Ulaanbaatar time zone. A different school would need to review these assumptions and supply its own approved branding and data.

<details>
<summary>Maintainer instructions for updating the school schedule</summary>

GitHub Pages serves the `docs` directory on `main`. After reviewing a student export, run the following commands on a working branch. The first command replaces the local shared feed. Keep the original private backup outside the repository.

```sh
node update.mjs /path/to/reviewed-student-export/timetable.json
node --test
git diff -- docs/timetable.json
```

Review the changes before merging. Merging into the publishing branch updates the public site.

</details>

## License

The [MIT License](LICENSE) covers the original Classframe application code, tests, documentation and fictional example.

It does not grant rights to the school name, emblem (`docs/assets/brand.svg`) or shared timetable (`docs/timetable.json`). Supply your own approved branding and data for a separate deployment. The [Inter font](docs/assets/Inter-LICENSE.txt) and [OCR components and models](docs/ocr/) retain their own licenses and notices.
