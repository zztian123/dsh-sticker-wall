# Sticker wall

Keep the key moments from your conversations as stickers on a wall, and keep the day’s to-dos in the same place.

## Install

Requires DeepSeek Harness 0.2.1 or newer.

```sh
dsh plugin add dsh-sticker-wall
```

Or open **Plugins → Add plugin** and enter `dsh-sticker-wall`. Enable the bundle after installation; the sidebar entry appears in the Web GUI.

## Where it lives

- **Left sidebar**: a sticker glyph above Schedules opens the wall.
- **AI replies**: hover a finalized reply and choose **Save this reply** (the bookmark glyph in the reply's action row). An already-saved reply shows a filled bookmark; click it to edit the sticker.
- **Sticker wall**: search, filter by folder, edit, delete, and click a sticker to open its Session.
- **To-dos**: switch to the **To-dos** tab in the wall to plan the day.

## What a sticker keeps

- The excerpt you see in the save dialog, which you can trim or rewrite.
- An optional title, note, color, and folder.
- The owning Session id, the message id, and the Session title, so the wall can navigate back.

## To-dos

- Type a task in the quick-add row, choose an optional date and time, and press **Add**.
- Items are grouped by **Overdue**, **Today**, **Tomorrow**, **Later**, and **Unscheduled**; a summary at the top counts today’s open and completed items.
- Check a circle to complete an item; completed items collapse under **Done**. Each row can be edited inline or deleted.
- Dates are stored as local calendar dates (`YYYY-MM-DD`) plus an optional `HH:mm` time, so “today” follows the user’s clock rather than a stored UTC instant.
- This is a planning surface, not a notification service: it does not send system notifications or wake an agent. Scheduled prompts belong to the Schedules feature.

## Storage and scope

- Stickers and to-dos live in one JSON document in the local DSH data directory — `sticky-notes/stickers.json` under `~/.dsh` by default, or inside the profile directory when the host provides one. The current document version is 2; older sticker-only documents load unchanged and gain an empty to-do list. They are not written into any Session log, so archiving, compaction, forking, or switching models does not affect them.
- Conversation text is read from the Session log only when the dialog opens, to prefill the excerpt; nothing is sent anywhere else.
- The Host half registers `/sticky-notes/api/*` on the same local web server that serves the GUI. Requests stay on this machine.
- The sidebar entry appears in the Web GUI. Disabling the bundle removes the wall, the save action, and the to-do list; the stored data stays on disk.

## Limitations

- Clicking a sticker opens the Session but does not scroll to the exact message; very old messages in a long conversation may need the search field or a manual scroll. The excerpt on the sticker is the durable copy of the point you kept.
- Folders are flat: no nesting, reordering, or cross-device sync.
- To-dos are a flat, local list: no projects, recurrence, sub-tasks, or device sync.
- The excerpt is capped at 12,000 characters per sticker, and a to-do at 500 characters.

