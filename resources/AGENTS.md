# Project Records: guide for AI agents

This folder is the complete data store for the Project Records desktop app.
Everything is plain JSON and ordinary files, so an agent with access to this
computer can read and update projects directly, without using the app's window.
The app rewrites this guide every time it starts.

## Layout

```
ProjectRecords/
  AGENTS.md                 this guide
  accounts.json             usernames and hashed secrets   (do not edit)
  session.json              who is signed in right now     (do not edit)
  users/<username>/
    projects.json           all of that person's projects  (read and write)
    settings.json           their layout, style and colors (read and write)
    files/<projectId>/...   pictures and files attached to a project
```

## projects.json

```json
{
  "version": 2,
  "projects": [
    {
      "id": "p1765432100000",
      "name": "Build the garden shed",
      "description": "Free text.",
      "priority": "High",
      "deadline": "2027-03-01",
      "status": "active",
      "createdAt": "2026-12-03T10:00:00.000Z",
      "updatedAt": "2026-12-03T10:00:00.000Z",
      "tasks": [
        { "id": "t1", "text": "Order timber", "done": true,
          "subtasks": [ { "id": "s1", "text": "Get two quotes", "done": false } ] }
      ],
      "notes": "Free text.",
      "links": [ { "id": "l1", "label": "Plans", "url": "https://example.com" } ],
      "fields": [ { "id": "f1", "name": "Budget", "value": "400" } ],
      "files": [ { "id": "a1", "name": "sketch.png", "file": "sketch.png", "size": 12345,
                   "addedAt": "2026-12-03T10:00:00.000Z" } ]
    }
  ]
}
```

Field rules:

- `id`: unique within the file. Letters, numbers, `-` and `_` only. Never change an existing id.
- `priority`: exactly `"High"`, `"Medium"` or `"Low"`.
- `deadline`: `"YYYY-MM-DD"`, or `""` for none.
- `status`: `"active"` (on the board) or `"archived"` (in Records, shown frozen).
- `tasks[].done` and `subtasks[].done`: `true` when ticked.
- `links[].url`: must start with `http://`, `https://` or `mailto:`.
- `files[].file`: a file name that exists in `users/<username>/files/<project id>/`.
  To attach a file, copy it into that folder and add an entry here.

The app is forgiving: missing ids, dates and optional fields are filled in when it loads.

## How to make changes safely

1. Read `projects.json`, change only what you were asked to change, and keep every other project exactly as it was.
2. Write the whole file back as valid UTF-8 JSON. If you can, write to a temporary file in the same folder and rename it over `projects.json`, so the app never reads half a file.
3. Set `updatedAt` on any project you changed to the current time in ISO 8601.
4. If the app is open it notices the change within a second and redraws. No restart is needed.
5. The last write wins. If the person is editing in the app at the same moment, their next change will overwrite yours, so re-read the file before each edit instead of reusing an old copy.
6. Deleting a project is permanent. Prefer setting `"status": "archived"` unless the person clearly asked for deletion.

## Using the window instead

If you operate the app through its window, every control has a text label or an
accessible name. Useful ones: `+ New project`, the `Active` and `Records` tabs,
`Search projects`, the layout buttons (`Bento`, `Masonry`, `List`, `Boxes`),
and on each project `Edit`, `Focus`, `Send to records` and `Add a task and press Enter`.
Each project element carries a `data-project-id` attribute matching its `id` here.
