# Source-Archive

`Source-Archive` is a desktop app for archiving local PDFs and public web pages for offline retrieval.

It uses Electron for the desktop shell, SQLite for metadata, and app-managed local storage for archived PDFs. Users can add a source, attach manual metadata, browse saved sources, filter by tags, edit metadata, open the archived PDF, reopen the original URL for web captures, and delete sources locally.

## Summary

Core capabilities:
- Archive an existing PDF into managed local storage
- Archive a public `http` or `https` web page by rendering it in Electron and saving a PDF snapshot
- Add manual metadata: title, note, and tags
- Browse saved sources with multi-tag filtering using AND semantics
- Edit metadata after creation
- Open archived PDFs in the default PDF viewer
- Open original URLs in the default browser for URL-based sources
- Delete both metadata and the stored PDF with confirmation

Current scope:
- Single-user desktop usage
- Public web pages only for URL capture
- Fully local storage with no backend, sync, or telemetry
- Duplicate sources are allowed

## Stack

- Electron
- Vite
- TypeScript
- `better-sqlite3`
- Electron Builder for desktop packaging

Code layout:
- `src/main/`: Electron main process, filesystem access, SQLite access, source services, IPC
- `src/preload/`: narrow preload bridge exposed to the renderer
- `src/renderer/`: desktop UI
- `src/shared/`: shared types and constants
- `test/`: automated tests for storage and service-layer behavior
- `Notes/`: specs, roadmaps, and developer notes

## Setup

Requirements:
- macOS or Windows
- Node.js and npm

Install dependencies:

```bash
npm install
```

The project uses `electron-rebuild` in `postinstall` so the native SQLite module is rebuilt for the Electron version in use.

## Development

Run the desktop app in development mode:

```bash
npm run dev
```

Useful scripts:

```bash
npm run typecheck
npm test
npm run build
```

Debug storage initialization without launching the full UI:

```bash
npm run debug:storage
```

## Building Packages

Create a packaged app for the current platform:

macOS:

```bash
npm run dist:mac
```

Windows:

```bash
npm run dist:win
```

Build output:
- macOS: `release/*.dmg` and `release/*.zip`
- Windows: `release/Source-Archive-<version>.exe`
- Electron Builder unpacked app folders under `release/` for the target platform

Notes:
- The macOS target currently produces unsigned archives and does not include notarization
- The Windows target is a portable `.exe`, not an installer
- Packaged apps are currently unsigned
- If no custom icon is configured, Electron Builder will use the default Electron icon

## Data Storage

Development builds and packaged builds store data in different places.

Development:
- Data lives in the project under `.source-archive-dev-data/`
- Expected contents:
  - `source-archive.db`
  - `pdfs/`
  - `captures/`

Packaged app:
- Data lives under Electron's platform-specific user data directory
- The app stores its files in a `storage/` subdirectory of the packaged app's `userData` path
- In practice this is typically something like:
  - macOS: `~/Library/Application Support/Source Archive/storage/`
  - Windows: `C:\Users\<you>\AppData\Roaming\Source Archive\storage\`

The Browse screen includes an `Open Storage Folder` button so the active storage location can be opened in the platform file manager.

To reset local development data:
- close the app
- close any SQLite viewer using the DB
- delete `.source-archive-dev-data/`
- start the app again

## Functional Details

### Source Types

PDF sources:
- A selected `.pdf` file is copied into managed storage
- The archived copy is independent from the original file on disk

URL sources:
- The app validates the URL in the main process
- Electron loads the page in a hidden browser context
- The page is exported to PDF
- The stored PDF path and original URL are saved together only after capture succeeds

### Metadata

Each source stores:
- source type: `pdf` or `url`
- title
- optional note
- optional original URL for URL sources
- stored PDF path
- created/updated timestamps
- zero or more tags

Metadata rules:
- Title, note, and tags are editable
- Original URL and archived PDF content are immutable after creation
- Tags are normalized case-insensitively
- Duplicate tag names with different casing collapse to one stored tag
- Duplicate sources are allowed

### Browse Behavior

- Sources are listed with title, note, type, tags, and created date
- Tag filters use AND semantics
- Existing tags can be added by click in Add and metadata-edit flows
- URL-based entries expose `Open Original URL`
- Delete removes both the database record and the stored file

### Managed Filenames

Managed filenames are designed to be readable in storage:
- Imported PDFs use sanitized title-based filenames with a unique suffix
- Managed URL archives use title-first filenames that also include hostname, timestamp, and a unique suffix
- Temporary capture files use hostname-first filenames

## Security And Safety Notes

The app is intentionally local-first and narrow in what it exposes.

Security-related design choices:
- The renderer does not get unrestricted Node.js access
- A minimal preload bridge exposes only explicit IPC methods
- Renderer input is validated in the main process before filesystem or database actions
- URL capture runs in a hidden Electron browser context rather than in the normal app UI
- Popup creation is blocked during capture
- The app does not use telemetry, cloud sync, or a remote backend

Data consistency rules:
- A source is only created after the archived PDF exists and the database write succeeds
- URL capture failures do not create partial records
- Delete is coordinated across the file system and database, with explicit failure messages if something goes wrong

Current limitations:
- URL capture is best-effort for ordinary public pages only
- Logged-in, paywalled, protected, or highly dynamic pages may fail or export incompletely
- Packaged builds are unsigned, so macOS Gatekeeper or Windows may show trust warnings depending on the environment

## Testing

Run the automated tests:

```bash
npm test
```

Current automated coverage focuses on stable storage and service-layer behavior, including:
- schema initialization
- tag normalization and reuse
- source creation behavior
- delete consistency
- filter semantics
- URL validation and filename generation
- restart-safe loading
