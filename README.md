# MarkFlow

MarkFlow is a quiet, local-first Markdown workspace built with React, TypeScript, and Vite. It pairs a focused writing surface with a live GitHub-Flavored Markdown preview and a lightweight notes library.

## Get started

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
npm run preview
```

## Features

- Markdown editor with live preview, GitHub Flavored Markdown, task lists, tables, line numbers, and outline navigation.
- Local autosave using browser storage; notes remain available offline on this device.
- Create, search, star, trash, restore, and sort notes; group them into local collections and move notes between collections.
- Starter templates for meeting notes, project briefs, README files, journals, technical designs, and articles.
- Markdown, HTML, and plain-text downloads; print to PDF through the browser's print dialog.
- Import `.md`, `.markdown`, and `.txt` files up to 2 MB.
- Editor-only, split, preview-only, mobile editor/preview, and focus modes.
- Dark and light themes, adjustable editor size, writing statistics, and keyboard shortcuts.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/⌘ + K` | Search notes |
| `Ctrl/⌘ + N` | Create a note |
| `Ctrl/⌘ + S` | Save now |
| `Ctrl/⌘ + B` | Bold selection |
| `Ctrl/⌘ + I` | Italic selection |
| `Tab` | Indent in the editor |
| `Esc` | Close a dialog |

## Privacy and safety

MarkFlow does not require an account or send notes to a server. Document data and preferences are stored in this browser's local storage. The Markdown preview renders Markdown without enabling raw embedded HTML.

## Current scope

This repository contains the client-side application. Cloud sync, authentication, DOCX/PDF file generation, Mermaid/LaTeX rendering, and AI integrations are not configured. PDF output is available via the browser print dialog; the AI assistant does not simulate responses.
