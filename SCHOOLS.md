# Running Classframe for multiple schools

GitHub Pages can serve the public NBIS timetable and the personal library as before. For private schools, run the included Node server on a dedicated origin. It serves the same app from `docs/` plus a same-origin API. It uses Node's built-in HTTP, crypto and SQLite modules. There are no production packages to install and no default accounts.

## Run locally

Use a current Node.js 24 release (24.2 or later). Run these Bash commands in the repository root. The optional `CLASSFRAME_DB` defaults to `var/classframe.sqlite`. Use the same path for the operator and server commands.

```bash
node server/admin.mjs init
read -r -s -p "Password for the new operator-created account: " school_password
printf '\n'
printf '%s' "$school_password" | node server/admin.mjs add-user coordinator
unset school_password
node server/admin.mjs create-school academy coordinator server/example-school.json
node server/http.mjs
```

Open [the local app](http://127.0.0.1:8000/), sign in as `coordinator` and select **Example Academy**. The [example profile](server/example-school.json) is fictional. It uses Blue and Gold classes, Tokyo time and a Saturday in place of Friday. Each new school starts with no timetable. The account named in the creation command becomes its first administrator.

The server listens on loopback. Set `PORT` to change the default of 8000. With the default configuration, use the exact address `http://127.0.0.1:8000`, including the numeric host. Plain HTTP is for local testing only.

## Accounts and membership

The operator is someone with access to the server's command line and database. Only the operator can create accounts or schools, reset passwords, or disable them. Use lowercase usernames of 2–64 characters starting with a letter or digit. Remaining characters may also include a dot, underscore or hyphen. Use unique passwords of 12–256 characters. Supply a password through standard input as above. Keep credentials out of command arguments, shell history and source control.

Repeat `add-user` for each account. The command prints an account ID. A user can also get their ID by selecting their username after signing in. In **Members**, a school administrator enters that ID and selects a role. Check the intended recipient before assigning access. There is no global user directory or self-registration in the app.

| Role in the selected school | View settings and student timetable | Publish a reviewed student export | Edit settings and manage members |
| --- | --- | --- | --- |
| Viewer | Yes | No | No |
| Publisher | Yes | Yes | No |
| Administrator | Yes | Yes | Yes |

Membership in one school grants no access to another. An account can hold different roles in different schools. Everyone can still open the public NBIS timetable. An administrator can update roles or remove members through **Members**. Keep at least one active administrator in every school.

Additional operator commands follow. Replace the example names with provisioned accounts. Pipe a new password into `password` the same way as `add-user`.

```sh
node server/admin.mjs grant academy editor publisher
node server/admin.mjs grant academy student viewer
node server/admin.mjs disable-user student
node server/admin.mjs enable-user student
node server/admin.mjs disable-school academy
node server/admin.mjs enable-school academy
node server/admin.mjs revoke-sessions
```

Resetting a password or disabling an account invalidates that account's sessions. Disabling a school blocks access to its data while retaining memberships and history. Re-enabling restores those memberships. `revoke-sessions` signs out every account. Use it after restoring an older database or when rotating server access.

## School settings and publication

**Schools** on the public timetable opens local student files. Those files are readable by anyone who has a copy and stay on the device after sign-out. They grant no membership. Use **Export student timetable** for the private publication steps below. The server validates that export against the selected school's own profile and rejects files containing an embedded profile.

1. Copy the example JSON to a private location. Set `name`, `nameMn` (use an empty string if unnecessary), `timeZone` (IANA name), `classes`, `weekdays`, `periods` and `lunch`. Create another school with `node server/admin.mjs create-school SCHOOL_ID ADMIN_USERNAME /private/profile.json`. The ID is a stable URL identifier of up to 48 lowercase letters, digits or hyphens, starting with a letter or digit. `nbis` is reserved for the public school. Use a non-sensitive ID since links can appear in browser history.
2. Set one to seven school days in ascending order from Monday (0) to Sunday (6). Use 1–200 unique classes and 1–50 unique period IDs. Labels start with a letter or digit and can contain spaces, dots, hyphens and underscores, up to 32 characters. Use 24-hour times (`HH:MM`). Lunch maps class names to period IDs. Leave it empty (`{}`) when unnecessary. Administrators can revise these values under **School settings**.
3. Select the school and choose **New personal draft**. Check the destination and enter a name. **Save draft on this device** rechecks access and the current format before copying the school name, class labels, zone, weekdays, periods and lunch rules to a blank personal draft. The draft contains no server identifier, members or published schedule. It remains on the device after sign-out. Alternatively, choose **Other school format** in the library or use [a custom draft](http://127.0.0.1:8000/?new&custom) and enter the format manually. The draft is independent of the server and does not grant school access. Use a numbered roster and one grid of periods per scheduled day. Check the class labels, subjects, rooms and times against the original. Custom scans preserve whole-cell readings and skip the NBIS color and subscript classifier. Complete configured class names take priority, including lists such as `Blue + Gold`. Compact codes are only interpreted when all associated classes exist in the format.
4. After review, save and activate the personal version, then choose **Export student timetable**. Use a year such as `2026–2027` and a one- or two-digit term. Only [approved subjects and categories](docs/public-schema.js) are available for publication. Unrecognized subjects and uncertain entries become review flags. Verify these before publishing.
5. Return to **View school timetable**, select the intended school, and choose **Publish timetable**. Select the student JSON, check the current and proposed terms, review classes with no lessons, expand the days, check the school name and ID, and confirm. Replacing the file resets the confirmation. Identical formats can be used at different schools, so check the contents against the destination before approving. The schedule request including its JSON wrapper is limited to 1 MiB. Each accepted upload creates a new school-specific revision. Keep a private copy of each approved export for republication.

The app validates a selected file locally before transmission. The server independently checks the account, role, school, current revision and allowed fields. Private backups, extra fields, rosters, arbitrary subject text and photographs are rejected. Class and period names must match the destination. Times may vary by day. Explicit lunch assignments and published period times take precedence over school defaults.

If two people edit or publish concurrently, the later stale request must be reviewed again. If a settings change would invalidate the active schedule, keep compatible settings or deliberately check **Archive** and publish a replacement. Archiving removes the active schedule from the viewer and preserves the prior revision in the database. There is no member-facing history endpoint.

## Deployment, migration and recovery

- **Hosting.** Use one Node process on a private machine with a persistent local SQLite volume. Terminate TLS at a trusted reverse proxy on a dedicated hostname. Set `CLASSFRAME_ORIGIN=https://classes.example.org` to the exact external origin without a trailing slash, use the site root, preserve the original `Host` and `Origin` headers and proxy all paths to loopback. Disable proxy caching for `/api/`. Avoid logging request bodies, cookies and school identifiers. Rate-limit sign-in at the edge as well as in the app. The app counts the proxy's address and does not trust forwarded client addresses.
- **Files.** Set `CLASSFRAME_DB` to a private path outside `docs/` and the public checkout, for example `/srv/classframe/data/classframe.sqlite`. Restrict access to the service account. The built-in server serves an explicit public file list. Never expose the repository root or database directory with a static server. Protect disks, logs and backups under the school's data retention policy. The SQLite file is not encrypted by the app.
- **Existing data.** Initialization and server startup create schema version 1 transactionally. Repeated starts preserve existing records and add missing indexes on session expiry and account ID. No data conversion is needed. The process rejects a newer schema. There is no import of NBIS, local drafts or photos into SQLite. Existing school backups use personal schema 2 and student schema 1. Custom drafts use personal schema 3 and export student schema 2 with an explicit weekday per day. A compatible Monday–Friday school can also accept a schema 1 student export. `update.mjs` remains for the **public NBIS feed only**.
- **Changing origins.** Personal data is scoped to a browser profile and origin. On the same origin the existing IndexedDB library continues to work. On another host or port, export each saved version with **Private backup**, then use **Import backup** on the new origin. Finish any unsaved drafts on the original site first. Do not place those files in `docs/` or send them to the publication API. Signing out leaves personal data in the browser. Use separate browser profiles on shared computers.
- **Back up.** Run `node server/admin.mjs backup /private/backups/classframe-2026-12-21.sqlite` with a fresh destination. It uses SQLite's online backup API, clears session records in the copy, checks database integrity and refuses to overwrite a file. Use only a completed, successful backup. Keep the original database and a tested recovery copy before upgrades.
- **Restore.** Stop the server. Copy the verified backup to a new private path. Point `CLASSFRAME_DB` at that copy and run `node server/admin.mjs init` followed by `node server/admin.mjs revoke-sessions`. Review accounts and reapply password resets, disables and membership removals since the backup before restoring public access. Start the server and verify both an allowed account and a denied one. Retain the previous file until recovery is confirmed.

## Access checks and tests

School requests use an opaque HttpOnly, SameSite=Strict cookie with an eight-hour expiry. HTTPS deployments use a Secure, host-only cookie. The database stores salted scrypt password hashes and session token digests. The API accepts same-origin JSON writes and checks current membership inside the same transaction as each operation. A direct request for a school outside the account's memberships returns 404. An authenticated member with an insufficient role receives 403.

The browser sends the account ID it displayed in `X-Classframe-Account` on school requests. A different signed-in account receives a conflict response and the app refreshes. This header never grants access. A member list request (`GET /api/schools/{id}/members`) returns a school-specific ETag. Include that exact value in `If-Match` when adding, changing or removing a member. The server checks the current administrator role first. An omitted precondition returns 428 and a stale list returns 412. Fetch the current list and review the roles again before saving.

The browser checks membership at load, on returning to the tab, on reconnection and every minute while visible. Revocation applies to the next server request. Already rendered content can remain visible until the next check. Private school responses use `no-store` and bypass the service worker. The app clears protected views on loss of access or connectivity and broadcasts sign-in changes to other open tabs. Reconnect to confirm sign-out. Printed copies, downloads and screenshots cannot be revoked.

Run `node --test` in Node 24. With [the CI browser setup](CONTRIBUTING.md#check-photo-recognition), run `node checks/schools-browser.mjs`. It uses an in-memory database and fictional accounts, checks permissions across schools and inspects browser storage. No production credentials are required.
