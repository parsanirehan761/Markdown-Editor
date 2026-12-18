import { useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { renderToStaticMarkup } from 'react-dom/server'
import remarkGfm from 'remark-gfm'
import {
  AlignLeft, Archive, ArrowDownAZ, ArrowLeft, ArrowRight, Bold, BookOpen, Check, CheckSquare,
  ChevronDown, ChevronRight, Clock3, Code2, Columns2, Copy, Download, Ellipsis, Eye,
  FileClock, FileText, Folder, Fullscreen, Heading1, Heading2, ImagePlus, Italic, Keyboard,
  Link2, List, ListOrdered, Menu, Minus, Moon, MoreHorizontal, PanelLeftClose, Plus,
  Printer, Redo2, Search, Settings2, Share2, Sparkles, Star, Strikethrough, Sun,
  Table2, Trash2, Type, Undo2, Upload, X,
} from 'lucide-react'

type Doc = {
  id: string
  title: string
  content: string
  folder: string
  updatedAt: number
  starred: boolean
  deleted: boolean
  history: { content: string; updatedAt: number }[]
}

type View = 'all' | 'recent' | 'starred' | 'templates' | 'trash'
type Mode = 'split' | 'editor' | 'preview'

const STORAGE_KEY = 'markflow.documents.v1'
const templates = [
  { title: 'Meeting notes', label: 'WORK', text: '# Meeting notes\n\n**Date:** {{date}}  ·  **Attendees:**\n\n## Agenda\n- \n\n## Discussion\n\n## Decisions\n- \n\n## Action items\n- [ ] ' },
  { title: 'Project brief', label: 'PRODUCT', text: '# Project brief\n\n> A concise statement of what we are building and why.\n\n## Overview\n\n## Goals\n- \n\n## Scope\n\n## Timeline\n| Milestone | Owner | Due date |\n| --- | --- | --- |\n| Discovery | | |\n\n## Open questions\n' },
  { title: 'README', label: 'DEVELOPMENT', text: '# Project name\n\nA short description of what this project does and who it is for.\n\n## Getting started\n\n### Prerequisites\n\n### Installation\n```bash\nnpm install\n```\n\n## Usage\n\n## Contributing\n\n## License\n' },
  { title: 'Daily journal', label: 'PERSONAL', text: '# {{date}}\n\n## One thing on my mind\n\n## What went well\n- \n\n## What I learned\n\n## Tomorrow\n' },
  { title: 'Technical design', label: 'ENGINEERING', text: '# Technical design: [Feature]\n\n## Context\n\n## Goals and non-goals\n\n## Proposed design\n\n## Alternatives considered\n\n## Risks\n\n## Rollout plan\n' },
  { title: 'Blog article', label: 'WRITING', text: '# Article title\n\n*Subtitle or one-sentence hook.*\n\n## Introduction\n\n## The main idea\n\n## A closer look\n\n## Takeaways\n\n## Conclusion\n' },
]

const starterContent = `# A calmer place to think

Welcome to **MarkFlow** — your writing space, without the noise.

Good ideas rarely arrive in a straight line. Start with a sentence, a question, or a rough outline. You can shape it later.

## A few things to try

- Write in Markdown, then switch to **Preview** to see it take shape
- Press \`⌘/Ctrl + B\` to make selected text **bold**
- Use the toolbar to add structure without leaving the keyboard
- Your notes save automatically in this browser

> The first draft is just you telling yourself the story.

## Keep your momentum

| Shortcut | What it does |
| --- | --- |
| \`⌘/Ctrl + K\` | Find a document |
| \`⌘/Ctrl + N\` | Create a new note |
| \`⌘/Ctrl + S\` | Save right now |

### A small checklist

- [x] Make space to think
- [ ] Write something worth keeping

\`\`\`ts
const nextIdea = "yours"
console.log(\`Let's get it down: \${nextIdea}\`)
\`\`\`
`

function initialDocs(): Doc[] {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (saved) {
    try { return (JSON.parse(saved) as Doc[]).map((doc) => ({ ...doc, folder: doc.folder || 'My notes' })) } catch { localStorage.removeItem(STORAGE_KEY) }
  }
  return [{
    id: crypto.randomUUID(), title: 'A calmer place to think', content: starterContent,
    folder: 'My notes', updatedAt: Date.now(), starred: true, deleted: false, history: [],
  }]
}

function formatTime(timestamp: number) {
  const delta = Date.now() - timestamp
  if (delta < 60_000) return 'Just now'
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function countWords(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

function App() {
  const [docs, setDocs] = useState<Doc[]>(initialDocs)
  const [activeId, setActiveId] = useState('')
  const [folders, setFolders] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('markflow.folders.v1') ?? '["My notes"]')
      return Array.isArray(saved) && saved.every((item) => typeof item === 'string') ? saved : ['My notes']
    } catch { return ['My notes'] }
  })
  const [activeFolder, setActiveFolder] = useState<string | null>(null)
  const [view, setView] = useState<View>('all')
  const [mode, setMode] = useState<Mode>('split')
  const [theme, setTheme] = useState<'dark' | 'light'>(() => localStorage.getItem('markflow.theme') === 'light' ? 'light' : 'dark')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState<'templates' | 'history' | 'settings' | 'shortcuts' | 'rename' | null>(null)
  const [focus, setFocus] = useState(false)
  const [saved, setSaved] = useState(true)
  const [toast, setToast] = useState('')
  const [sortBy, setSortBy] = useState<'updated' | 'name'>('updated')
  const [cardMenuId, setCardMenuId] = useState('')
  const [undoStack, setUndoStack] = useState<string[]>([])
  const [redoStack, setRedoStack] = useState<string[]>([])
  const [fontSize, setFontSize] = useState(16)
  const [mobilePanel, setMobilePanel] = useState<'editor' | 'preview'>('editor')
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const [showOutline, setShowOutline] = useState(true)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const active = docs.find((doc) => doc.id === activeId) ?? docs.find((doc) => !doc.deleted) ?? docs[0]
  const visibleDocs = useMemo(() => {
    let result = docs.filter((doc) => {
      if (view === 'trash') return doc.deleted
      if (doc.deleted) return false
      if (activeFolder && doc.folder !== activeFolder) return false
      if (view === 'starred') return doc.starred
      if (view === 'recent') return true
      return true
    })
    if (query.trim()) result = result.filter((doc) => `${doc.title} ${doc.content}`.toLowerCase().includes(query.toLowerCase()))
    return [...result].sort((a, b) => sortBy === 'name' ? a.title.localeCompare(b.title) : b.updatedAt - a.updatedAt)
  }, [docs, query, sortBy, view])
  const headings = useMemo(() => (active?.content ?? '').split('\n').flatMap((line) => {
    const match = /^(#{1,3})\s+(.+)$/.exec(line)
    return match ? [{ level: match[1].length, text: match[2].replace(/[*`]/g, '') }] : []
  }), [active?.content])
  const words = countWords(active?.content ?? '')
  const characters = active?.content.length ?? 0
  const readingMinutes = Math.max(1, Math.ceil(words / 220))

  useEffect(() => {
    const timer = window.setTimeout(() => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(docs))
      setSaved(true)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [docs])

  useEffect(() => {
    if (!activeId && docs[0]) setActiveId(docs.find((doc) => !doc.deleted)?.id ?? docs[0].id)
  }, [activeId, docs])

  useEffect(() => {
    localStorage.setItem('markflow.theme', theme)
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    localStorage.setItem('markflow.folders.v1', JSON.stringify(folders))
  }, [folders])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 2400)
    return () => window.clearTimeout(timeout)
  }, [toast])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey
      if (mod && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(true); window.setTimeout(() => searchRef.current?.focus(), 0) }
      if (mod && event.key.toLowerCase() === 'n') { event.preventDefault(); createDoc() }
      if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); localStorage.setItem(STORAGE_KEY, JSON.stringify(docs)); setSaved(true); setToast('Saved to this device') }
      if (mod && event.key.toLowerCase() === 'b') { event.preventDefault(); wrapSelection('**') }
      if (mod && event.key.toLowerCase() === 'i') { event.preventDefault(); wrapSelection('*') }
      if (event.key === 'Escape') { setSearchOpen(false); setDialog(null); setMenuOpen(false) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function updateActive(patch: Partial<Doc>) {
    if (!active) return
    if (patch.content !== undefined && patch.content !== active.content) {
      setUndoStack((history) => [...history.slice(-99), active.content])
      setRedoStack([])
    }
    setSaved(false)
    setDocs((current) => current.map((doc) => doc.id === active.id ? { ...doc, ...patch, updatedAt: Date.now() } : doc))
  }

  function undoEdit() {
    if (!active || undoStack.length === 0) return
    const previous = undoStack[undoStack.length - 1]
    setUndoStack((history) => history.slice(0, -1))
    setRedoStack((history) => [...history, active.content])
    setDocs((current) => current.map((doc) => doc.id === active.id ? { ...doc, content: previous, updatedAt: Date.now() } : doc))
    setSaved(false)
  }

  function redoEdit() {
    if (!active || redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    setRedoStack((history) => history.slice(0, -1))
    setUndoStack((history) => [...history, active.content])
    setDocs((current) => current.map((doc) => doc.id === active.id ? { ...doc, content: next, updatedAt: Date.now() } : doc))
    setSaved(false)
  }

  function createDoc(title = 'Untitled note', content = '') {
    const doc: Doc = { id: crypto.randomUUID(), title, content, folder: activeFolder ?? folders[0] ?? 'My notes', updatedAt: Date.now(), starred: false, deleted: false, history: [] }
    setDocs((current) => [doc, ...current])
    setActiveId(doc.id)
    setView('all')
    setDialog(null)
    setToast('New note created')
    window.setTimeout(() => editorRef.current?.focus(), 50)
  }

  function removeDoc(doc: Doc) {
    if (view === 'trash') {
      if (window.confirm(`Permanently delete “${doc.title}”? This cannot be undone.`)) {
        setDocs((current) => current.filter((item) => item.id !== doc.id))
        if (activeId === doc.id) setActiveId('')
        setToast('Note permanently deleted')
      }
    } else {
      setDocs((current) => current.map((item) => item.id === doc.id ? { ...item, deleted: true } : item))
      if (activeId === doc.id) {
        const next = docs.find((item) => !item.deleted && item.id !== doc.id)
        setActiveId(next?.id ?? '')
        if (!next) setView('trash')
      }
      setToast('Moved to trash')
    }
  }

  function createFolder() {
    const name = window.prompt('Name your collection')
    if (!name?.trim()) return
    const folder = name.trim()
    if (folders.some((item) => item.toLowerCase() === folder.toLowerCase())) {
      setToast('A collection with that name already exists')
      return
    }
    setFolders((current) => [...current, folder])
    setActiveFolder(folder)
    setView('all')
    setToast(`Collection “${folder}” created`)
  }

  function moveToFolder(doc: Doc) {
    const destination = window.prompt(`Move “${doc.title}” to which collection?\n${folders.join(', ')}`, doc.folder)
    if (!destination?.trim()) return
    const folder = folders.find((item) => item.toLowerCase() === destination.trim().toLowerCase())
    if (!folder) {
      setToast('Choose an existing collection')
      return
    }
    setDocs((current) => current.map((item) => item.id === doc.id ? { ...item, folder, updatedAt: Date.now() } : item))
    setToast(`Moved to ${folder}`)
  }

  function wrapSelection(marker: string, suffix = marker) {
    const input = editorRef.current
    if (!input || !active) return
    const { selectionStart, selectionEnd, value } = input
    const selected = value.slice(selectionStart, selectionEnd) || 'text'
    const next = `${value.slice(0, selectionStart)}${marker}${selected}${suffix}${value.slice(selectionEnd)}`
    updateActive({ content: next })
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(selectionStart + marker.length, selectionStart + marker.length + selected.length)
    })
  }

  function insertAtCursor(text: string) {
    const input = editorRef.current
    if (!input || !active) return
    const { selectionStart, selectionEnd, value } = input
    const next = `${value.slice(0, selectionStart)}${text}${value.slice(selectionEnd)}`
    updateActive({ content: next })
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(selectionStart + text.length, selectionStart + text.length) })
  }

  function applyTemplate(item: typeof templates[number]) {
    const today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
    createDoc(item.title, item.text.replace(/\{\{date\}\}/g, today))
  }

  function exportDoc(format: 'md' | 'txt' | 'html') {
    if (!active) return
    let content = active.content
    let mime = 'text/markdown'
    let extension = format
    if (format === 'txt') { content = content.replace(/[#>*_`~-]/g, ''); mime = 'text/plain' }
    if (format === 'html') {
      const body = renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkGfm]}>{active.content}</ReactMarkdown>)
      content = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${active.title.replace(/[&<>"]/g, '')}</title><style>body{font:16px/1.7 system-ui;max-width:760px;margin:4rem auto;padding:0 2rem;color:#172033}pre{background:#f1f5f9;padding:1rem;border-radius:8px;overflow:auto}code{font-family:monospace}table{border-collapse:collapse}td,th{padding:.5rem;border:1px solid #dbe2ea}</style></head><body>${body}</body></html>`
      mime = 'text/html'
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }))
    link.download = `${active.title.replace(/[^\w -]/g, '').trim() || 'untitled'}.${extension}`
    link.click()
    URL.revokeObjectURL(link.href)
    setMenuOpen(false)
    setToast(`Exported ${extension.toUpperCase()}`)
  }

  function copyText(text: string, label: string) {
    navigator.clipboard.writeText(text).then(() => setToast(`${label} copied`)).catch(() => setToast('Clipboard access unavailable'))
  }

  function importFile(file?: File) {
    if (!file) return
    if (!/\.(md|markdown|txt)$/i.test(file.name)) { setToast('Choose a .md, .markdown, or .txt file'); return }
    if (file.size > 2_000_000) { setToast('File must be smaller than 2 MB'); return }
    const reader = new FileReader()
    reader.onload = () => createDoc(file.name.replace(/\.(md|markdown|txt)$/i, ''), String(reader.result ?? ''))
    reader.onerror = () => setToast('Could not read that file')
    reader.readAsText(file)
    if (fileRef.current) fileRef.current.value = ''
  }

  function addHistory() {
    if (!active) return
    updateActive({ history: [{ content: active.content, updatedAt: Date.now() }, ...active.history].slice(0, 20) })
    setDialog('history')
  }

  function renameDoc() {
    if (!active) return
    const title = window.prompt('Name this note', active.title)
    if (title?.trim()) updateActive({ title: title.trim() })
  }

  function handleEditorChange(value: string) {
    updateActive({ content: value })
    const input = editorRef.current
    if (input) {
      const before = value.slice(0, input.selectionStart)
      const lines = before.split('\n')
      setCursor({ line: lines.length, column: lines[lines.length - 1].length + 1 })
    }
  }

  function SidebarItem({ icon: Icon, label, active: selected, onClick, count }: {
    icon: typeof FileText; label: string; active?: boolean; onClick: () => void; count?: number
  }) {
    return <button className={`nav-item ${selected ? 'selected' : ''}`} onClick={onClick}><Icon size={16} strokeWidth={1.8} /><span>{label}</span>{count !== undefined && count > 0 && <small>{count}</small>}</button>
  }

  if (!active) {
    return <div className="empty-workspace"><div className="brand-mark"><AlignLeft size={19} /></div><h2>Your workspace is clear</h2><p>Create a note to start writing, or restore something from the trash.</p><button className="primary-button" onClick={() => createDoc()}><Plus size={16} /> New note</button></div>
  }

  return (
    <main className={`app-shell ${focus ? 'focus-mode' : ''} ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''}`} data-theme={theme}>
      {!focus && <aside className="sidebar">
        <div className="brand-row"><div className="brand-mark"><AlignLeft size={17} strokeWidth={2.2} /></div><span className="brand-name">markflow</span><button className="icon-button sidebar-collapse" title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}><PanelLeftClose size={16} /></button></div>
        <button className="new-note" onClick={() => createDoc()}><Plus size={16} /><span className="new-note-label">New note</span><span className="new-note-shortcut">⌘ N</span></button>
        <div className="sidebar-group">
          <div className="group-label">WORKSPACE</div>
          <SidebarItem icon={FileText} label="All notes" active={view === 'all' && activeFolder === null} count={docs.filter((d) => !d.deleted).length} onClick={() => { setView('all'); setActiveFolder(null) }} />
          <SidebarItem icon={Clock3} label="Recently edited" active={view === 'recent'} onClick={() => { setView('recent'); setActiveFolder(null) }} />
          <SidebarItem icon={Star} label="Starred" active={view === 'starred'} count={docs.filter((d) => d.starred && !d.deleted).length} onClick={() => { setView('starred'); setActiveFolder(null) }} />
        </div>
        <div className="sidebar-group">
          <div className="group-label group-label-row">COLLECTIONS <button className="mini-icon" title="Create collection" aria-label="Create collection" onClick={createFolder}><Plus size={13} /></button></div>
          {folders.map((folder) => <button key={folder} className={`nav-item folder-item ${activeFolder === folder ? 'selected' : ''}`} onClick={() => { setView('all'); setActiveFolder(folder); setQuery('') }}><Folder size={16} strokeWidth={1.8} /><span>{folder}</span></button>)}
        </div>
        <div className="sidebar-group">
          <div className="group-label">LIBRARY</div>
          <SidebarItem icon={Sparkles} label="Templates" active={view === 'templates'} onClick={() => { setView('templates'); setDialog('templates') }} />
          <SidebarItem icon={Trash2} label="Trash" active={view === 'trash'} count={docs.filter((d) => d.deleted).length} onClick={() => { setView('trash'); setActiveFolder(null) }} />
        </div>
        <div className="sidebar-spacer" />
        <div className="storage-card"><div className="storage-icon"><Check size={14} /></div><div><strong>Saved on this device</strong><span>Private · available offline</span></div></div>
        <div className="profile-row"><div className="avatar">Y</div><div className="profile-copy"><strong>Your workspace</strong><span>Local workspace</span></div><button className="icon-button" aria-label="Settings" onClick={() => setDialog('settings')}><Settings2 size={16} /></button></div>
      </aside>}

      <section className="main-area">
        <header className="topbar">
          <div className="crumbs">
            {focus ? <button className="icon-button" onClick={() => setFocus(false)} aria-label="Exit focus mode"><ArrowLeft size={16} /></button> : <button className="mobile-menu icon-button" onClick={() => setSearchOpen(true)} aria-label="Open notes"><Menu size={17} /></button>}
            <span className="crumb-muted">{view === 'starred' ? 'Starred' : view === 'trash' ? 'Trash' : 'My notes'}</span><ChevronRight size={13} className="crumb-separator" /><span className="crumb-current">{active.title}</span>
          </div>
          <div className="top-actions">
            <span className={`save-status ${saved ? '' : 'saving'}`}><span className="save-dot" />{saved ? 'Saved' : 'Saving…'}</span>
            <button className="icon-button top-icon" title="Document history" aria-label="Document history" onClick={addHistory}><FileClock size={16} /></button>
            <button className="icon-button top-icon" title={active.starred ? 'Unstar note' : 'Star note'} aria-label={active.starred ? 'Unstar note' : 'Star note'} onClick={() => updateActive({ starred: !active.starred })}><Star size={16} fill={active.starred ? 'currentColor' : 'none'} className={active.starred ? 'star-active' : ''} /></button>
            <div className="action-menu-wrap">
              <button className="share-button" onClick={() => setMenuOpen(!menuOpen)}><Share2 size={15} /> <span>Export</span><ChevronDown size={13} /></button>
              {menuOpen && <div className="dropdown export-menu">
                <div className="dropdown-heading">Export note</div>
                <button onClick={() => exportDoc('md')}><Download size={15} /><span>Markdown <small>.md</small></span></button>
                <button onClick={() => exportDoc('html')}><Code2 size={15} /><span>HTML <small>.html</small></span></button>
                <button onClick={() => exportDoc('txt')}><FileText size={15} /><span>Plain text <small>.txt</small></span></button>
                <button onClick={() => { window.print(); setMenuOpen(false) }}><Printer size={15} /><span>Print / save PDF</span></button>
                <div className="dropdown-divider" />
                <button onClick={() => copyText(active.content, 'Markdown')}><Copy size={15} /><span>Copy Markdown</span></button>
              </div>}
            </div>
            <button className="icon-button top-icon more-button" aria-label="More note actions" onClick={() => setMenuOpen(!menuOpen)}><MoreHorizontal size={17} /></button>
          </div>
        </header>

        <div className="toolbar">
          <div className="toolbar-set">
            <button title="Heading 1" aria-label="Heading 1" onClick={() => insertAtCursor('# ')}><Heading1 size={17} /></button>
            <button title="Heading 2" aria-label="Heading 2" onClick={() => insertAtCursor('## ')}><Heading2 size={17} /></button>
            <span className="tool-divider" />
            <button title="Bold (Ctrl+B)" aria-label="Bold" onClick={() => wrapSelection('**')}><Bold size={16} /></button>
            <button title="Italic (Ctrl+I)" aria-label="Italic" onClick={() => wrapSelection('*')}><Italic size={16} /></button>
            <button title="Strikethrough" aria-label="Strikethrough" onClick={() => wrapSelection('~~')}><Strikethrough size={16} /></button>
            <button title="Inline code" aria-label="Inline code" onClick={() => wrapSelection('`')}><Code2 size={16} /></button>
            <button title="Insert link" aria-label="Insert link" onClick={() => wrapSelection('[', '](https://example.com)')}><Link2 size={16} /></button>
            <button title="Insert image" aria-label="Insert image" onClick={() => insertAtCursor('![alt text](https://example.com/image.png)')}><ImagePlus size={16} /></button>
            <span className="tool-divider" />
            <button title="Bullet list" aria-label="Bullet list" onClick={() => insertAtCursor('\n- ')}><List size={16} /></button>
            <button title="Numbered list" aria-label="Numbered list" onClick={() => insertAtCursor('\n1. ')}><ListOrdered size={16} /></button>
            <button title="Task list" aria-label="Task list" onClick={() => insertAtCursor('\n- [ ] ')}><CheckSquare size={16} /></button>
            <button title="Quote" aria-label="Quote" onClick={() => insertAtCursor('\n> ')}><BookOpen size={16} /></button>
            <button title="Insert table" aria-label="Insert table" onClick={() => insertAtCursor('\n| Column 1 | Column 2 |\n| --- | --- |\n|  |  |\n')}><Table2 size={16} /></button>
            <button title="Code block" aria-label="Code block" onClick={() => insertAtCursor('\n```text\n\n```\n')}><Code2 size={16} /></button>
            <button title="Horizontal rule" aria-label="Horizontal rule" onClick={() => insertAtCursor('\n---\n')}><Minus size={16} /></button>
          </div>
          <div className="toolbar-right">
            <button className="icon-button toolbar-history" title="Undo" aria-label="Undo" onClick={undoEdit}><Undo2 size={15} /></button>
            <button className="icon-button toolbar-history" title="Redo" aria-label="Redo" onClick={redoEdit}><Redo2 size={15} /></button>
            <span className="tool-divider" />
            <div className="mode-toggle" aria-label="Editor layout">
              <button className={mode === 'editor' ? 'mode-selected' : ''} title="Editor only" aria-label="Editor only" onClick={() => setMode('editor')}><AlignLeft size={15} /></button>
              <button className={mode === 'split' ? 'mode-selected' : ''} title="Split view" aria-label="Split view" onClick={() => setMode('split')}><Columns2 size={15} /></button>
              <button className={mode === 'preview' ? 'mode-selected' : ''} title="Preview only" aria-label="Preview only" onClick={() => setMode('preview')}><Eye size={15} /></button>
            </div>
            <button className={`icon-button focus-button ${focus ? 'active' : ''}`} title="Focus mode" aria-label="Focus mode" onClick={() => setFocus(!focus)}><Fullscreen size={15} /></button>
          </div>
        </div>

        <div className={`workspace ${mode === 'editor' ? 'editor-only' : ''} ${mode === 'preview' ? 'preview-only' : ''} ${mobilePanel === 'preview' ? 'mobile-preview' : ''}`}>
          <article className="editor-pane">
            <div className="editor-scroll">
              <div className="document-header">
                <div className="document-eyebrow"><span className="eyebrow-dot" /> PERSONAL NOTE <span className="eyebrow-separator">/</span> {formatTime(active.updatedAt).toUpperCase()}</div>
                <input className="title-input" value={active.title} onChange={(event) => updateActive({ title: event.target.value })} aria-label="Note title" placeholder="Untitled note" />
                <div className="title-meta"><span><FileText size={13} /> Markdown</span><button onClick={renameDoc}>Rename <ChevronDown size={12} /></button></div>
              </div>
              <div className="writing-area">
                <div className="line-gutter" aria-hidden="true">{Array.from({ length: Math.max(20, active.content.split('\n').length) }, (_, index) => <span className={cursor.line === index + 1 ? 'current-line' : ''} key={index}>{index + 1}</span>)}</div>
                <textarea
                  ref={editorRef}
                  className="markdown-editor"
                  value={active.content}
                  onChange={(event) => handleEditorChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Tab') {
                      event.preventDefault()
                      const input = event.currentTarget
                      const start = input.selectionStart
                      const end = input.selectionEnd
                      updateActive({ content: `${input.value.slice(0, start)}  ${input.value.slice(end)}` })
                      requestAnimationFrame(() => input.setSelectionRange(start + 2, start + 2))
                    }
                    if (event.key === 'Enter') {
                      const input = event.currentTarget
                      const before = input.value.slice(0, input.selectionStart)
                      const currentLine = before.split('\n').pop() ?? ''
                      const list = /^(\s*)([-*+]|\d+\.)\s/.exec(currentLine)
                      if (list) {
                        event.preventDefault()
                        insertAtCursor(`\n${list[1]}${list[2]} `)
                      }
                    }
                  }}
                  onClick={() => {
                    const input = editorRef.current
                    if (!input) return
                    const before = input.value.slice(0, input.selectionStart).split('\n')
                    setCursor({ line: before.length, column: before[before.length - 1].length + 1 })
                  }}
                  onKeyUp={() => {
                    const input = editorRef.current
                    if (!input) return
                    const before = input.value.slice(0, input.selectionStart).split('\n')
                    setCursor({ line: before.length, column: before[before.length - 1].length + 1 })
                  }}
                  spellCheck
                  style={{ fontSize }}
                  aria-label="Markdown editor"
                  placeholder="Start writing in Markdown…"
                />
              </div>
            </div>
            <footer className="editor-footer">
              <div className="footer-left"><span className="markdown-badge">MD</span><span>{cursor.line}:{cursor.column}</span><span className="footer-divider" /><span>{words} words</span></div>
              <div className="footer-right"><span>{characters} characters</span><span className="footer-divider" /><span>{readingMinutes} min read</span></div>
            </footer>
          </article>
          {mode !== 'editor' && <aside className="preview-pane">
            <div className="preview-top">
              <div className="preview-title"><Eye size={15} /><span>Preview</span><span className="live-pill"><i /> LIVE</span></div>
              <div className="preview-actions"><button className="icon-button" title="Outline" aria-label="Toggle outline" onClick={() => setShowOutline(!showOutline)}><AlignLeft size={15} /></button><button className="icon-button" title="Copy Markdown" aria-label="Copy Markdown" onClick={() => copyText(active.content, 'Markdown')}><Copy size={14} /></button><button className="icon-button" title="Preview options" aria-label="Preview options" onClick={() => setToast('Preview is synchronized with your editor')}><Ellipsis size={16} /></button></div>
            </div>
            <div className="preview-content">
              <div className="rendered-markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{active.content}</ReactMarkdown>
              </div>
              {showOutline && headings.length > 0 && <div className="outline-card">
                <div className="outline-heading">ON THIS PAGE</div>
                {headings.slice(0, 8).map((heading, index) => <button key={`${heading.text}-${index}`} className={`outline-link indent-${heading.level}`} onClick={() => {
                  const lineIndex = active.content.split('\n').findIndex((line) => line.replace(/^#+\s+/, '').trim() === heading.text)
                  const input = editorRef.current
                  if (input && lineIndex >= 0) {
                    const position = active.content.split('\n').slice(0, lineIndex).reduce((sum, line) => sum + line.length + 1, 0)
                    input.focus()
                    input.setSelectionRange(position, position)
                    input.scrollTop = Math.max(0, lineIndex * fontSize * 1.65)
                  }
                }}><span />{heading.text}</button>)}
              </div>}
            </div>
            <div className="preview-footer"><span><span className="preview-sync-dot" /> Preview is up to date</span><span>GFM</span></div>
          </aside>}
        </div>
      </section>

      {!focus && <aside className="notes-panel">
        <div className="panel-search-wrap"><Search size={15} /><input placeholder="Find a note..." value={query} onChange={(event) => setQuery(event.target.value)} onFocus={() => setSearchOpen(true)} /><kbd>⌘ K</kbd></div>
        {view === 'templates' ? <div className="notes-heading"><div><span>YOUR LIBRARY</span><h2>Templates</h2></div><button className="icon-button" onClick={() => setDialog('templates')} aria-label="Browse templates"><ArrowRight size={16} /></button></div> : <div className="notes-heading"><div><span>{view === 'trash' ? 'RECENTLY DELETED' : view === 'starred' ? 'YOUR FAVORITES' : 'YOUR LIBRARY'}</span><h2>{view === 'trash' ? 'Trash' : view === 'starred' ? 'Starred' : 'All notes'} <span className="note-count">{visibleDocs.length}</span></h2></div><button className="icon-button" onClick={() => setSortBy(sortBy === 'updated' ? 'name' : 'updated')} aria-label={`Sort by ${sortBy === 'updated' ? 'name' : 'recently edited'}`} title={`Sort by ${sortBy === 'updated' ? 'name' : 'recently edited'}`}><ArrowDownAZ size={16} /></button></div>}
        <div className="notes-list">
          {view === 'templates' ? templates.slice(0, 4).map((template) => <button key={template.title} className="template-list-card" onClick={() => applyTemplate(template)}><div className="template-card-icon"><FileText size={16} /></div><div><strong>{template.title}</strong><span>{template.label}</span></div><Plus size={15} /></button>) : visibleDocs.map((doc) =>           <div key={doc.id} className={`note-card ${doc.id === active.id ? 'note-active' : ''}`} onClick={() => { if (!doc.deleted) setActiveId(doc.id) }} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' && !doc.deleted) setActiveId(doc.id) }}>
          <div className="note-card-top"><span className="note-type"><FileText size={12} /> MARKDOWN</span><button className="card-menu" aria-label={`Actions for ${doc.title}`} onClick={(event) => { event.stopPropagation(); if (doc.deleted) { setDocs((current) => current.map((item) => item.id === doc.id ? { ...item, deleted: false } : item)); setToast('Note restored') } else setCardMenuId(cardMenuId === doc.id ? '' : doc.id) }}>{doc.deleted ? <Archive size={14} /> : <MoreHorizontal size={15} />}</button></div>
          {cardMenuId === doc.id && <div className="note-context-menu" onClick={(event) => event.stopPropagation()}>
            <button onClick={() => { createDoc(`${doc.title} copy`, doc.content); setCardMenuId('') }}><Copy size={13} /> Duplicate</button>
            <button onClick={() => { const title = window.prompt('Name this note', doc.title); if (title?.trim()) setDocs((current) => current.map((item) => item.id === doc.id ? { ...item, title: title.trim(), updatedAt: Date.now() } : item)); setCardMenuId('') }}><Type size={13} /> Rename</button>
            <button onClick={() => { moveToFolder(doc); setCardMenuId('') }}><Folder size={13} /> Move to collection</button>
            <button className="danger-action" onClick={() => { removeDoc(doc); setCardMenuId('') }}><Trash2 size={13} /> Move to trash</button>
          </div>}
            <strong className="note-card-title">{doc.title || 'Untitled note'}</strong>
            <p className="note-excerpt">{doc.content.replace(/[#>*_`~-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90) || 'No content yet'}</p>
            <div className="note-card-bottom"><span>{formatTime(doc.updatedAt)}</span><span>{countWords(doc.content)} words</span>{doc.starred && <Star size={12} fill="currentColor" />}</div>
          </div>)}
          {visibleDocs.length === 0 && view !== 'templates' && <div className="list-empty"><div className="empty-icon"><FileText size={19} /></div><strong>{query ? 'No matching notes' : view === 'trash' ? 'Trash is empty' : 'Nothing here yet'}</strong><span>{query ? 'Try another search.' : view === 'trash' ? 'Deleted notes will appear here.' : 'Create a note and your ideas will live here.'}</span>{!query && view !== 'trash' && <button onClick={() => createDoc()}><Plus size={14} /> Create a note</button>}</div>}
        </div>
        <div className="panel-bottom"><button onClick={() => fileRef.current?.click()}><Upload size={15} /> Import Markdown</button><button onClick={() => setDialog('shortcuts')}><Keyboard size={15} /> Keyboard shortcuts <kbd>?</kbd></button><input ref={fileRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden onChange={(event) => importFile(event.target.files?.[0])} /></div>
      </aside>}

      <div className="mobile-bottom-bar"><button className={mobilePanel === 'editor' ? 'mobile-tab-active' : ''} onClick={() => setMobilePanel('editor')}><Type size={16} /> Write</button><button className={mobilePanel === 'preview' ? 'mobile-tab-active' : ''} onClick={() => setMobilePanel('preview')}><Eye size={16} /> Preview</button></div>

      {searchOpen && <div className="overlay search-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSearchOpen(false); setQuery('') } }}>
        <div className="search-dialog"><div className="search-dialog-input"><Search size={18} /><input ref={searchRef} placeholder="Search notes and content..." value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && visibleDocs[0]) { setActiveId(visibleDocs[0].id); setSearchOpen(false) } }} /><kbd>ESC</kbd><button className="icon-button" onClick={() => { setSearchOpen(false); setQuery('') }} aria-label="Close search"><X size={17} /></button></div><div className="search-result-label">{query ? `${visibleDocs.length} RESULTS` : 'RECENT NOTES'}</div>{visibleDocs.slice(0, 6).map((doc) => <button className="search-result" key={doc.id} onClick={() => { setActiveId(doc.id); setSearchOpen(false); setQuery('') }}><div className="search-result-icon"><FileText size={15} /></div><div><strong>{doc.title}</strong><span>{doc.content.replace(/[#>*_`~-]/g, '').replace(/\s+/g, ' ').slice(0, 64)}</span></div><span>{formatTime(doc.updatedAt)}</span></button>)}{visibleDocs.length === 0 && <p className="search-empty">No notes match your search.</p>}<div className="search-hint"><span><kbd>↑</kbd><kbd>↓</kbd> to navigate</span><span><kbd>↵</kbd> to open <kbd>esc</kbd> to close</span></div></div>
      </div>}

      {dialog && <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null) }}>
        <div className="modal">
          <div className="modal-header"><div><span className="modal-overline">{dialog === 'templates' ? 'START WITH A SPARK' : dialog === 'history' ? 'DOCUMENT HISTORY' : dialog === 'settings' ? 'PREFERENCES' : dialog === 'shortcuts' ? 'QUICK REFERENCE' : 'DOCUMENT'}</span><h2>{dialog === 'templates' ? 'Choose a template' : dialog === 'history' ? 'Version history' : dialog === 'settings' ? 'Settings' : dialog === 'shortcuts' ? 'Keyboard shortcuts' : 'Rename note'}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={17} /></button></div>
          {dialog === 'templates' && <div className="template-grid">{templates.map((template) => <button className="template-card" key={template.title} onClick={() => applyTemplate(template)}><div className="template-icon"><FileText size={18} /></div><span className="template-label">{template.label}</span><strong>{template.title}</strong><p>{template.text.split('\n').slice(1, 3).join(' ').replace(/[#*]/g, '').slice(0, 66)}</p><span className="template-cta">Use template <ArrowRight size={13} /></span></button>)}</div>}
          {dialog === 'history' && <div className="history-list">{active.history.length === 0 ? <div className="history-empty"><FileClock size={24} /><strong>No saved versions yet</strong><span>Mark a snapshot before editing to keep a restore point.</span><button className="primary-button" onClick={() => { updateActive({ history: [{ content: active.content, updatedAt: Date.now() }, ...active.history] }); setToast('Version saved'); setDialog(null) }}>Save current version</button></div> : active.history.map((version, index) => <div className="history-item" key={`${version.updatedAt}-${index}`}><div className="history-icon"><Clock3 size={15} /></div><div><strong>{index === 0 ? 'Version saved' : `Version ${active.history.length - index}`}</strong><span>{new Date(version.updatedAt).toLocaleString()} · {countWords(version.content)} words</span></div><button onClick={() => { if (window.confirm('Restore this version? Your current content will be saved in history.')) { updateActive({ content: version.content, history: [{ content: active.content, updatedAt: Date.now() }, ...active.history] }); setDialog(null); setToast('Version restored') } }}>Restore</button></div>)}</div>}
          {dialog === 'settings' && <div className="settings-list"><div className="setting-row"><div><strong>Appearance</strong><span>Choose your writing environment</span></div><button className="setting-choice" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Moon size={15} /> : <Sun size={15} />}{theme === 'dark' ? 'Dark' : 'Light'}<ChevronDown size={13} /></button></div><div className="setting-row"><div><strong>Editor text size</strong><span>Make your writing comfortable to read</span></div><div className="size-control"><button onClick={() => setFontSize(Math.max(13, fontSize - 1))}>−</button><span>{fontSize}px</span><button onClick={() => setFontSize(Math.min(22, fontSize + 1))}>+</button></div></div><div className="setting-row"><div><strong>Local storage</strong><span>Your notes stay in this browser</span></div><span className="settings-status"><span /> Active</span></div></div>}
          {dialog === 'shortcuts' && <div className="shortcut-list">{[['⌘ / Ctrl', 'K', 'Search notes'], ['⌘ / Ctrl', 'N', 'New note'], ['⌘ / Ctrl', 'S', 'Save now'], ['⌘ / Ctrl', 'B', 'Bold selection'], ['⌘ / Ctrl', 'I', 'Italic selection'], ['Tab', '', 'Indent in editor'], ['Esc', '', 'Close dialog']].map(([key, second, label]) => <div className="shortcut-row" key={label}><span>{label}</span><div><kbd>{key}</kbd>{second && <kbd>{second}</kbd>}</div></div>)}</div>}
        </div>
      </div>}

      {toast && <div className="toast"><span className="toast-check"><Check size={13} /></span>{toast}</div>}
    </main>
  )
}

export default App
