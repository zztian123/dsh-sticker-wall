# Sticker wall

Keep the key moments from your conversations as stickers on a wall, and get back to the conversation each one came from.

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

## What a sticker keeps

- The excerpt you see in the save dialog, which you can trim or rewrite.
- An optional title, note, color, and folder.
- The owning Session id, the message id, and the Session title, so the wall can navigate back.

## Storage and scope

- Stickers live in one JSON document in the local DSH data directory — `sticky-notes/stickers.json` under `~/.dsh` by default, or inside the profile directory when the host provides one. They are not written into any Session log, so archiving, compaction, forking, or switching models does not affect them.
- Conversation text is read from the Session log only when the dialog opens, to prefill the excerpt; nothing is sent anywhere else.
- The Host half registers `/sticky-notes/api/*` on the same local web server that serves the GUI. Requests stay on this machine.
- The sidebar entry appears in the Web GUI. Disabling the bundle removes both the wall and the save action; the stored stickers stay on disk.

## Limitations

- Clicking a sticker opens the Session but does not scroll to the exact message; very old messages in a long conversation may need the search field or a manual scroll. The excerpt on the sticker is the durable copy of the point you kept.
- Folders are flat: no nesting, reordering, or cross-device sync.
- The excerpt is capped at 12,000 characters per sticker.
