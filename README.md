# Classframe

[![Classframe tests](https://github.com/nbis-timetable/nbis-timetable.github.io/actions/workflows/test.yml/badge.svg)](https://github.com/nbis-timetable/nbis-timetable.github.io/actions/workflows/test.yml) · [Release notes for v1.0.0](https://github.com/nbis-timetable/nbis-timetable.github.io/releases/tag/v1.0.0)

**[Open the timetable](https://nbis-timetable.github.io/)** · [Schools](https://nbis-timetable.github.io/?schools) · [Try a practice week](https://nbis-timetable.github.io/practice.html) · [School accounts](#school-accounts) · [Offline access](#offline-access) · [Run locally](#run-locally) · [Report a problem](https://github.com/nbis-timetable/nbis-timetable.github.io/issues)

Classframe turns photos of printed timetables into daily and weekly schedules. Students can check the current lesson, see what comes next and switch between English and Mongolian. Text recognition runs on the device, so the original photos stay in the browser.

**Монгол хэлээр** · Ангийнхаа хуваарийг өдөр, долоо хоногоор харах боломжтой. Хэлийг солихын тулд **Settings → Language → Монгол → Save settings** гэж сонгоорой.

## Who uses it

I built Classframe with Codex for students at New Beginning International School in Mongolia. The shared timetable covers 14 groups across grades 6–12, sections A and B. As of December 2026, I estimate that 10–50 people use the app.

The NBIS clock uses Ulaanbaatar time even if a device is set to a different time zone. The viewer handles split classes, different lunch periods and lessons that still need verification.

## Switch schools without an account

1. Tap **Schools** at the top of the public timetable. Choose [Try example](https://nbis-timetable.github.io/?student#example) for the fictional **Example Academy**.
2. Switch between **Blue** and **Gold** and select **Saturday**. Each school file remembers its class in this browser. **Use this format** starts a blank personal draft with that calendar, time zone, classes, lunch and periods.
3. To practice sharing, select **Schools → Download sample**. Then choose **Open school file**, select the downloaded JSON, review it and tap **Save and open**. To create your own file, select **My timetables → Share school file** on a saved version.
4. Return to [Schools](https://nbis-timetable.github.io/?schools) to reopen a saved file, remove a copy, or switch back to the public NBIS timetable.

Files up to 1 MiB stay in this browser and work offline after the app is saved. A local file link works only where that file has been saved. Send the JSON to share an approved timetable. Only open files from people you trust. Anyone with the file can read it, and Classframe cannot verify the sender. Opening the same file twice reuses the saved copy. If a timetable changes, open the updated file and remove the old copy when you no longer need it.

**Монгол хэлээр** · **Сургуулиуд → Жишээг үзэх** гэж сонгоод Blue, Gold ангиудын Бямба гарагийн хуваарийг харна уу. **Энэ загварыг ашиглах** товчоор ижил загвартай хоосон ноорог үүсгэнэ. **Сургуулийн файл нээх** товчоор итгэдэг эх сурвалжаас авсан файлаа сонгож, шалгаад хадгална уу. Энэ хувь зөвхөн тухайн хөтөчид хадгалагдах бөгөөд автоматаар шинэчлэгдэхгүй.

## School accounts

The GitHub Pages site serves the public NBIS timetable, school files and personal library. A school operator can also [run Classframe with school accounts](SCHOOLS.md) using Node.js 24 and SQLite. Private schools require a connection. The operator creates accounts and schools. There are no default credentials.

1. On the school server, select **Sign in** and use your issued account. Use the **School** menu to switch between your schools and public NBIS. Your permissions can differ by school.
2. Open **School details** to see the classes, days, time zone and bell times. To join a school, select your username and share your **Account ID** with that school's administrator.
3. **New personal draft** offers to copy the current school’s format into a blank timetable on your device. It copies the school name, classes, calendar, time zone, bell times and lunch settings. Only confirm on a device you trust. The timetable, member list and permissions stay on the server.
4. Publishers and administrators can review and publish a student export. The preview shows the destination, the current term if available, the proposed term, review flags and any classes without lessons. Verify the file against the school’s own records, especially when two schools use similar formats.
5. Administrators can also edit **School settings** and **Members**. If another editor has changed the list, reopen it and review their changes before trying again.
6. Sign out before sharing a browser. Signing out leaves the browser's personal drafts and photos in place. Use a separate browser profile for personal work on a shared computer.

**Монгол хэлээр** · Сургуулийн сервер дээр **Нэвтрэх** товчийг дарж, **Сургууль** цэснээс сургуулиа сонгоно уу. Хаалттай хуваарийг үзэхэд интернэт шаардлагатай. Хувийн ноорог, зураг энэ хөтөчид үлдэнэ.

## Roadmap

The [fictional benchmark](CONTRIBUTING.md#check-photo-recognition) measures OCR on different layouts, small room numbers, shadows and noisy images. Additional examples of challenging layouts can help improve recognition. Use invented data and keep uncertain readings available for review.

## Offline access

1. Open [the school timetable](https://nbis-timetable.github.io/) with an internet connection. Wait for **Timetable ready offline** below the timetable.
2. Reopen the same address in the same browser. If the school server is unreachable, Classframe shows the last valid schedule and the time it was checked in Ulaanbaatar. Changes made by the school will appear after the next successful refresh.
3. For photo recognition without a connection, choose **Save scanner for offline use (7 MB)** while online. Wait for **Scanning ready offline**. Viewing the timetable does not require this download.

**Монгол хэлээр** · Интернэттэй үедээ хуваарийг нээгээд **Хуваарийг интернэтгүй үзэхэд бэлэн** гэсэн бичиг гарч ирэхийг хүлээгээрэй. Зураг таних бол **Зураг таних багцыг татах (7 МБ)** товчийг дарна уу.

Offline access covers the public NBIS timetable, school files, personal library and fictional examples. It requires a browser that supports service workers and site storage. Clearing site data removes offline files and can erase personal drafts. Back up personal timetables before clearing storage.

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

1. Choose **Create timetable** and name the draft. For a different school, select **Customize the NBIS format for another school** and enter the school's settings. Select **Save draft and open library**. Under **Drafts**, choose **Continue** and enter the academic year and term.
2. Choose a clear JPEG, PNG or WebP image of the numbered teacher list. Each image can be up to 16 MiB and 32 megapixels. Select the row numbers, names and subjects, excluding the headings.
3. Check the grid lines. Leave **Text language** on **English + Монгол** for mixed print. You can also select a single language for the roster and each weekday. The standard NBIS weekday format requires English for the Latin class codes. Choose **Read selected cells**. Correct the rows, then select **Confirm teacher database**. Start each new timetable with its own roster.
4. Add a photo for each scheduled day. For a batch, assign each photo to its day and confirm the crop on each sheet. The selected language carries over to the next sheet. If the first image also contains the first day's lessons, choose **Use teacher photo**. Check the crop, row lines and period times. Faint lines and small room numbers can be hard to read.
5. In **Review schedule**, use **Check OCR first** to find low scores, second readings, unclear grids and ambiguous marks. In **Edit**, select **View scanned cell** to see the original crop for a new scan. Use **Source photo** for older scans and to check surrounding cells. The OCR score is a recognition hint. Even high scores can confuse similar letters or digits. **Edit** shows the whole-cell reading when a separate room reading or code correction changed it. Check small rooms, merged cells and faint marks against **Source photo**. Mark every scheduled day reviewed, check lunch settings, then choose **Save and activate**.

On custom sheets, Classframe compares labels with that school's classes. It can recover missing spaces and visually identical Cyrillic and Latin letters when the match is unique. It can also try different contrast settings for an unreadable label or small room number. Check suggestions against the photo. **Whole-cell OCR** shows the initial reading when it differs from the suggestion.

For best results, fill the frame with the grid, avoid glare and keep the period headings visible. Use **Rotate 90°** to make the rows upright. The scanner can read horizontal and vertical time ranges. If it cannot read a time, compare the printed heading with the prior definition before filling it in. If the prior times match the photograph, choose **Use prior times** for an unreadable heading. Always confirm the period times yourself.

## Data and privacy

Personal schedules, source images and corrections stay in this browser’s IndexedDB. Anyone using the same browser profile can access them, including any school formats that you explicitly copied. Private browsing or clearing site data can erase them. The optional school server stores accounts, sessions, memberships, school profiles and published student timetable revisions. Private API responses are excluded from the offline cache.

| Library action | What the file contains | How to use it |
| --- | --- | --- |
| **Private backup** | Personal timetable, roster and images | Keep it private. Use **Import backup** to restore it on another device. |
| **Share school file** | Student timetable and, for a custom school, its names, class labels and format. No teacher records, room fields or photos. | Check school and class labels for sensitive information. Open the file under **Schools**. |
| **Export student timetable** | Approved subject names, class groups, periods, lunch and review flags, without the roster or images | For publishing on the school server or updating the NBIS feed. Only the NBIS format can also open directly under **Schools**. |

Saving a personal version leaves the shared timetable unchanged. Keep the examples folder limited to fictional data. Please keep real backups, names and photos out of public issues and pull requests.

## Run locally

For the public site and personal library, start a local server with Python 3 from the repository root. To test accounts and private schools, follow the [school server setup](SCHOOLS.md#run-locally) instead.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open [localhost](http://127.0.0.1:8000/) or the [local practice page](http://127.0.0.1:8000/practice.html). Use the same browser, hostname and port to revisit local drafts. The live site and your local preview keep separate libraries.

Run the tests from the repository root with Node.js 24. No package installation is needed.

```sh
node --test
```

The tests cover school permissions, direct API requests, profile formats, both languages, clock and lunch handling, image processing, exports and offline recovery. GitHub Actions also checks [school switching and publishing](checks/schools-browser.mjs), [mobile offline access](checks/offline-browser.mjs) and [real offline OCR](checks/ocr-browser.mjs). See [Check photo recognition](CONTRIBUTING.md#check-photo-recognition) to run the browser checks and benchmark.

## Maintenance and contributions

I maintain [the deployed repository](https://github.com/nbis-timetable/nbis-timetable.github.io/commits/main/) as [@Cozu0205](https://github.com/Cozu0205). Recent fixes include [keeping keyboard focus when the clock updates](https://github.com/nbis-timetable/nbis-timetable.github.io/commit/fe805ba17bd192616449e00ff1c9f9bf4786911e) and [inferring lunch periods from the weekly grid](https://github.com/nbis-timetable/nbis-timetable.github.io/commit/4a0246ed8941778df7276dbbd56132e37e12c80d).

Use the [bilingual issue form](https://github.com/nbis-timetable/nbis-timetable.github.io/issues/new?template=problem.yml) to report a problem. Contributions in English and Mongolian are welcome. See [how to contribute](CONTRIBUTING.md) for examples and checks.

| If you want to change… | Start here |
| --- | --- |
| Subject names or student export fields | [public-schema.js](docs/public-schema.js) and [public-export.js](docs/public-export.js) |
| Photo scanning and grid alignment | [scanner.js](docs/scanner.js), [scanner-image.js](docs/scanner-image.js) and [scanner-geometry.js](docs/scanner-geometry.js) |
| Lesson timing and lunch | [clock.js](docs/clock.js) and [public-model.js](docs/public-model.js) |
| Offline files and schedule updates | [sw.js](docs/sw.js), [school-feed.js](docs/school-feed.js) and [offline.js](docs/offline.js) |
| Drafts and backups | [storage.js](docs/storage.js) and [manage.js](docs/manage.js) |
| School files and the offline switcher | [student-file.js](docs/student-file.js) and [student-library.js](docs/student-library.js) |
| School profiles, accounts and permissions | [School server guide](SCHOOLS.md), [profile.js](docs/profile.js), [school-access.js](docs/school-access.js) and [server](server/) |

The scanner still expects a numbered teacher roster and a grid of periods for each day. Each school's format can specify its own classes, days, time zone, periods and lunch settings.

<details>
<summary>Maintainer instructions for updating the school schedule</summary>

GitHub Pages serves the `docs` directory on `main`. Use this workflow only for an approved public NBIS student export. After reviewing it, run the following commands on a working branch. The first command replaces the public feed. Keep private school data and original backups outside the repository.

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
