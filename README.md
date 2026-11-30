# New Beginning International School timetable

Open the [school timetable](https://nbis-timetable.github.io/) to view the shared school schedule or build a personal timetable. Choose **Create timetable** to start a new scan. **My timetables** opens the library on this browser and device.

## Generate a timetable

1. Enter a version name, academic year and term. Choose a clear JPEG, PNG or WebP photo of the numbered teacher list. Each image can be up to 16 MiB and 32 megapixels.
2. Outline the numbered rows, names and subjects. Exclude the column headings. Check the grid lines, then choose **Read selected cells**.
3. Correct teacher rows and choose **Confirm teacher database**. Each new timetable starts with an empty roster.
4. Choose a photo for each weekday. **Use teacher photo** reuses the first image for Monday. Check the crop, row lines and printed period times. Review uncertain readings against the original.
5. Review all five days, then choose **Save and activate**. Use the class selector for grades 6–12, sections A and B.
6. Use **Library** to reopen, edit, rename, back up or delete personal versions. **View school timetable** opens the shared default.

Recognition runs on the device with bundled English and Mongolian OCR models. Small subscripts, shadows and faint grid lines can need correction. Original photos, drafts and corrections stay in the browser’s IndexedDB. People sharing a browser profile share that library. Clearing site data or using private browsing can erase it. **Private backup** downloads a JSON file containing the photos and personal schedule. Use **Import backup** to restore it on another device.

## Hosting and preview

GitHub Pages serves the static files in **main /docs** at the existing address. No API key, account, database or payment is needed to use the generator. GitHub automatically redeploys changes to the publishing branch. The shared default is **docs/timetable.json**. Personal saves and imports never write to this file.

For local preview, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` and open `http://127.0.0.1:8000/`. Keep the same browser and address to revisit saved timetables.
