# Project Records

A customizable desktop organizer for projects, tasks and notes.
Copyright (c) 2026 Space Wize Enterprise, By TheSpaceWize. All rights reserved.

## Run it

```
npm install
npm start          # the desktop app
npm run web        # preview in a browser at http://localhost:5178 (no attachments)
npm run dist       # build the Windows installer into dist/
```

## Where things are

| Path | What it is |
| --- | --- |
| `main.js` | Desktop side: accounts, files on disk, attachments, backups |
| `preload.js` | The short list of things the page may ask `main.js` to do |
| `app/index.html`, `app/styles.css` | The page and all styling |
| `app/js/util.js` | Shared helpers, the project shape, reading old backups |
| `app/js/api.js` | The only door to stored data (desktop files, or localStorage in a browser) |
| `app/js/theme.js` | Colors, styles, layouts, contrast checks |
| `app/js/projects.js` | The board and the four layouts |
| `app/js/editor.js` | New/Edit project dialog and the first-project tour |
| `app/js/settings.js` | Settings, backup and bringing in old data |
| `app/js/auth.js` | First-run setup, sign in, reset |
| `resources/AGENTS.md` | Guide for AI agents, copied into the data folder on every start |

## AI helpers and the `records` command

`cli/records.js` is a command-line tool for AI helpers (such as Grok Bot with
"Execution on this computer" on) and scripts. On every start the app writes a
launcher, `records.cmd`, into the data folder, so no Node install is needed:

```
"%USERPROFILE%\ProjectRecords\records.cmd" help
```

It shares `core/store.js` with the app: every change takes a lock, keeps a backup,
bumps a revision number and is written to `changes.log`. Settings has a page with
a ready-made message to give the helper, and shows its recent changes.

## Data

Everything is stored in `ProjectRecords` in the user's home folder
(`C:\Users\<name>\ProjectRecords`) as plain JSON plus attached files.
`resources/AGENTS.md` documents the format.

Passwords and the 4-digit reset code are stored hashed, never as text.
The reset code locks for five minutes after five wrong tries.

## Bringing in data from the original website

In the old site click **Backup Data**, then in the app open
**Settings > Bring in a backup** and choose `project_records_backup.txt`.
Projects are added; nothing already in the app is replaced.

## Later: the paid web app

The page never touches storage directly, only `PR.api` in `app/js/api.js`.
A hosted version swaps that one file for calls to a server with real accounts.
