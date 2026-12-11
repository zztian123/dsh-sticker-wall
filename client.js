/**
 * Sticky notes, browser half.
 *
 * Three surfaces share one durable store read through this plugin's own Host
 * endpoints:
 *
 * 1. `sidebar.panellist` — the sidebar entry that selects the wall panel.
 * 2. `main` — the sticker wall itself: folders, search, and cards that open
 *    the Session a sticker was collected from.
 * 3. `conversation.chat.assistant-actions` — the per-reply "save" action, with
 *    the save/edit dialog in `shell.overlay`.
 *
 * Conversation text is never folded here: the Host reads the excerpt from the
 * Session log and the dialog only edits the copy the user keeps.
 */

window.__ModuleLoader__.load({
  id: 'dsh-sticker-wall',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    /** Locale namespace owned by this plugin. */
    const NS = 'sticky-notes'

    /** Relative endpoint base, resolved against the page's own origin. */
    const API_BASE = 'sticky-notes/api/'

    /** Accent palette; the stored value is the id, never a raw color. */
    const COLORS = [
      { id: 'amber', accent: 'var(--dsw-static-amber-500, #f59e0b)' },
      { id: 'blue', accent: 'var(--dsw-static-blue-500, #3b82f6)' },
      { id: 'green', accent: 'var(--dsw-static-green-500, #22c55e)' },
      { id: 'violet', accent: 'var(--dsw-static-violet-400, #a78bfa)' },
      { id: 'red', accent: 'var(--dsw-static-red-400, #f25a5a)' },
      { id: 'gray', accent: 'var(--dsw-static-neutral-400, #a2a4a6)' },
    ]

    /** English copy. */
    const en = {
      'panel.title': 'Sticker wall',
      'panel.hint': 'Keep key moments from any conversation, and plan the day’s to-dos in the same wall.',
      'wall.search': 'Search titles, excerpts, or sessions',
      'wall.searchTodos': 'Search to-dos',
      'wall.newFolder': 'New folder',
      'wall.all': 'All',
      'wall.unfiled': 'Unfiled',
      'wall.untitled': 'Untitled session',
      'wall.total': '{n} stickers',
      'wall.empty.title': 'No stickers yet',
      'wall.empty.body': 'Hover an AI reply and choose “Save this reply” to pin the part worth keeping.',
      'wall.empty.search': 'No stickers match this search',
      'wall.empty.folder': 'This folder is empty',
      'wall.error.title': 'Could not load stickers',
      'wall.error.retry': 'Retry',
      'wall.error.jump': 'That conversation could not be opened',
      'wall.error.save': 'Could not save the change',
      'wall.error.delete': 'Could not delete the sticker',
      'wall.confirm.delete': 'Delete this sticker?',
      'wall.delete': 'Delete',
      'wall.cancel': 'Cancel',
      'wall.edit': 'Edit',
      'wall.editFolder': 'Rename folder',
      'dialog.excerpt': 'Excerpt',
      'dialog.excerpt.placeholder': 'The part worth keeping…',
      'dialog.excerpt.loading': 'Reading this reply…',
      'dialog.excerpt.failed': 'Could not read the reply. Paste the key part instead.',
      'dialog.title': 'Title',
      'dialog.title.placeholder': 'Name this key point (optional)',
      'dialog.folder': 'Folder',
      'dialog.note': 'Note',
      'dialog.note.placeholder': 'Why is this worth keeping? (optional)',
      'dialog.color': 'Color',
      'dialog.save': 'Save',
      'dialog.saving': 'Saving…',
      'dialog.cancel': 'Cancel',
      'dialog.close': 'Close',
      'dialog.saveTitle': 'Save to sticker wall',
      'dialog.editTitle': 'Edit sticker',
      'dialog.needContent': 'Add an excerpt or a title first',
      'dialog.failed': 'Could not save. Try again.',
      'dialog.folderTitle': 'New folder',
      'dialog.folderEditTitle': 'Rename folder',
      'dialog.folderName': 'Folder name',
      'dialog.folderPlaceholder': 'For example, Project A',
      'dialog.folderNeedName': 'Enter a folder name',
      'dialog.folderDelete': 'Delete folder',
      'dialog.folderDeleteConfirm': 'Delete this folder? Its stickers move to Unfiled.',
      'dialog.saveFolder': 'Save folder',
      'pin.save': 'Save this reply',
      'pin.saved': 'Saved — click to edit',
      'color.amber': 'Amber',
      'color.blue': 'Blue',
      'color.green': 'Green',
      'color.violet': 'Violet',
      'color.red': 'Coral',
      'color.gray': 'Graphite',
      'tabs.stickers': 'Stickers',
      'tabs.todos': 'To-dos',
      'todo.addPlaceholder': 'Add a to-do, e.g. Send the weekly report',
      'todo.add': 'Add',
      'todo.summary': '{open} open today · {done} done',
      'todo.reminderNote': 'Grouped by date; no system notification is sent.',
      'todo.group.overdue': 'Overdue',
      'todo.group.today': 'Today',
      'todo.group.tomorrow': 'Tomorrow',
      'todo.group.later': 'Later',
      'todo.group.unscheduled': 'Unscheduled',
      'todo.group.done': 'Done',
      'todo.empty.title': 'Nothing on the list yet',
      'todo.empty.body': 'Add a to-do above to collect the day’s tasks here.',
      'todo.dueToday': 'Today',
      'todo.dueTomorrow': 'Tomorrow',
      'todo.allDay': 'All day',
      'todo.open': 'Mark open',
      'todo.done': 'Mark done',
      'todo.edit': 'Edit to-do',
      'todo.save': 'Save',
      'todo.cancel': 'Cancel',
      'wall.error.todo': 'Could not save the to-do',
      'time.justNow': 'just now',
      'time.minutes': '{n} min ago',
      'time.hours': '{n} h ago',
      'time.yesterday': 'yesterday',
      'time.days': '{n} d ago',
    }

    /** Chinese copy. */
    const zh = {
      'panel.title': '贴纸墙',
      'panel.hint': '收藏会话里的关键点，也把当天的待办汇总在这里。',
      'wall.search': '搜索标题、摘录或会话',
      'wall.searchTodos': '搜索待办',
      'wall.newFolder': '新建文件夹',
      'wall.all': '全部',
      'wall.unfiled': '未分类',
      'wall.untitled': '未命名会话',
      'wall.total': '共 {n} 张',
      'wall.empty.title': '还没有贴纸',
      'wall.empty.body': '把鼠标移到 AI 的回复上，点「收藏这条回复」，就能把关键内容钉在这里。',
      'wall.empty.search': '没有匹配的贴纸',
      'wall.empty.folder': '这个文件夹还是空的',
      'wall.error.title': '贴纸读取失败',
      'wall.error.retry': '重试',
      'wall.error.jump': '打不开这个会话',
      'wall.error.save': '保存失败，请重试',
      'wall.error.delete': '删除失败，请重试',
      'wall.confirm.delete': '删除这张贴纸？',
      'wall.delete': '删除',
      'wall.cancel': '取消',
      'wall.edit': '编辑',
      'wall.editFolder': '重命名文件夹',
      'dialog.excerpt': '摘录',
      'dialog.excerpt.placeholder': '这段话就是你要留住的关键点…',
      'dialog.excerpt.loading': '正在读取这条回复…',
      'dialog.excerpt.failed': '读取原文失败，可以直接粘贴关键段落。',
      'dialog.title': '标题',
      'dialog.title.placeholder': '给这个关键点起个标题（可选）',
      'dialog.folder': '文件夹',
      'dialog.note': '备注',
      'dialog.note.placeholder': '为什么值得留住？（可选）',
      'dialog.color': '颜色',
      'dialog.save': '收藏',
      'dialog.saving': '保存中…',
      'dialog.cancel': '取消',
      'dialog.close': '关闭',
      'dialog.saveTitle': '收藏到贴纸墙',
      'dialog.editTitle': '编辑贴纸',
      'dialog.needContent': '先写一点摘录或标题',
      'dialog.failed': '保存失败，请重试',
      'dialog.folderTitle': '新建文件夹',
      'dialog.folderEditTitle': '重命名文件夹',
      'dialog.folderName': '文件夹名称',
      'dialog.folderPlaceholder': '例如：项目 A',
      'dialog.folderNeedName': '请输入文件夹名称',
      'dialog.folderDelete': '删除文件夹',
      'dialog.folderDeleteConfirm': '删除这个文件夹？里面的贴纸会移到未分类。',
      'dialog.saveFolder': '保存文件夹',
      'pin.save': '收藏这条回复',
      'pin.saved': '已收藏，点击编辑',
      'color.amber': '琥珀',
      'color.blue': '湖蓝',
      'color.green': '薄荷',
      'color.violet': '紫藤',
      'color.red': '珊瑚',
      'color.gray': '石墨',
      'tabs.stickers': '贴纸',
      'tabs.todos': '待办',
      'todo.addPlaceholder': '添加待办，例如：提交周报',
      'todo.add': '添加',
      'todo.summary': '今天 {open} 项待办 · 已完成 {done}',
      'todo.reminderNote': '按日期汇总，不会发送系统通知。',
      'todo.group.overdue': '已逾期',
      'todo.group.today': '今天',
      'todo.group.tomorrow': '明天',
      'todo.group.later': '之后',
      'todo.group.unscheduled': '未安排',
      'todo.group.done': '已完成',
      'todo.empty.title': '今天还没有待办',
      'todo.empty.body': '在上面添加一项，把今天的任务汇总在这里。',
      'todo.dueToday': '今天',
      'todo.dueTomorrow': '明天',
      'todo.allDay': '全天',
      'todo.open': '标记未完成',
      'todo.done': '标记完成',
      'todo.edit': '编辑待办',
      'todo.save': '保存',
      'todo.cancel': '取消',
      'wall.error.todo': '待办保存失败',
      'time.justNow': '刚刚',
      'time.minutes': '{n} 分钟前',
      'time.hours': '{n} 小时前',
      'time.yesterday': '昨天',
      'time.days': '{n} 天前',
    }

    const DICTS = { en, zh }

    /**
     * Resolve one relative endpoint against the page's own base.
     * @param {string} path - path below this plugin's API base.
     * @returns {string} absolute URL.
     */
    function endpoint(path) {
      return new URL(API_BASE + path, document.baseURI).toString()
    }

    /**
     * Call one JSON endpoint.
     * @param {string} method - HTTP method.
     * @param {string} path - path below the API base.
     * @param {object} [body] - optional JSON body.
     * @returns {Promise<any>} parsed response, or null for an empty one.
     */
    async function request(method, path, body) {
      const init = { method, cache: 'no-store', credentials: 'same-origin', headers: {} }
      if (body !== undefined) {
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify(body)
      }
      // A stalled Host request must not leave the dialog busy forever.
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20_000)
      let response
      try {
        response = await fetch(endpoint(path), { ...init, signal: controller.signal })
      } finally {
        clearTimeout(timer)
      }
      const raw = await response.text()
      let parsed = null
      if (raw !== '') {
        try {
          parsed = JSON.parse(raw)
        } catch {
          parsed = null
        }
      }
      if (!response.ok) {
        const message = parsed !== null && typeof parsed.error === 'string' ? parsed.error : `HTTP ${response.status}`
        throw new Error(message)
      }
      return parsed
    }

    /**
     * Durable sticker state shared by every surface of this plugin.
     * @returns {object} store with an observable snapshot and write helpers.
     */
    function createStore() {
      let snapshot = { status: 'idle', error: null, folders: [], stickers: [], todos: [] }
      const listeners = new Set()
      let inflight = null
      const emit = () => {
        for (const listener of [...listeners]) listener()
      }
      const publish = (next) => {
        snapshot = next
        emit()
      }
      const applyPayload = (payload) => {
        const state = payload !== null && typeof payload === 'object' && payload.state ? payload.state : payload
        const folders = Array.isArray(state?.folders) ? state.folders : []
        const stickers = Array.isArray(state?.stickers) ? state.stickers : []
        const todos = Array.isArray(state?.todos) ? state.todos : []
        publish({ status: 'ready', error: null, folders, stickers, todos })
      }
      const refresh = () => {
        if (inflight !== null) return inflight
        if (snapshot.status !== 'ready') publish({ ...snapshot, status: 'loading', error: null })
        inflight = request('GET', 'state')
          .then((payload) => {
            applyPayload(payload)
          })
          .catch((error) => {
            publish({ ...snapshot, status: 'error', error: error instanceof Error ? error.message : String(error) })
          })
          .finally(() => {
            inflight = null
          })
        return inflight
      }
      const mutate = async (path, body) => {
        const payload = await request('POST', path, body)
        applyPayload(payload)
        return payload
      }
      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        getSnapshot() {
          return snapshot
        },
        refresh,
        mutate,
      }
    }

    /**
     * The save/edit dialog controller shared by the pin action and the wall.
     * @param {object} store - sticker store.
     * @returns {object} dialog controller with an observable snapshot.
     */
    function createDialog(store) {
      const EMPTY_DRAFT = {
        id: null,
        sessionId: '',
        messageId: '',
        messageSeq: null,
        sessionTitle: '',
        cwd: '',
        title: '',
        excerpt: '',
        note: '',
        folderId: null,
        color: 'amber',
      }
      let snapshot = {
        open: false,
        kind: 'sticker',
        mode: 'create',
        loading: false,
        previewFailed: false,
        busy: false,
        error: null,
        draft: { ...EMPTY_DRAFT },
      }
      // Bumped on every open and close: a write that settles after the user
      // moved on must not mutate the dialog that replaced it.
      let generation = 0
      const listeners = new Set()
      const emit = () => {
        for (const listener of [...listeners]) listener()
      }
      const publish = (next) => {
        snapshot = { ...snapshot, ...next }
        emit()
      }
      const draft = (fields) => {
        publish({ draft: { ...snapshot.draft, ...fields } })
      }
      const openCreate = ({ sessionId, messageId }) => {
        const id = typeof sessionId === 'string' ? sessionId : ''
        const message = typeof messageId === 'string' ? messageId : ''
        generation += 1
        publish({
          open: true,
          kind: 'sticker',
          mode: 'create',
          busy: false,
          error: null,
          loading: id !== '' && message !== '',
          previewFailed: false,
          draft: { ...EMPTY_DRAFT, sessionId: id, messageId: message },
        })
        if (id === '' || message === '') return
        const query = `message?session=${encodeURIComponent(id)}&message=${encodeURIComponent(message)}`
        request('GET', query)
          .then((info) => {
            if (!snapshot.open || snapshot.draft.messageId !== message) return
            const excerpt = info !== null && typeof info === 'object' && typeof info.excerpt === 'string' ? info.excerpt : ''
            publish({
              // A tool-only reply has no text to prefill; say so instead of
              // presenting an empty box with no explanation.
              loading: false,
              previewFailed: info === null || typeof info !== 'object' || info.unavailable === true || excerpt.trim() === '',
              draft: {
                ...snapshot.draft,
                excerpt: excerpt !== '' ? excerpt : snapshot.draft.excerpt,
                sessionTitle: typeof info?.sessionTitle === 'string' ? info.sessionTitle : snapshot.draft.sessionTitle,
                cwd: typeof info?.cwd === 'string' ? info.cwd : snapshot.draft.cwd,
                messageSeq: Number.isFinite(info?.seq) ? info.seq : snapshot.draft.messageSeq,
              },
            })
          })
          .catch(() => {
            if (!snapshot.open || snapshot.draft.messageId !== message) return
            publish({ loading: false, previewFailed: true })
          })
      }
      const openEdit = (sticker) => {
        generation += 1
        publish({
          open: true,
          kind: 'sticker',
          mode: 'edit',
          loading: false,
          previewFailed: false,
          busy: false,
          error: null,
          draft: {
            id: typeof sticker.id === 'string' ? sticker.id : null,
            sessionId: typeof sticker.sessionId === 'string' ? sticker.sessionId : '',
            messageId: typeof sticker.messageId === 'string' ? sticker.messageId : '',
            messageSeq: Number.isFinite(sticker.messageSeq) ? sticker.messageSeq : null,
            sessionTitle: typeof sticker.sessionTitle === 'string' ? sticker.sessionTitle : '',
            cwd: typeof sticker.cwd === 'string' ? sticker.cwd : '',
            title: typeof sticker.title === 'string' ? sticker.title : '',
            excerpt: typeof sticker.excerpt === 'string' ? sticker.excerpt : '',
            note: typeof sticker.note === 'string' ? sticker.note : '',
            folderId: typeof sticker.folderId === 'string' ? sticker.folderId : null,
            color: typeof sticker.color === 'string' ? sticker.color : 'amber',
          },
        })
      }
      const openFolder = (folder) => {
        generation += 1
        publish({
          open: true,
          kind: 'folder',
          mode: folder ? 'edit' : 'create',
          loading: false,
          previewFailed: false,
          busy: false,
          error: null,
          draft: {
            ...EMPTY_DRAFT,
            id: folder && typeof folder.id === 'string' ? folder.id : null,
            title: folder && typeof folder.name === 'string' ? folder.name : '',
          },
        })
      }
      const close = () => {
        // Closing while a write is in flight is allowed: the request has its
        // own timeout, and the store still publishes its result.
        generation += 1
        publish({ open: false, busy: false, error: null, previewFailed: false, loading: false })
      }
      const saveSticker = async () => {
        const current = snapshot.draft
        const excerpt = typeof current.excerpt === 'string' ? current.excerpt.trim() : ''
        const title = typeof current.title === 'string' ? current.title.trim() : ''
        if (excerpt === '' && title === '') {
          publish({ error: 'content' })
          return
        }
        const startedAt = generation
        publish({ busy: true, error: null })
        try {
          await store.mutate('sticker', {
            id: current.id ?? undefined,
            sessionId: current.sessionId,
            messageId: current.messageId,
            messageSeq: current.messageSeq,
            title,
            excerpt,
            note: current.note,
            color: current.color,
            folderId: current.folderId,
            sessionTitle: current.sessionTitle,
            cwd: current.cwd,
          })
          if (generation === startedAt) publish({ open: false, busy: false, error: null })
        } catch {
          if (generation === startedAt) publish({ busy: false, error: 'save' })
        }
      }
      const saveFolder = async () => {
        const name = typeof snapshot.draft.title === 'string' ? snapshot.draft.title.trim() : ''
        if (name === '') {
          publish({ error: 'name' })
          return
        }
        const startedAt = generation
        publish({ busy: true, error: null })
        try {
          await store.mutate('folder', { id: snapshot.draft.id ?? undefined, name })
          if (generation === startedAt) publish({ open: false, busy: false, error: null })
        } catch {
          if (generation === startedAt) publish({ busy: false, error: 'save' })
        }
      }
      const deleteFolder = async () => {
        const folderId = snapshot.draft.id
        if (typeof folderId !== 'string' || folderId === '') return
        const startedAt = generation
        publish({ busy: true, error: null })
        try {
          await store.mutate('folder/delete', { id: folderId })
          if (generation === startedAt) publish({ open: false, busy: false, error: null })
        } catch {
          if (generation === startedAt) publish({ busy: false, error: 'save' })
        }
      }
      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        getSnapshot() {
          return snapshot
        },
        openCreate,
        openEdit,
        openFolder,
        close,
        setDraft: draft,
        save() {
          if (snapshot.busy) return
          if (snapshot.kind === 'folder') {
            void saveFolder()
            return
          }
          void saveSticker()
        },
        deleteFolder() {
          if (snapshot.busy) return
          void deleteFolder()
        },
      }
    }

    /**
     * Relative timestamp copy.
     * @param {number} timestamp - epoch milliseconds.
     * @param {Function} t - translator.
     * @returns {string} localized label.
     */
    function relativeTime(timestamp, t) {
      const elapsed = Math.max(0, Date.now() - timestamp)
      const minute = 60_000
      const hour = 3_600_000
      const day = 86_400_000
      if (elapsed < minute) return t('time.justNow')
      if (elapsed < hour) return t('time.minutes', { n: Math.floor(elapsed / minute) })
      if (elapsed < day) return t('time.hours', { n: Math.floor(elapsed / hour) })
      if (elapsed < 2 * day) return t('time.yesterday')
      if (elapsed < 7 * day) return t('time.days', { n: Math.floor(elapsed / day) })
      const date = new Date(timestamp)
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const dayOfMonth = String(date.getDate()).padStart(2, '0')
      return `${date.getFullYear()}/${month}/${dayOfMonth}`
    }

    /**
     * Accent declaration for one palette id.
     * @param {string} colorId - stored palette id.
     * @returns {string} CSS color.
     */
    function accentOf(colorId) {
      const entry = COLORS.find((candidate) => candidate.id === colorId)
      return (entry ?? COLORS[0]).accent
    }

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    /**
     * Local (not UTC) calendar key for one date, as `YYYY-MM-DD`.
     * @param {Date} [date] - date to format.
     * @returns {string} local date key.
     */
    function localDateKey(date = new Date()) {
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    }

    /**
     * Shift a local date key by whole days.
     * @param {string} key - `YYYY-MM-DD`.
     * @param {number} days - day offset.
     * @returns {string} shifted local date key.
     */
    function dateKeyPlusDays(key, days) {
      const date = new Date(`${key}T00:00:00`)
      date.setDate(date.getDate() + days)
      return localDateKey(date)
    }

    /**
     * Human due label for one to-do.
     * @param {object} todo - to-do record.
     * @param {Function} t - translator.
     * @param {string} todayKey - today's local date key.
     * @param {string} tomorrowKey - tomorrow's local date key.
     * @returns {string} label, or an empty string without a due date.
     */
    function todoDueLabel(todo, t, todayKey, tomorrowKey) {
      if (typeof todo.dueDate !== 'string' || todo.dueDate === '') return ''
      const day = todo.dueDate === todayKey
        ? t('todo.dueToday')
        : todo.dueDate === tomorrowKey
          ? t('todo.dueTomorrow')
          : `${Number(todo.dueDate.slice(5, 7))}/${Number(todo.dueDate.slice(8, 10))}`
      return todo.dueTime === '' ? `${day} · ${t('todo.allDay')}` : `${day} ${todo.dueTime}`
    }

    /** Small note/sticker glyph shared by the sidebar entry and page chrome. */
    function NoteGlyph({ size = 18, strokeWidth = 1.7 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('path', { d: 'M5.2 4.3h13.6a1.4 1.4 0 0 1 1.4 1.4v9.3c0 .37-.15.73-.41.99l-3.2 3.2c-.26.26-.62.41-.99.41H5.2a1.4 1.4 0 0 1-1.4-1.4V5.7a1.4 1.4 0 0 1 1.4-1.4Z' }),
        h('path', { d: 'M15.6 19.6v-4.7h4.55' }),
        h('path', { d: 'M8 9.3h7.2M8 12.5h4.5' }),
      )
    }

    /** Bookmark glyph for the per-reply save action. */
    function BookmarkGlyph({ size = 15, filled = false }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: filled ? 'currentColor' : 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('path', { d: 'M6.6 4.4h10.8a1 1 0 0 1 1 1v13.3c0 .8-.94 1.24-1.54.73L12 15.4l-4.86 4.03c-.6.51-1.54.07-1.54-.73V5.4a1 1 0 0 1 1-1Z' }),
      )
    }

    function PencilGlyph({ size = 14 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M4.5 19.5h3.6L19 8.6a2 2 0 0 0-2.8-2.8L5.3 16.7l-.8 2.8Z' }),
        h('path', { d: 'M14.6 7.4l2.8 2.8' }),
      )
    }

    function TrashGlyph({ size = 14 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M4.8 6.8h14.4M9.4 6.8V4.9h5.2v1.9M6.6 6.8l.8 12a1.4 1.4 0 0 0 1.4 1.3h6.4a1.4 1.4 0 0 0 1.4-1.3l.8-12' }),
        h('path', { d: 'M10.2 10.6v6M13.8 10.6v6' }),
      )
    }

    function PlusGlyph({ size = 14 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M12 5.2v13.6M5.2 12h13.6' }),
      )
    }

    function SearchGlyph({ size = 14 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('circle', { cx: 10.8, cy: 10.8, r: 6.3 }),
        h('path', { d: 'M15.4 15.4l4.1 4.1' }),
      )
    }

    function CloseGlyph({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M6 6l12 12M18 6L6 18' }),
      )
    }

    function CheckGlyph({ size = 12 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M4.8 12.6l4.9 4.9L19.2 7' }),
      )
    }

    /** Empty-state artwork for the to-do view. */
    function TodoArt() {
      return h(
        'svg',
        { width: 128, height: 92, viewBox: '0 0 128 92', fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
        h('rect', { x: 20, y: 12, width: 88, height: 68, rx: 10, fill: 'var(--dsw-alias-bg-layer-1)', stroke: 'var(--dsw-alias-border-l2)', strokeWidth: 1.4 }),
        h('path', { d: 'M32 12v68', stroke: 'var(--dsw-static-amber-500, #f59e0b)', strokeWidth: 4, strokeLinecap: 'round' }),
        h('circle', { cx: 48, cy: 32, r: 6, stroke: 'var(--dsw-static-green-500, #22c55e)', strokeWidth: 1.8 }),
        h('path', { d: 'M45 32.2l2.2 2.2 4-4.4', stroke: 'var(--dsw-static-green-500, #22c55e)', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M62 32h30M62 50h22M62 68h26', stroke: 'var(--dsw-alias-label-secondary)', strokeWidth: 1.8, strokeLinecap: 'round', opacity: '.55' }),
        h('circle', { cx: 48, cy: 50, r: 6, stroke: 'var(--dsw-alias-border-l3, #c9ced6)', strokeWidth: 1.8 }),
        h('circle', { cx: 48, cy: 68, r: 6, stroke: 'var(--dsw-alias-border-l3, #c9ced6)', strokeWidth: 1.8 }),
      )
    }

    /** Empty-state artwork: three blank stickers. */
    function EmptyArt() {
      return h(
        'svg',
        { width: 132, height: 92, viewBox: '0 0 132 92', fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
        h('rect', { x: 8, y: 30, width: 46, height: 46, rx: 8, transform: 'rotate(-8 31 53)', fill: 'var(--dsw-static-amber-100, #fef5e7)', stroke: 'var(--dsw-static-amber-500, #f59e0b)', strokeWidth: 1.4 }),
        h('rect', { x: 46, y: 20, width: 48, height: 48, rx: 8, transform: 'rotate(4 70 44)', fill: 'var(--dsw-static-blue-50, #eff6ff)', stroke: 'var(--dsw-static-blue-500, #3b82f6)', strokeWidth: 1.4 }),
        h('rect', { x: 86, y: 34, width: 40, height: 40, rx: 8, transform: 'rotate(10 106 54)', fill: 'var(--dsw-static-green-100, #e6faed)', stroke: 'var(--dsw-static-green-500, #22c55e)', strokeWidth: 1.4 }),
        h('path', { d: 'M56 40h28M56 48h20', stroke: 'var(--dsw-static-blue-500, #3b82f6)', strokeWidth: 1.6, strokeLinecap: 'round' }),
      )
    }

    /**
     * Plugin entry.
     * @param {object} ctx - browser root context.
     */
    function apply(ctx) {
      const store = createStore()
      const dialog = createDialog(store)

      /**
       * Localized copy for the active locale, resolved on every call so a
       * locale switch followed by a re-render shows new text.
       * @param {string} key - dictionary key.
       * @param {object} [vars] - `{name}` substitutions.
       * @returns {string} localized text.
       */
      const translate = (key, vars) => {
        const snapshot = ctx.locale.getSnapshot()
        const active = typeof snapshot?.active === 'string' ? snapshot.active : 'en'
        const language = active.toLowerCase().startsWith('zh') ? 'zh' : 'en'
        let value = DICTS[language][key] ?? en[key] ?? key
        if (vars !== undefined && vars !== null) {
          for (const name of Object.keys(vars)) {
            value = value.split(`{${name}}`).join(String(vars[name]))
          }
        }
        return value
      }

      /** Re-render on locale changes and expose the live translator. */
      const useTranslate = () => {
        const [, force] = useState(0)
        useEffect(() => {
          if (typeof ctx.locale.subscribe !== 'function') return undefined
          return ctx.locale.subscribe(() => force((value) => value + 1))
        }, [])
        return useCallback((key, vars) => translate(key, vars), [])
      }

      /** Subscribe to the shared sticker store. */
      const useStore = () => useSyncExternalStore(store.subscribe, store.getSnapshot)

      /** Subscribe to the dialog controller. */
      const useDialog = () => useSyncExternalStore(dialog.subscribe, dialog.getSnapshot)

      /** Sidebar entry glyph. */
      function StickerPanelIcon(props) {
        const size = typeof props.size === 'number' && props.size > 0 ? props.size : 18
        return h(NoteGlyph, { size })
      }

      /** Per-reply save action, rendered in the assistant message action row. */
      function SaveReplyAction(props) {
        const state = useStore()
        const t = useTranslate()
        const messageId = typeof props.messageId === 'string' ? props.messageId : ''
        const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
        const saved = useMemo(
          () => state.stickers.find((sticker) => sticker.messageId === messageId && messageId !== '') ?? null,
          [state.stickers, messageId],
        )
        const [busy, setBusy] = useState(false)
        const label = saved ? t('pin.saved') : t('pin.save')
        // The row mounts once per settled reply; the first one seeds the store
        // so an already-saved reply shows its filled bookmark.
        useEffect(() => {
          if (store.getSnapshot().status === 'idle') void store.refresh()
        }, [])
        return h(
          'button',
          {
            type: 'button',
            className: 'sn-pin',
            'aria-label': label,
            'aria-pressed': saved ? 'true' : 'false',
            'data-pinned': saved ? 'true' : 'false',
            title: label,
            style: saved === null ? undefined : { color: accentOf(saved.color) },
            disabled: busy || messageId === '',
            onClick: (event) => {
              event.preventDefault()
              event.stopPropagation()
              if (saved) {
                dialog.openEdit(saved)
                return
              }
              if (window !== undefined && typeof store.refresh === 'function' && state.status === 'idle') void store.refresh()
              dialog.openCreate({ sessionId, messageId })
            },
            onPointerDown: (event) => event.stopPropagation(),
          },
          h(BookmarkGlyph, { size: 17, filled: saved !== null }),
        )
      }

      /** The sticker wall page. */
      function StickerWall() {
        const state = useStore()
        const t = useTranslate()
        const [query, setQuery] = useState('')
        const [activeFolder, setActiveFolder] = useState('all')
        const [confirmId, setConfirmId] = useState(null)
        const [notice, setNotice] = useState(null)
        const [refreshing, setRefreshing] = useState(false)
        const [view, setView] = useState('stickers')
        const [todoText, setTodoText] = useState('')
        const [todoDate, setTodoDate] = useState(localDateKey())
        const [todoTime, setTodoTime] = useState('')
        const [editingTodo, setEditingTodo] = useState(null)
        const [showDone, setShowDone] = useState(false)
        const [todoBusy, setTodoBusy] = useState(false)

        useEffect(() => {
          void store.refresh()
        }, [])

        useEffect(() => {
          const onFocus = () => {
            void store.refresh()
          }
          window.addEventListener('focus', onFocus)
          return () => window.removeEventListener('focus', onFocus)
        }, [])

        useEffect(() => {
          if (notice === null) return undefined
          const timer = window.setTimeout(() => setNotice(null), 3200)
          return () => window.clearTimeout(timer)
        }, [notice])

        // Deleting the folder currently being viewed must not leave the wall
        // filtering by an id that no longer exists.
        useEffect(() => {
          if (activeFolder === 'all' || activeFolder === 'unfiled') return
          if (!state.folders.some((folder) => folder.id === activeFolder)) setActiveFolder('all')
        }, [state.folders, activeFolder])

        const folders = state.folders
        const stickers = state.stickers
        const counts = useMemo(() => {
          const byFolder = {}
          let unfiled = 0
          for (const sticker of stickers) {
            if (typeof sticker.folderId === 'string' && sticker.folderId !== '') {
              byFolder[sticker.folderId] = (byFolder[sticker.folderId] ?? 0) + 1
            } else {
              unfiled += 1
            }
          }
          return { byFolder, unfiled }
        }, [stickers])

        const visible = useMemo(() => {
          const needle = query.trim().toLowerCase()
          return stickers.filter((sticker) => {
            if (activeFolder === 'unfiled') {
              if (sticker.folderId !== null) return false
            } else if (activeFolder !== 'all') {
              if (sticker.folderId !== activeFolder) return false
            }
            if (needle === '') return true
            const fields = [sticker.title, sticker.excerpt, sticker.note, sticker.sessionTitle, sticker.cwd]
            return fields.some((value) => typeof value === 'string' && value.toLowerCase().includes(needle))
          })
        }, [stickers, activeFolder, query])

        const todos = state.todos
        const todayKey = localDateKey()
        const tomorrowKey = dateKeyPlusDays(todayKey, 1)
        const todoGroups = useMemo(() => {
          const needle = query.trim().toLowerCase()
          const groups = { overdue: [], today: [], tomorrow: [], later: [], unscheduled: [], done: [] }
          for (const todo of todos) {
            if (needle !== '') {
              const haystack = [todo.text, todo.note]
                .filter((value) => typeof value === 'string')
                .join(' ')
                .toLowerCase()
              if (!haystack.includes(needle)) continue
            }
            if (todo.done) groups.done.push(todo)
            else if (todo.dueDate === '') groups.unscheduled.push(todo)
            else if (todo.dueDate < todayKey) groups.overdue.push(todo)
            else if (todo.dueDate === todayKey) groups.today.push(todo)
            else if (todo.dueDate === tomorrowKey) groups.tomorrow.push(todo)
            else groups.later.push(todo)
          }
          const dueOrder = (left, right) => (left.dueDate === right.dueDate
            ? (left.dueTime || '99:99').localeCompare(right.dueTime || '99:99')
            : left.dueDate.localeCompare(right.dueDate))
          for (const key of ['overdue', 'today', 'tomorrow', 'later', 'unscheduled']) {
            groups[key].sort((left, right) => dueOrder(left, right) || left.createdAt - right.createdAt)
          }
          groups.done.sort((left, right) => (right.doneAt ?? 0) - (left.doneAt ?? 0))
          return groups
        }, [todos, query, todayKey, tomorrowKey])
        const openToday = todoGroups.overdue.length + todoGroups.today.length
        const doneToday = todos.filter((todo) => (
          todo.done && Number.isFinite(todo.doneAt) && localDateKey(new Date(todo.doneAt)) === todayKey
        )).length

        const addTodo = async (event) => {
          event.preventDefault()
          const value = todoText.trim()
          if (value === '' || todoBusy) return
          setTodoBusy(true)
          try {
            await store.mutate('todo', { text: value, dueDate: todoDate, dueTime: todoTime })
            setTodoText('')
          } catch {
            setNotice(t('wall.error.todo'))
          } finally {
            setTodoBusy(false)
          }
        }

        const toggleTodo = async (todo) => {
          try {
            await store.mutate('todo/done', { id: todo.id, done: !todo.done })
          } catch {
            setNotice(t('wall.error.todo'))
          }
        }

        const removeTodo = async (todo) => {
          try {
            await store.mutate('todo/delete', { id: todo.id })
            if (editingTodo !== null && editingTodo.id === todo.id) setEditingTodo(null)
          } catch {
            setNotice(t('wall.error.todo'))
          }
        }

        const beginEditTodo = (todo) => setEditingTodo({
          id: todo.id,
          text: todo.text,
          date: todo.dueDate,
          time: todo.dueTime,
          note: typeof todo.note === 'string' ? todo.note : '',
        })

        const saveEditTodo = async (event) => {
          event.preventDefault()
          if (editingTodo === null) return
          const value = editingTodo.text.trim()
          if (value === '') return
          try {
            await store.mutate('todo', {
              id: editingTodo.id,
              text: value,
              dueDate: editingTodo.date,
              dueTime: editingTodo.time,
              note: editingTodo.note,
            })
            setEditingTodo(null)
          } catch {
            setNotice(t('wall.error.todo'))
          }
        }

        const openSession = (sticker) => {
          const workspace = ctx.get('uiWorkspace')
          if (workspace === undefined || typeof workspace.openSession !== 'function') {
            setNotice(t('wall.error.jump'))
            return
          }
          try {
            workspace.openSession(sticker.sessionId)
          } catch {
            setNotice(t('wall.error.jump'))
          }
        }

        // A card is a big click target, but selecting the excerpt to copy it
        // also ends in a click; that gesture must not navigate away.
        const openSessionFromCard = (sticker) => {
          const selection = window.getSelection()
          if (selection !== null && String(selection).trim() !== '') return
          openSession(sticker)
        }

        const removeSticker = async (sticker) => {
          try {
            await store.mutate('sticker/delete', { id: sticker.id })
            setConfirmId(null)
          } catch {
            setNotice(t('wall.error.delete'))
          }
        }

        const retry = async () => {
          setRefreshing(true)
          await store.refresh()
          setRefreshing(false)
        }

        const chip = (id, label, count, folder) => {
          const active = activeFolder === id
          return h(
            'span',
            { key: id, className: 'sn-chip-wrap' },
            h(
              'button',
              {
                type: 'button',
                className: 'sn-chip',
                'data-active': active ? 'true' : 'false',
                'aria-pressed': active ? 'true' : 'false',
                onClick: () => setActiveFolder(id),
              },
              label,
              h('span', { className: 'sn-chip-count' }, String(count)),
            ),
            folder !== undefined && folder !== null
              ? h(
                'button',
                {
                  type: 'button',
                  className: 'sn-chip-menu',
                  title: t('wall.editFolder'),
                  'aria-label': `${t('wall.editFolder')}: ${folder.name}`,
                  onClick: (event) => {
                    event.stopPropagation()
                    dialog.openFolder(folder)
                  },
                },
                h(PencilGlyph, { size: 11 }),
              )
              : null,
          )
        }

        const card = (sticker) => {
          const confirming = confirmId === sticker.id
          return h(
            'article',
            {
              key: sticker.id,
              className: 'sn-card',
              style: { '--sn-accent': accentOf(sticker.color) },
              onClick: () => openSessionFromCard(sticker),
            },
            h(
              'div',
              { className: 'sn-card-head' },
              h('span', { className: 'sn-dot', 'aria-hidden': 'true' }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-card-title',
                  title: sticker.title,
                  onClick: (event) => {
                    event.stopPropagation()
                    openSessionFromCard(sticker)
                  },
                },
                sticker.title === '' ? t('wall.untitled') : sticker.title,
              ),
              h(
                'div',
                { className: 'sn-card-tools' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'sn-icon-btn',
                    title: t('wall.edit'),
                    'aria-label': t('wall.edit'),
                    onClick: (event) => {
                      event.stopPropagation()
                      dialog.openEdit(sticker)
                    },
                  },
                  h(PencilGlyph),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'sn-icon-btn sn-icon-btn-danger',
                    title: t('wall.delete'),
                    'aria-label': t('wall.delete'),
                    onClick: (event) => {
                      event.stopPropagation()
                      setConfirmId(sticker.id)
                    },
                  },
                  h(TrashGlyph),
                ),
              ),
            ),
            sticker.excerpt !== ''
              ? h('p', { className: 'sn-card-excerpt' }, sticker.excerpt)
              : null,
            sticker.note !== '' ? h('p', { className: 'sn-card-note' }, sticker.note) : null,
            confirming
              ? h(
                'div',
                {
                  className: 'sn-confirm',
                  onClick: (event) => event.stopPropagation(),
                },
                h('span', { className: 'sn-confirm-text' }, t('wall.confirm.delete')),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'sn-mini sn-mini-danger',
                    onClick: () => {
                      void removeSticker(sticker)
                    },
                  },
                  t('wall.delete'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'sn-mini',
                    onClick: () => setConfirmId(null),
                  },
                  t('wall.cancel'),
                ),
              )
              : h(
                'footer',
                { className: 'sn-card-foot' },
                h(
                  'span',
                  {
                    className: 'sn-card-session',
                    title: sticker.cwd !== '' ? sticker.cwd : sticker.sessionTitle,
                  },
                  h(NoteGlyph, { size: 12 }),
                  h('span', { className: 'sn-card-session-text' }, sticker.sessionTitle === '' ? t('wall.untitled') : sticker.sessionTitle),
                ),
                h('time', { className: 'sn-card-time', dateTime: new Date(sticker.createdAt).toISOString() }, relativeTime(sticker.createdAt, t)),
              ),
          )
        }

        const emptyTitle = query.trim() !== ''
          ? t('wall.empty.search')
          : activeFolder !== 'all'
            ? t('wall.empty.folder')
            : t('wall.empty.title')
        const emptyBody = query.trim() !== '' || activeFolder !== 'all' ? '' : t('wall.empty.body')

        const tab = (id, label, count) => h(
          'button',
          {
            type: 'button',
            className: 'sn-tab',
            role: 'tab',
            'data-active': view === id ? 'true' : 'false',
            'aria-selected': view === id ? 'true' : 'false',
            onClick: () => setView(id),
          },
          label,
          count > 0 ? h('span', { className: 'sn-tab-count' }, String(count)) : null,
        )

        const todoRow = (todo) => {
          const overdue = !todo.done && todo.dueDate !== '' && todo.dueDate < todayKey
          const due = todoDueLabel(todo, t, todayKey, tomorrowKey)
          if (editingTodo !== null && editingTodo.id === todo.id) {
            return h(
              'form',
              {
                key: todo.id,
                className: 'sn-todo-edit',
                onSubmit: (event) => {
                  void saveEditTodo(event)
                },
              },
              h('input', {
                className: 'sn-input',
                value: editingTodo.text,
                'aria-label': t('todo.edit'),
                onChange: (event) => setEditingTodo({ ...editingTodo, text: event.target.value }),
              }),
              h('input', {
                type: 'date',
                className: 'sn-input sn-todo-date',
                value: editingTodo.date,
                onChange: (event) => setEditingTodo({ ...editingTodo, date: event.target.value }),
              }),
              h('input', {
                type: 'time',
                className: 'sn-input sn-todo-time',
                value: editingTodo.time,
                onChange: (event) => setEditingTodo({ ...editingTodo, time: event.target.value }),
              }),
              h('button', { type: 'submit', className: 'sn-mini' }, t('todo.save')),
              h('button', { type: 'button', className: 'sn-mini', onClick: () => setEditingTodo(null) }, t('todo.cancel')),
            )
          }
          return h(
            'div',
            {
              key: todo.id,
              className: 'sn-todo',
              'data-done': todo.done ? 'true' : 'false',
              'data-overdue': overdue ? 'true' : 'false',
            },
            h(
              'button',
              {
                type: 'button',
                className: 'sn-check',
                role: 'checkbox',
                'aria-checked': todo.done ? 'true' : 'false',
                'aria-label': todo.done ? t('todo.open') : t('todo.done'),
                onClick: () => {
                  void toggleTodo(todo)
                },
              },
              todo.done ? h(CheckGlyph) : null,
            ),
            h(
              'div',
              { className: 'sn-todo-main' },
              h('span', { className: 'sn-todo-text' }, todo.text),
              due === '' ? null : h('span', { className: 'sn-todo-due', 'data-overdue': overdue ? 'true' : 'false' }, due),
            ),
            h(
              'div',
              { className: 'sn-todo-tools' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-icon-btn',
                  title: t('todo.edit'),
                  'aria-label': t('todo.edit'),
                  onClick: () => beginEditTodo(todo),
                },
                h(PencilGlyph),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-icon-btn sn-icon-btn-danger',
                  title: t('wall.delete'),
                  'aria-label': t('wall.delete'),
                  onClick: () => {
                    void removeTodo(todo)
                  },
                },
                h(TrashGlyph),
              ),
            ),
          )
        }

        const todoGroup = (key, title, tone) => {
          const list = todoGroups[key]
          if (list.length === 0) return null
          return h(
            'section',
            { key, className: 'sn-todo-group' },
            h(
              'h3',
              { className: 'sn-todo-group-head', 'data-tone': tone },
              title,
              h('span', { className: 'sn-chip-count' }, String(list.length)),
            ),
            ...list.map((todo) => todoRow(todo)),
          )
        }

        const todoGroupTotal = todoGroups.overdue.length + todoGroups.today.length
          + todoGroups.tomorrow.length + todoGroups.later.length
          + todoGroups.unscheduled.length + todoGroups.done.length

        const stickerContent = h(
          'div',
          { className: 'sn-sticker-view' },
          state.status === 'error'
            ? h(
              'div',
              { className: 'sn-banner', role: 'alert' },
              h('span', null, t('wall.error.title')),
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-mini',
                  disabled: refreshing,
                  onClick: () => {
                    void retry()
                  },
                },
                t('wall.error.retry'),
              ),
            )
            : null,
          h(
            'nav',
            { className: 'sn-chips', 'aria-label': t('dialog.folder') },
            chip('all', t('wall.all'), stickers.length),
            chip('unfiled', t('wall.unfiled'), counts.unfiled),
            ...folders.map((folder) => chip(folder.id, folder.name, counts.byFolder[folder.id] ?? 0, folder)),
          ),
          (state.status === 'loading' || state.status === 'idle') && stickers.length === 0
            ? h('div', { className: 'sn-skeleton', 'aria-hidden': 'true' }, ...Array.from({ length: 4 }, (_, index) => h('div', { key: index, className: 'sn-skeleton-card' })))
            : visible.length === 0
              ? h(
                'div',
                { className: 'sn-empty' },
                h(EmptyArt),
                h('h2', { className: 'sn-empty-title' }, emptyTitle),
                emptyBody === '' ? null : h('p', { className: 'sn-empty-body' }, emptyBody),
              )
              : h('div', { className: 'sn-grid' }, visible.map((sticker) => card(sticker))),
          stickers.length === 0 ? null : h('p', { className: 'sn-total' }, t('wall.total', { n: visible.length })),
        )

        const todoContent = h(
          'div',
          { className: 'sn-todo-view' },
          h(
            'form',
            {
              className: 'sn-todo-add',
              onSubmit: (event) => {
                void addTodo(event)
              },
            },
            h('input', {
              className: 'sn-input sn-todo-input',
              value: todoText,
              placeholder: t('todo.addPlaceholder'),
              'aria-label': t('todo.addPlaceholder'),
              onChange: (event) => setTodoText(event.target.value),
            }),
            h('input', {
              type: 'date',
              className: 'sn-input sn-todo-date',
              value: todoDate,
              'aria-label': t('todo.dueToday'),
              onChange: (event) => setTodoDate(event.target.value),
            }),
            h('input', {
              type: 'time',
              className: 'sn-input sn-todo-time',
              value: todoTime,
              'aria-label': t('todo.allDay'),
              onChange: (event) => setTodoTime(event.target.value),
            }),
            h(
              'button',
              { type: 'submit', className: 'sn-btn sn-btn-primary', disabled: todoBusy || todoText.trim() === '' },
              t('todo.add'),
            ),
          ),
          h(
            'div',
            { className: 'sn-todo-summary' },
            h('span', null, t('todo.summary', { open: openToday, done: doneToday })),
            h('span', { className: 'sn-todo-note' }, t('todo.reminderNote')),
          ),
          todoGroup('overdue', t('todo.group.overdue'), 'overdue'),
          todoGroup('today', t('todo.group.today')),
          todoGroup('tomorrow', t('todo.group.tomorrow')),
          todoGroup('later', t('todo.group.later')),
          todoGroup('unscheduled', t('todo.group.unscheduled')),
          todoGroups.done.length === 0
            ? null
            : h(
              'section',
              { className: 'sn-todo-group sn-todo-done' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-todo-group-head sn-link',
                  onClick: () => setShowDone((value) => !value),
                },
                `${t('todo.group.done')} (${todoGroups.done.length})`,
              ),
              showDone ? todoGroups.done.map((todo) => todoRow(todo)) : null,
            ),
          todos.length === 0
            ? h(
              'div',
              { className: 'sn-empty' },
              h(TodoArt),
              h('h2', { className: 'sn-empty-title' }, t('todo.empty.title')),
              h('p', { className: 'sn-empty-body' }, t('todo.empty.body')),
            )
            : todoGroupTotal === 0
              ? h('p', { className: 'sn-empty-body' }, t('wall.empty.search'))
              : null,
        )

        return h(
          'div',
          { className: 'sn-page' },
          h(
            'div',
            { className: 'sn-scroll' },
            h(
              'div',
              { className: 'sn-content' },
              h(
                'header',
                { className: 'sn-head' },
                h(
                  'div',
                  { className: 'sn-head-text' },
                  h('h1', { className: 'sn-title' }, t('panel.title')),
                  h('p', { className: 'sn-hint' }, t('panel.hint')),
                ),
                h(
                  'div',
                  { className: 'sn-head-actions' },
                  h(
                    'div',
                    { className: 'sn-search' },
                    h('span', { className: 'sn-search-icon', 'aria-hidden': 'true' }, h(SearchGlyph)),
                    h('input', {
                      type: 'search',
                      className: 'sn-search-input',
                      value: query,
                      placeholder: view === 'todos' ? t('wall.searchTodos') : t('wall.search'),
                      'aria-label': view === 'todos' ? t('wall.searchTodos') : t('wall.search'),
                      onChange: (event) => setQuery(event.target.value),
                    }),
                  ),
                  view === 'todos'
                    ? null
                    : h(
                      'button',
                      {
                        type: 'button',
                        className: 'sn-btn',
                        onClick: () => dialog.openFolder(null),
                      },
                      h(PlusGlyph),
                      t('wall.newFolder'),
                    ),
                ),
              ),
              h(
                'div',
                { className: 'sn-tabs', role: 'tablist', 'aria-label': t('panel.title') },
                tab('stickers', t('tabs.stickers'), stickers.length),
                tab('todos', t('tabs.todos'), openToday),
              ),
              view === 'todos' ? todoContent : stickerContent,
            ),
          ),
          notice === null
            ? null
            : h('div', { className: 'sn-toast', role: 'status' }, notice),
        )
      }

      /** Save/edit dialog and folder dialog. */
      function StickerDialog() {
        const state = useDialog()
        const stickers = useStore()
        const t = useTranslate()
        const modalRef = useRef(null)
        const [folderConfirm, setFolderConfirm] = useState(false)

        useEffect(() => {
          if (state.open) setFolderConfirm(false)
        }, [state.open, state.draft.id])

        // Focus enters the dialog on open and returns to its trigger on close.
        useEffect(() => {
          if (!state.open) return undefined
          const previous = document.activeElement
          const root = modalRef.current
          const frame = root === null ? 0 : window.requestAnimationFrame(() => {
            const target = root.querySelector('[data-autofocus]') ?? root.querySelector('input, textarea, select, button')
            if (target !== null && typeof target.focus === 'function') target.focus()
          })
          return () => {
            if (frame !== 0) window.cancelAnimationFrame(frame)
            try {
              if (previous !== null && typeof previous.focus === 'function') previous.focus()
            } catch {
              // The trigger may be gone; focus simply stays where it is.
            }
          }
        }, [state.open])

        // Escape closes at any time; Tab cycles inside the dialog.
        useEffect(() => {
          if (!state.open) return undefined
          const onKeyDown = (event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              dialog.close()
              return
            }
            if (event.key !== 'Tab') return
            const root = modalRef.current
            if (root === null) return
            const focusable = root.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
            if (focusable.length === 0) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault()
              first.focus()
            } else if (event.shiftKey && document.activeElement === first) {
              event.preventDefault()
              last.focus()
            }
          }
          document.addEventListener('keydown', onKeyDown, true)
          return () => document.removeEventListener('keydown', onKeyDown, true)
        }, [state.open])

        if (!state.open) return null

        const draft = state.draft
        const folders = stickers.folders
        const isFolder = state.kind === 'folder'
        const title = isFolder
          ? state.mode === 'edit' ? t('dialog.folderEditTitle') : t('dialog.folderTitle')
          : state.mode === 'edit' ? t('dialog.editTitle') : t('dialog.saveTitle')
        const errorText = state.error === null
          ? null
          : state.error === 'content'
            ? t('dialog.needContent')
            : state.error === 'name'
              ? t('dialog.folderNeedName')
              : t('dialog.failed')

        const field = (label, control) => h(
          'label',
          { className: 'sn-field' },
          h('span', { className: 'sn-field-label' }, label),
          control,
        )

        const body = isFolder
          ? h(
            'div',
            { className: 'sn-form' },
            field(
              t('dialog.folderName'),
              h('input', {
                type: 'text',
                className: 'sn-input',
                value: draft.title,
                placeholder: t('dialog.folderPlaceholder'),
                maxLength: 60,
                'data-autofocus': '',
                onChange: (event) => dialog.setDraft({ title: event.target.value }),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    dialog.save()
                  }
                },
              }),
            ),
            state.mode === 'edit'
              ? folderConfirm
                ? h(
                  'div',
                  { className: 'sn-folder-danger' },
                  h('span', null, t('dialog.folderDeleteConfirm')),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sn-mini sn-mini-danger',
                      disabled: state.busy,
                      onClick: () => dialog.deleteFolder(),
                    },
                    t('wall.delete'),
                  ),
                  h(
                    'button',
                    { type: 'button', className: 'sn-mini', onClick: () => setFolderConfirm(false) },
                    t('wall.cancel'),
                  ),
                )
                : h(
                  'button',
                  {
                    type: 'button',
                    className: 'sn-link-danger',
                    onClick: () => setFolderConfirm(true),
                  },
                  t('dialog.folderDelete'),
                )
              : null,
          )
          : h(
            'div',
            { className: 'sn-form' },
            draft.sessionId !== ''
              ? h(
                'div',
                { className: 'sn-source' },
                h(NoteGlyph, { size: 13 }),
                h('span', { className: 'sn-source-text' }, draft.sessionTitle === '' ? t('wall.untitled') : draft.sessionTitle),
              )
              : null,
            field(
              t('dialog.excerpt'),
              h('textarea', {
                'data-autofocus': '',
                className: 'sn-textarea sn-textarea-excerpt',
                value: draft.excerpt,
                placeholder: state.loading ? t('dialog.excerpt.loading') : t('dialog.excerpt.placeholder'),
                rows: 6,
                onChange: (event) => dialog.setDraft({ excerpt: event.target.value }),
              }),
            ),
            state.loading
              ? h('p', { className: 'sn-note-line' }, t('dialog.excerpt.loading'))
              : state.previewFailed
                ? h('p', { className: 'sn-note-line' }, t('dialog.excerpt.failed'))
                : null,
            field(
              t('dialog.title'),
              h('input', {
                type: 'text',
                className: 'sn-input',
                value: draft.title,
                placeholder: t('dialog.title.placeholder'),
                maxLength: 200,
                onChange: (event) => dialog.setDraft({ title: event.target.value }),
              }),
            ),
            h(
              'div',
              { className: 'sn-row' },
              h(
                'label',
                { className: 'sn-field sn-field-grow' },
                h('span', { className: 'sn-field-label' }, t('dialog.folder')),
                h(
                  'select',
                  {
                    className: 'sn-input sn-select',
                    value: draft.folderId ?? '',
                    onChange: (event) => dialog.setDraft({ folderId: event.target.value === '' ? null : event.target.value }),
                  },
                  h('option', { value: '' }, t('wall.unfiled')),
                  ...folders.map((folder) => h('option', { key: folder.id, value: folder.id }, folder.name)),
                ),
              ),
              h(
                'div',
                { className: 'sn-field' },
                h('span', { className: 'sn-field-label' }, t('dialog.color')),
                h(
                  'div',
                  { className: 'sn-swatches' },
                  ...COLORS.map((color) => h(
                    'button',
                    {
                      key: color.id,
                      type: 'button',
                      className: 'sn-swatch',
                      style: { '--sn-accent': color.accent },
                      'data-active': draft.color === color.id ? 'true' : 'false',
                      title: t(`color.${color.id}`),
                      'aria-label': t(`color.${color.id}`),
                      'aria-pressed': draft.color === color.id ? 'true' : 'false',
                      onClick: () => dialog.setDraft({ color: color.id }),
                    },
                  )),
                ),
              ),
            ),
            field(
              t('dialog.note'),
              h('textarea', {
                className: 'sn-textarea',
                value: draft.note,
                placeholder: t('dialog.note.placeholder'),
                rows: 2,
                maxLength: 2000,
                onChange: (event) => dialog.setDraft({ note: event.target.value }),
              }),
            ),
          )

        return h(
          'div',
          {
            className: 'sn-mask',
            onMouseDown: (event) => {
              if (event.target === event.currentTarget) dialog.close()
            },
          },
          h(
            'div',
            {
              className: 'sn-modal',
              ref: modalRef,
              role: 'dialog',
              'aria-modal': 'true',
              'aria-labelledby': 'sn-dialog-title',
            },
            h(
              'header',
              { className: 'sn-modal-head' },
              h('h2', { id: 'sn-dialog-title', className: 'sn-modal-title' }, title),
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-icon-btn',
                  title: t('dialog.close'),
                  'aria-label': t('dialog.close'),
                  onClick: () => dialog.close(),
                },
                h(CloseGlyph),
              ),
            ),
            h('div', { className: 'sn-modal-body' }, body),
            errorText === null ? null : h('p', { className: 'sn-error', role: 'alert' }, errorText),
            h(
              'footer',
              { className: 'sn-modal-foot' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-btn',
                  onClick: () => dialog.close(),
                },
                t('dialog.cancel'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'sn-btn sn-btn-primary',
                  disabled: state.busy,
                  onClick: () => dialog.save(),
                },
                state.busy ? t('dialog.saving') : isFolder ? t('dialog.saveFolder') : t('dialog.save'),
              ),
            ),
          ),
        )
      }

      const css = `
.sn-page { display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 1.6; }
.sn-page *, .sn-mask *, .sn-mask { box-sizing: border-box; }
.sn-scroll { flex: 1; min-height: 0; overflow: auto; scrollbar-gutter: stable; }
.sn-content { max-width: 1080px; margin: 0 auto; padding: 28px clamp(24px, 4vw, 48px) 56px; }
.sn-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 22px; }
[data-platform='darwin'] .sn-head { padding-top: var(--dsh-frame-top-clearance, 0px); }
.sn-head-text { min-width: 0; }
.sn-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.sn-hint { margin: 6px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.sn-head-actions { display: flex; flex: none; align-items: center; gap: 12px; padding-top: 2px; }
.sn-search { position: relative; display: flex; align-items: center; }
.sn-search-icon { position: absolute; left: 10px; display: inline-flex; color: var(--dsw-alias-label-secondary); pointer-events: none; }
.sn-search-input { width: 220px; max-width: 40vw; height: 32px; padding: 0 10px 0 30px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }
.sn-search-input::placeholder { color: var(--dsw-alias-label-secondary); }
.sn-search-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sn-btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; cursor: pointer; transition: background .14s ease, border-color .14s ease; }
.sn-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
.sn-btn:disabled { opacity: .55; cursor: default; }
.sn-btn-primary { border-color: transparent; background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); color: var(--dsw-alias-label-primary-foreground, #fff); }
.sn-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); filter: brightness(1.06); }
.sn-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 20px; }
.sn-chip-wrap { position: relative; display: inline-flex; align-items: center; }
.sn-chip { display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12.5px; cursor: pointer; transition: background .14s ease, color .14s ease; }
.sn-chip:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sn-chip[data-active='true'] { background: var(--dsw-alias-label-primary); border-color: transparent; color: var(--dsw-alias-bg-base); }
.sn-chip-count { font-size: 11px; opacity: .72; }
.sn-chip-menu { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; margin-left: -6px; padding: 0; border: none; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sn-chip-menu:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sn-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px; align-items: start; }
.sn-card { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 15px 16px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: radial-gradient(120% 70% at 100% 0%, color-mix(in srgb, var(--sn-accent) 13%, transparent), transparent 62%), var(--dsw-alias-bg-layer-1); cursor: pointer; overflow: hidden; transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease; }
.sn-card::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 4px; background: var(--sn-accent); }
.sn-card:nth-child(3n + 2) { transform: rotate(-0.35deg); }
.sn-card:nth-child(3n) { transform: rotate(0.3deg); }
.sn-card:hover, .sn-card:focus-within { transform: rotate(0deg) translateY(-2px); border-color: var(--dsw-alias-border-l2); box-shadow: 0 10px 24px rgba(0, 0, 0, .10); }
.sn-card-head { position: relative; display: flex; align-items: flex-start; gap: 8px; }
.sn-dot { flex: none; width: 7px; height: 7px; margin-top: 7px; border-radius: 50%; background: var(--sn-accent); }
.sn-card-title { flex: 1; min-width: 0; margin: 0; padding: 0; border: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; font-weight: 500; line-height: 1.45; text-align: left; cursor: pointer; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word; }
.sn-card-title:hover { text-decoration: underline; text-underline-offset: 3px; }
.sn-card-tools { display: flex; flex: none; gap: 2px; opacity: 0; transition: opacity .14s ease; }
.sn-card:hover .sn-card-tools, .sn-card:focus-within .sn-card-tools { opacity: 1; }
@media (hover: none) { .sn-card-tools { opacity: 1; } }
.sn-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sn-icon-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sn-icon-btn-danger:hover { color: var(--dsw-alias-state-error-primary); }
.sn-card-excerpt { position: relative; margin: 0; font-size: 13px; line-height: 1.65; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-word; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; }
.sn-card-note { position: relative; margin: 0; padding: 6px 10px; border-left: 2px solid var(--sn-accent); border-radius: 0 6px 6px 0; background: color-mix(in srgb, var(--sn-accent) 8%, transparent); font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-word; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.sn-card-foot { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 2px; padding-top: 8px; border-top: 1px dashed var(--dsw-alias-border-l2); }
.sn-card-session { display: inline-flex; align-items: center; gap: 5px; min-width: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sn-card-session-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sn-card-time { flex: none; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.sn-confirm { position: relative; display: flex; align-items: center; gap: 8px; margin-top: 2px; padding-top: 8px; border-top: 1px dashed var(--dsw-alias-border-l2); }
.sn-confirm-text { flex: 1; min-width: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sn-mini { display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer; }
.sn-mini:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.sn-mini:disabled { opacity: .55; cursor: default; }
.sn-mini-danger { border-color: transparent; background: var(--dsw-static-red-600, #ec1313); color: #fff; }
.sn-mini-danger:hover:not(:disabled) { background: var(--dsw-static-red-600, #ec1313); filter: brightness(1.08); }
.sn-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 64px 24px 72px; text-align: center; }
.sn-empty-title { margin: 8px 0 0; font-size: 15px; font-weight: 500; }
.sn-empty-body { max-width: 420px; margin: 0; font-size: 13px; line-height: 1.7; color: var(--dsw-alias-label-secondary); }
.sn-total { margin: 22px 2px 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sn-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); color: var(--dsw-alias-label-primary); font-size: 13px; }
.sn-skeleton { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px; }
.sn-skeleton-card { height: 150px; border-radius: 14px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); animation: sn-pulse 1.4s ease-in-out infinite; }
@keyframes sn-pulse { 0%, 100% { opacity: .55; } 50% { opacity: .95; } }
.sn-toast { position: fixed; left: 50%; bottom: 32px; z-index: 80; max-width: 80vw; padding: 9px 14px; border-radius: 10px; background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); box-shadow: 0 10px 28px rgba(0, 0, 0, .22); font-size: 13px; transform: translateX(-50%); }
.sn-tabs { display: flex; gap: 2px; margin: 2px 0 20px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sn-tab { position: relative; display: inline-flex; align-items: center; gap: 6px; padding: 8px 10px 9px; border: none; border-bottom: 2px solid transparent; margin-bottom: -1px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; cursor: pointer; }
.sn-tab:hover { color: var(--dsw-alias-label-primary); }
.sn-tab[data-active='true'] { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-label-primary); font-weight: 500; }
.sn-tab-count { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 18px; text-align: center; }
.sn-todo-view { display: flex; flex-direction: column; gap: 20px; padding-bottom: 24px; }
.sn-todo-add { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sn-todo-input { flex: 1 1 240px; }
.sn-todo-date { width: 142px; }
.sn-todo-time { width: 104px; }
.sn-todo-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-top: -8px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sn-todo-note { opacity: .8; }
.sn-todo-group { display: flex; flex-direction: column; gap: 2px; }
.sn-todo-group-head { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font: inherit; font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-secondary); text-align: left; }
.sn-todo-group-head[data-tone='overdue'] { color: var(--dsw-alias-state-error-primary); }
.sn-todo { display: flex; align-items: flex-start; gap: 10px; padding: 8px; border: 1px solid transparent; border-radius: 10px; }
.sn-todo:hover, .sn-todo:focus-within { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); }
.sn-check { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 18px; height: 18px; margin-top: 1px; padding: 0; border: 1.5px solid var(--dsw-alias-border-l3, #cfd3d8); border-radius: 50%; background: transparent; color: #fff; cursor: pointer; transition: background .12s ease, border-color .12s ease; }
.sn-check:hover { border-color: var(--dsw-alias-state-success-primary); }
.sn-todo[data-done='true'] .sn-check { border-color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-state-success-primary); }
.sn-todo-main { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; }
.sn-todo-text { font-size: 13.5px; line-height: 1.55; color: var(--dsw-alias-label-primary); word-break: break-word; }
.sn-todo[data-done='true'] .sn-todo-text { color: var(--dsw-alias-label-secondary); text-decoration: line-through; }
.sn-todo-due { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.sn-todo-due[data-overdue='true'] { color: var(--dsw-alias-state-error-primary); }
.sn-todo-tools { display: flex; flex: none; gap: 2px; opacity: 0; transition: opacity .14s ease; }
.sn-todo:hover .sn-todo-tools, .sn-todo:focus-within .sn-todo-tools { opacity: 1; }
@media (hover: none) { .sn-todo-tools { opacity: 1; } }
.sn-todo-edit { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.sn-todo-edit .sn-input { flex: 1 1 200px; }
.sn-todo-done .sn-todo-group-head { margin-bottom: 4px; }
.sn-link { border: none; background: transparent; padding: 0; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; }
.sn-link:hover { color: var(--dsw-alias-label-primary); }
.sn-pin { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.sn-pin:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.sn-pin[data-pinned='true'] { color: var(--dsw-static-amber-500, #f59e0b); }
.sn-pin:disabled { opacity: .5; cursor: default; }
.sn-mask { position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, .24)); pointer-events: auto; overscroll-behavior: contain; }
.sn-modal { display: flex; flex-direction: column; width: min(560px, 100%); max-height: min(84vh, 760px); border: 1px solid var(--dsw-alias-border-l2); border-radius: 16px; background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); box-shadow: 0 26px 64px rgba(0, 0, 0, .3); overflow: hidden; }
.sn-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 18px 10px; }
.sn-modal-title { margin: 0; font-size: 15px; font-weight: 500; }
.sn-modal-body { flex: 1; min-height: 0; overflow: auto; padding: 4px 18px 6px; }
.sn-form { display: flex; flex-direction: column; gap: 14px; padding-bottom: 8px; }
.sn-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.sn-field-grow { flex: 1; }
.sn-field-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sn-input, .sn-textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.6; }
.sn-input:focus-visible, .sn-textarea:focus-visible, .sn-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sn-textarea { resize: vertical; min-height: 64px; white-space: pre-wrap; }
.sn-textarea-excerpt { min-height: 132px; }
.sn-select { appearance: auto; }
.sn-row { display: flex; align-items: flex-end; gap: 14px; }
.sn-swatches { display: flex; flex-wrap: wrap; gap: 6px; }
.sn-swatch { width: 22px; height: 22px; padding: 0; border: 2px solid transparent; border-radius: 50%; background: var(--sn-accent); cursor: pointer; }
.sn-swatch[data-active='true'] { box-shadow: 0 0 0 2px var(--dsw-alias-bg-overlay), 0 0 0 3.5px var(--sn-accent); }
.sn-source { display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; max-width: 100%; padding: 4px 9px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sn-source-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sn-note-line { margin: -6px 0 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sn-error { margin: 0; padding: 0 18px 8px; color: var(--dsw-alias-state-error-primary); font-size: 12.5px; }
.sn-modal-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 12px 18px 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.sn-folder-danger { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px; border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); font-size: 12.5px; color: var(--dsw-alias-label-secondary); }
.sn-link-danger { align-self: flex-start; padding: 0; border: none; background: transparent; color: var(--dsw-alias-state-error-primary); font: inherit; font-size: 12.5px; cursor: pointer; }
.sn-link-danger:hover { text-decoration: underline; text-underline-offset: 3px; }
`

      ctx.effect(() => ctx.locale.register(NS, 'en', en), 'sticky-notes: English copy')
      ctx.effect(() => ctx.locale.register(NS, 'zh', zh), 'sticky-notes: Chinese copy')

      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.stickyNotes = ''
        style.textContent = css
        document.head.appendChild(style)
        return () => {
          style.remove()
        }
      }, 'sticky-notes: stylesheet')

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'sticky-notes',
        order: 6,
        label: () => translate('panel.title'),
        locale: NS,
      }, StickerPanelIcon))

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'sticky-notes',
        locale: NS,
      }, StickerWall))

      ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
        name: 'conversation.chat.assistant-actions',
        id: 'sticky-notes-save',
        order: 9,
        label: () => translate('pin.save'),
        locale: NS,
      }, SaveReplyAction))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'sticky-notes-dialog',
        order: 40,
        locale: NS,
      }, StickerDialog))
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
