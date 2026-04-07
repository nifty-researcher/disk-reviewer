# DiskReviewer

A local web app that scans your disk for duplicate files, large files, and redundant app installations (Python, conda, etc.), then lets you clean them up interactively.

## Features

| Feature                | Description                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------- |
| **Duplicate Finder**   | Groups identical files by MD5 hash. Shows wasted space per group.                     |
| **Large Files**        | Lists the top 100 largest files in the scanned directory.                             |
| **Path Analyzer**      | Detects multiple Python / conda / Anaconda installations and similar directory names. |
| **Safe Deletion**      | Sends files to the Recycle Bin (via `send2trash`) so you can restore them if needed.  |
| **Real-time Progress** | Live progress bar via Server-Sent Events while scanning.                              |

> ⚠️ **Warning!** Reviewer currently relies on filenames at the end of path. Some files may be critical for applications to function. Path analysis automatically makes changes to directories. Use this version with caution.

## Quick Start

### Prerequisites

- **Python 3.11+** (for the backend)
- **Node.js 18+** (for the frontend)

### 1 – Install & run (Windows)

Double-click **`start.bat`** — it installs dependencies and launches both servers automatically.

Then open **http://localhost:5173** in your browser.

### 2 – Manual startup

**Backend:**

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**Frontend (separate terminal):**

```bash
cd frontend
npm install
npm run dev
```

## Usage

1. Enter the directory path you want to scan (e.g. `C:\Users\YourName`)
2. Optionally set a minimum file size to skip tiny files
3. Click **Start Scan** — a progress bar shows while scanning
4. Switch between tabs:
   - **Overview** — summary stats
   - **Duplicates** — expand groups, click "Auto-select duplicates", then confirm deletion
   - **Large Files** — see what's consuming the most space
   - **Path Analysis** — Python installations and folders found in multiple places

## Screenshots

| Overview                       | Set File Size                       |
| ------------------------------ | ----------------------------------- |
| ![Overview](screenshots/1.png) | ![Set File Size](screenshots/2.png) |

| File Scanner                        | File Processor                       |
| ----------------------------------- | ------------------------------------ |
| ![File Scanner ](screenshots/3.png) | ![File Processor](screenshots/4.png) |

## Project Structure

```
disk-reviewer/
├── backend/
│   ├── main.py          FastAPI app & all API routes
│   ├── scanner.py       File collection + MD5 duplicate detection
│   ├── analyzer.py      Python install finder & similar-dir analysis
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.jsx              Main app + state management
│   │   ├── api/index.js         API client
│   │   ├── utils.js             formatBytes, basename helpers
│   │   └── components/
│   │       ├── ScanForm.jsx     Directory input
│   │       ├── Progress.jsx     Real-time progress bar
│   │       ├── StatsCards.jsx   Overview cards
│   │       ├── DuplicatesView.jsx  Interactive duplicate groups
│   │       ├── LargeFilesView.jsx  Largest-files table
│   │       └── PathAnalyzer.jsx    Python installs & similar dirs
│   └── package.json
└── start.bat            One-click launcher
```

## API Reference

| Method | Endpoint                           | Description                  |
| ------ | ---------------------------------- | ---------------------------- |
| POST   | `/api/scan`                        | Start a background scan      |
| GET    | `/api/scan/{id}/progress`          | SSE stream for live progress |
| GET    | `/api/scan/{id}/duplicates`        | Get duplicate groups         |
| GET    | `/api/scan/{id}/large-files`       | Get largest files            |
| GET    | `/api/scan/{id}/stats`             | Get summary stats            |
| GET    | `/api/analyze/python`              | Find Python installations    |
| GET    | `/api/analyze/similar-dirs?path=…` | Find same-named directories  |
| POST   | `/api/files/delete`                | Move files to Recycle Bin    |
| POST   | `/api/files/move`                  | Move files to a new location |
