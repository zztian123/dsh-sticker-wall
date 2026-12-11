/**
 * Sticker wall, Host half.
 *
 * A small durable store of user-collected key moments ("stickers") and daily
 * to-dos, plus the JSON endpoints the browser half uses to read and write them.
 * The Session log stays the source of truth for conversation content: this
 * plugin only caches an excerpt the user chose to keep, and each sticker keeps
 * the owning Session id and message id so the UI can navigate back.
 *
 * Storage is one JSON document in the local DSH data directory. It is
 * deliberately independent of the Session log: a sticker or to-do outlives
 * compaction, archiving, and model changes, and no Session event type is
 * invented.
 */

import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Route prefix owned by this plugin. */
const API = '/sticky-notes/api'

/** Hard cap for one request body. */
const MAX_BODY_BYTES = 1024 * 1024

/** Caps applied to stored text, so one record cannot bloat the store. */
const LIMITS = {
  title: 200,
  excerpt: 12000,
  note: 2000,
  folderName: 60,
  sessionTitle: 200,
  cwd: 1000,
  id: 120,
  todoText: 500,
}

/** Sticker accent palette ids accepted from the browser half. */
const COLORS = new Set(['amber', 'blue', 'green', 'violet', 'red', 'gray'])

/** Host rows this plugin needs: the browser HTTP carrier. */
export const inject = ['webServer']

/**
 * Directory that holds this plugin's data document.
 *
 * The profile directory is the user's durable per-profile area, and the same
 * area other bundles use for their own state. A host started without a profile
 * falls back to the DSH home directory.
 * @returns {string} absolute directory path.
 */
function dataDirectory() {
  const profile = typeof process.env.DSH_PROFILE_DIR === 'string' ? process.env.DSH_PROFILE_DIR.trim() : ''
  if (profile !== '') return profile
  const home = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  if (home !== '') return home
  return path.join(os.homedir(), '.dsh')
}

/**
 * Path of the store document.
 * @returns {string} absolute file path.
 */
function storeFile() {
  return path.join(dataDirectory(), 'sticky-notes', 'stickers.json')
}

/**
 * An empty store.
 * @returns {{ version: number, folders: unknown[], stickers: unknown[], todos: unknown[] }} the document.
 */
function emptyStore() {
  return { version: 2, folders: [], stickers: [], todos: [] }
}

/**
 * Coerce a value into a bounded single string.
 * @param {unknown} value - candidate.
 * @param {number} max - maximum length.
 * @returns {string} the bounded string, or an empty string.
 */
function text(value, max) {
  if (typeof value !== 'string') return ''
  return value.replace(/\r\n?/g, '\n').slice(0, max)
}

/**
 * Coerce a value into a bounded identifier.
 * @param {unknown} value - candidate.
 * @returns {string} the identifier, or an empty string.
 */
function id(value) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, LIMITS.id)
}

/**
 * Validate one sticker record read from disk.
 * @param {unknown} value - candidate record.
 * @param {Set<string>} folderIds - folder ids that currently exist.
 * @returns {object | null} the normalized record, or null when unusable.
 */
function normalizeSticker(value, folderIds) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const stickerId = id(value.id)
  const sessionId = id(value.sessionId)
  if (stickerId === '' || sessionId === '') return null
  const folderId = id(value.folderId)
  const createdAt = Number.isFinite(value.createdAt) ? value.createdAt : Date.now()
  const updatedAt = Number.isFinite(value.updatedAt) ? value.updatedAt : createdAt
  return {
    id: stickerId,
    sessionId,
    messageId: id(value.messageId),
    messageSeq: Number.isFinite(value.messageSeq) ? value.messageSeq : null,
    title: text(value.title, LIMITS.title),
    excerpt: text(value.excerpt, LIMITS.excerpt),
    note: text(value.note, LIMITS.note),
    color: COLORS.has(value.color) ? value.color : 'amber',
    folderId: folderId !== '' && folderIds.has(folderId) ? folderId : null,
    sessionTitle: text(value.sessionTitle, LIMITS.sessionTitle),
    cwd: text(value.cwd, LIMITS.cwd),
    createdAt,
    updatedAt,
  }
}

/**
 * Validate one folder record read from disk.
 * @param {unknown} value - candidate record.
 * @returns {object | null} the normalized record, or null when unusable.
 */
function normalizeFolder(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const folderId = id(value.id)
  const name = text(value.name, LIMITS.folderName).trim()
  if (folderId === '' || name === '') return null
  return {
    id: folderId,
    name,
    createdAt: Number.isFinite(value.createdAt) ? value.createdAt : Date.now(),
  }
}

/**
 * Whether a value is a real calendar date in `YYYY-MM-DD` form.
 * @param {unknown} value - candidate date key.
 * @returns {boolean} true for a valid date key.
 */
function validDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/**
 * Validate one to-do record read from disk.
 * @param {unknown} value - candidate record.
 * @returns {object | null} the normalized record, or null when unusable.
 */
function normalizeTodo(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const todoId = id(value.id)
  const todoText = text(value.text, LIMITS.todoText).trim()
  if (todoId === '' || todoText === '') return null
  const done = value.done === true
  return {
    id: todoId,
    text: todoText,
    note: text(value.note, LIMITS.note).trim(),
    dueDate: validDateKey(value.dueDate) ? value.dueDate : '',
    dueTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(value.dueTime) ? value.dueTime : '',
    done,
    createdAt: Number.isFinite(value.createdAt) ? value.createdAt : Date.now(),
    doneAt: done && Number.isFinite(value.doneAt) ? value.doneAt : null,
  }
}

/**
 * Validate a complete store document.
 * @param {unknown} value - parsed document.
 * @returns {{ version: number, folders: object[], stickers: object[], todos: object[] }} the normalized document.
 */
function normalizeStore(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return emptyStore()
  const folders = []
  const seenFolders = new Set()
  for (const candidate of Array.isArray(value.folders) ? value.folders : []) {
    const folder = normalizeFolder(candidate)
    if (folder === null || seenFolders.has(folder.id)) continue
    seenFolders.add(folder.id)
    folders.push(folder)
  }
  const stickers = []
  const seenStickers = new Set()
  for (const candidate of Array.isArray(value.stickers) ? value.stickers : []) {
    const sticker = normalizeSticker(candidate, seenFolders)
    if (sticker === null || seenStickers.has(sticker.id)) continue
    seenStickers.add(sticker.id)
    stickers.push(sticker)
  }
  const todos = []
  const seenTodos = new Set()
  for (const candidate of Array.isArray(value.todos) ? value.todos : []) {
    const todo = normalizeTodo(candidate)
    if (todo === null || seenTodos.has(todo.id)) continue
    seenTodos.add(todo.id)
    todos.push(todo)
  }
  return { version: 2, folders, stickers, todos }
}

/**
 * Read the store document, tolerating a missing, unreadable, or damaged file.
 * @returns {{ version: number, folders: object[], stickers: object[], todos: object[] }} the document.
 */
function loadStore() {
  try {
    const raw = fs.readFileSync(storeFile(), 'utf8')
    return normalizeStore(JSON.parse(raw))
  } catch {
    return emptyStore()
  }
}

/**
 * Write the store document durably.
 *
 * The write goes through a temp file so an interrupted write cannot leave a
 * half-written document in place. Windows refuses to replace an existing file
 * through `rename`, so the old document is removed first; its content is still
 * recoverable from the temp file if the process dies between the two steps.
 * @param {object} store - complete document to persist.
 */
function saveStore(store) {
  const file = storeFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temp, JSON.stringify(store, null, 2), 'utf8')
  try {
    fs.renameSync(temp, file)
  } catch {
    try {
      fs.rmSync(file, { force: true })
    } catch {
      // The destination is already gone; the rename below is what matters.
    }
    fs.renameSync(temp, file)
  }
}

/**
 * Serialize one JSON response.
 * @param {import('node:http').ServerResponse} response - response under construction.
 * @param {number} status - HTTP status.
 * @param {unknown} body - JSON-serializable value.
 */
function sendJson(response, status, body) {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  response.end(payload)
}

/**
 * Read and parse one JSON request body.
 * @param {import('node:http').IncomingMessage} request - incoming request.
 * @returns {Promise<object | null>} the parsed object, or null when absent or invalid.
 */
function readJsonBody(request) {
  return new Promise((resolve) => {
    const chunks = []
    let size = 0
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    request.on('data', (chunk) => {
      if (settled) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        finish(null)
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (settled) return
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (raw === '') {
        finish(null)
        return
      }
      try {
        const parsed = JSON.parse(raw)
        finish(parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null)
      } catch {
        finish(null)
      }
    })
    request.on('error', () => finish(null))
    request.on('aborted', () => finish(null))
  })
}

/**
 * Answer the one endpoint a browser half reads during boot.
 * @param {import('node:http').IncomingMessage} request - incoming request.
 * @param {import('node:http').ServerResponse} response - response.
 * @param {() => object} read - current document reader.
 */
function handleState(request, response, read) {
  if (request.method !== 'GET') {
    response.writeHead(405, { allow: 'GET' })
    response.end()
    return
  }
  sendJson(response, 200, read())
}

/**
 * Read one assistant message's text and its Session context.
 *
 * The Session log remains the source of truth; this read only produces the
 * excerpt a user is about to keep, so the browser half can show it before the
 * sticker is saved.
 * @param {object} ctx - Host context.
 * @param {string} sessionId - owning Session.
 * @param {string} messageId - durable message id.
 * @returns {Promise<{ excerpt: string, sessionTitle: string, cwd: string, seq: number | null, unavailable: boolean }>} the excerpt.
 */
async function readMessageExcerpt(ctx, sessionId, messageId) {
  const result = { excerpt: '', sessionTitle: '', cwd: '', seq: null, unavailable: false }
  const query = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined
  if (query === undefined || query === null) {
    result.unavailable = true
    return result
  }
  let snapshot
  try {
    snapshot = await query.readSession(sessionId)
  } catch {
    result.unavailable = true
    return result
  }
  result.cwd = text(snapshot?.session?.cwd, LIMITS.cwd)
  try {
    const title = await query.readTitle(sessionId)
    result.sessionTitle = text(title?.title, LIMITS.sessionTitle)
  } catch {
    // A title is presentation only; the excerpt below is the useful part.
  }
  const events = Array.isArray(snapshot?.events) ? snapshot.events : []
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === null || typeof event !== 'object' || event.type !== 'assistant/message') continue
    const message = event.data?.message
    if (message === null || typeof message !== 'object' || message.id !== messageId) continue
    const blocks = Array.isArray(message.content) ? message.content : []
    const parts = []
    for (const block of blocks) {
      if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
        parts.push(block.text)
      }
    }
    result.excerpt = text(parts.join('\n\n').trim(), LIMITS.excerpt)
    result.seq = Number.isFinite(event.seq) ? event.seq : null
    return result
  }
  return result
}

/**
 * Answer one message-preview request.
 * @param {object} ctx - Host context.
 * @param {URL} url - request URL.
 * @param {import('node:http').IncomingMessage} request - incoming request.
 * @param {import('node:http').ServerResponse} response - response.
 */
async function handleMessage(ctx, url, request, response) {
  if (request.method !== 'GET') {
    response.writeHead(405, { allow: 'GET' })
    response.end()
    return
  }
  const sessionId = id(url.searchParams.get('session'))
  const messageId = id(url.searchParams.get('message'))
  if (sessionId === '' || messageId === '') {
    sendJson(response, 400, { error: 'session and message are required' })
    return
  }
  try {
    sendJson(response, 200, await readMessageExcerpt(ctx, sessionId, messageId))
  } catch (error) {
    sendJson(response, 500, { error: error instanceof Error ? error.message : 'read failed' })
  }
}

/**
 * Upsert one sticker.
 * @param {object} ctx - Host context.
 * @param {object} store - current document.
 * @param {object} body - request body.
 * @returns {Promise<{ state: object } | { error: string }>} the updated document.
 */
async function upsertSticker(ctx, store, body) {
  const sessionId = id(body.sessionId)
  const excerpt = text(body.excerpt, LIMITS.excerpt).trim()
  let title = text(body.title, LIMITS.title).trim()
  const note = text(body.note, LIMITS.note).trim()
  if (sessionId === '') return { error: 'session is required' }
  if (excerpt === '' && title === '') return { error: 'an excerpt or a title is required' }
  const folderId = id(body.folderId)
  const folder = folderId === '' ? null : store.folders.find((entry) => entry.id === folderId) ?? null
  const messageId = id(body.messageId)
  const existingId = id(body.id)
  // One sticker per message: a save from a stale browser state updates the
  // record that already names this message instead of adding a duplicate.
  const existing = existingId !== ''
    ? store.stickers.find((entry) => entry.id === existingId) ?? null
    : messageId !== ''
      ? store.stickers.find((entry) => entry.sessionId === sessionId && entry.messageId === messageId) ?? null
      : null
  const timestamp = Date.now()
  let sessionTitle = text(body.sessionTitle, LIMITS.sessionTitle).trim()
  let cwd = text(body.cwd, LIMITS.cwd)
  if (sessionTitle === '' || cwd === '') {
    const query = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined
    if (query !== undefined && query !== null) {
      try {
        if (sessionTitle === '') {
          const titleSnapshot = await query.readTitle(sessionId)
          sessionTitle = text(titleSnapshot?.title, LIMITS.sessionTitle)
        }
      } catch {
        // A missing title only loses the card's secondary label.
      }
    }
  }
  if (title === '') {
    const firstLine = excerpt.split('\n').map((line) => line.trim()).find((line) => line !== '') ?? ''
    title = firstLine.slice(0, 60)
  }
  const record = {
    id: existing?.id ?? randomUUID(),
    sessionId,
    messageId,
    messageSeq: Number.isFinite(body.messageSeq) ? body.messageSeq : (existing?.messageSeq ?? null),
    title,
    excerpt,
    note,
    color: COLORS.has(body.color) ? body.color : 'amber',
    folderId: folder === null ? null : folder.id,
    sessionTitle,
    cwd,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
  }
  const stickers = existing === null
    ? [record, ...store.stickers]
    : store.stickers.map((entry) => (entry.id === existing.id ? record : entry))
  return { state: { version: 2, folders: store.folders, stickers, todos: store.todos } }
}

/**
 * Create or update one to-do.
 * @param {object} store - current document.
 * @param {object} body - request body.
 * @returns {{ state: object } | { error: string }} the updated document.
 */
function upsertTodo(store, body) {
  const todoText = text(body.text, LIMITS.todoText).trim()
  if (todoText === '') return { error: 'text is required' }
  const existingId = id(body.id)
  const existing = existingId === '' ? null : store.todos.find((entry) => entry.id === existingId) ?? null
  const record = {
    id: existing?.id ?? randomUUID(),
    text: todoText,
    note: text(body.note, LIMITS.note).trim(),
    dueDate: validDateKey(body.dueDate) ? body.dueDate : '',
    dueTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(body.dueTime) ? body.dueTime : '',
    done: existing?.done === true,
    createdAt: existing?.createdAt ?? Date.now(),
    doneAt: existing?.doneAt ?? null,
  }
  const todos = existing === null
    ? [record, ...store.todos]
    : store.todos.map((entry) => (entry.id === existing.id ? record : entry))
  return { state: { version: 2, folders: store.folders, stickers: store.stickers, todos } }
}

/**
 * Mark one to-do done or open.
 * @param {object} store - current document.
 * @param {string} todoId - to-do identity.
 * @param {boolean} done - requested state.
 * @returns {object} the updated document.
 */
function setTodoDone(store, todoId, done) {
  const timestamp = Date.now()
  return {
    version: 2,
    folders: store.folders,
    stickers: store.stickers,
    todos: store.todos.map((entry) => (
      entry.id === todoId
        ? { ...entry, done, doneAt: done ? timestamp : null }
        : entry
    )),
  }
}

/**
 * Register every endpoint this plugin owns.
 * @param {object} ctx - Host context.
 */
function registerRoutes(ctx) {
  let store = loadStore()
  const bundle = {
    /** Replace the in-memory document and persist it. */
    commit(next) {
      store = next
      saveStore(store)
      return store
    },
    /** Current document. */
    read() {
      return store
    },
  }

  const routes = [
    {
      path: `${API}/state`,
      handler: (request, response) => handleState(request, response, bundle.read),
    },
    {
      path: `${API}/message`,
      handler: async (request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost')
        await handleMessage(ctx, url, request, response)
      },
    },
    {
      path: `${API}/sticker`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        if (body === null) {
          sendJson(response, 400, { error: 'a JSON body is required' })
          return
        }
        try {
          const result = await upsertSticker(ctx, bundle.read(), body)
          if ('error' in result) {
            sendJson(response, 400, result)
            return
          }
          bundle.commit(result.state)
          sendJson(response, 200, result)
        } catch (error) {
          sendJson(response, 500, { error: error instanceof Error ? error.message : 'save failed' })
        }
      },
    },
    {
      path: `${API}/sticker/delete`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        const stickerId = id(body?.id)
        if (stickerId === '') {
          sendJson(response, 400, { error: 'id is required' })
          return
        }
        const current = bundle.read()
        const state = {
          version: 2,
          folders: current.folders,
          stickers: current.stickers.filter((entry) => entry.id !== stickerId),
          todos: current.todos,
        }
        bundle.commit(state)
        sendJson(response, 200, { state })
      },
    },
    {
      path: `${API}/folder`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        const name = text(body?.name, LIMITS.folderName).trim()
        if (name === '') {
          sendJson(response, 400, { error: 'name is required' })
          return
        }
        const current = bundle.read()
        const existingId = id(body?.id)
        const existing = existingId === '' ? null : current.folders.find((entry) => entry.id === existingId) ?? null
        const folder = {
          id: existing?.id ?? randomUUID(),
          name,
          createdAt: existing?.createdAt ?? Date.now(),
        }
        const folders = existing === null
          ? [...current.folders, folder]
          : current.folders.map((entry) => (entry.id === existing.id ? folder : entry))
        const state = { version: 2, folders, stickers: current.stickers, todos: current.todos }
        bundle.commit(state)
        sendJson(response, 200, { state })
      },
    },
    {
      path: `${API}/folder/delete`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        const folderId = id(body?.id)
        if (folderId === '') {
          sendJson(response, 400, { error: 'id is required' })
          return
        }
        const current = bundle.read()
        const state = {
          version: 2,
          folders: current.folders.filter((entry) => entry.id !== folderId),
          stickers: current.stickers.map((entry) => (
            entry.folderId === folderId ? { ...entry, folderId: null, updatedAt: Date.now() } : entry
          )),
          todos: current.todos,
        }
        bundle.commit(state)
        sendJson(response, 200, { state })
      },
    },
    {
      path: `${API}/todo`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        if (body === null) {
          sendJson(response, 400, { error: 'a JSON body is required' })
          return
        }
        const result = upsertTodo(bundle.read(), body)
        if ('error' in result) {
          sendJson(response, 400, result)
          return
        }
        bundle.commit(result.state)
        sendJson(response, 200, result)
      },
    },
    {
      path: `${API}/todo/done`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        const todoId = id(body?.id)
        if (todoId === '') {
          sendJson(response, 400, { error: 'id is required' })
          return
        }
        const current = bundle.read()
        if (!current.todos.some((entry) => entry.id === todoId)) {
          sendJson(response, 404, { error: 'to-do not found' })
          return
        }
        const state = setTodoDone(current, todoId, body?.done === true)
        bundle.commit(state)
        sendJson(response, 200, { state })
      },
    },
    {
      path: `${API}/todo/delete`,
      handler: async (request, response) => {
        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }
        const body = await readJsonBody(request)
        const todoId = id(body?.id)
        if (todoId === '') {
          sendJson(response, 400, { error: 'id is required' })
          return
        }
        const current = bundle.read()
        const state = {
          version: 2,
          folders: current.folders,
          stickers: current.stickers,
          todos: current.todos.filter((entry) => entry.id !== todoId),
        }
        bundle.commit(state)
        sendJson(response, 200, { state })
      },
    },
  ]

  for (const route of routes) {
    ctx.effect(
      () => ctx.webServer.register({ kind: 'exact', path: route.path, handler: route.handler }),
      `sticky-notes: ${route.path}`,
    )
  }
}

/**
 * Plugin entry: register the sticker endpoints.
 * @param {object} ctx - Host context.
 */
export function apply(ctx) {
  registerRoutes(ctx)
}
