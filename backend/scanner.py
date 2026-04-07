import hashlib
import os
import threading
from collections import defaultdict
from typing import Dict, List, Optional, Tuple


# Directories to skip during scanning
_SKIP_DIRS = frozenset({
    "$recycle.bin",
    "system volume information",
    "windows",
    ".git",
    "__pycache__",
    "node_modules",
    ".cache",
    ".venv",
    "venv",
})


class Scanner:
    def __init__(self, scan_id: str, path: str, min_size: int = 0) -> None:
        self.scan_id = scan_id
        self.path = path
        self.min_size = min_size

        # Progress state
        self.phase: str = "idle"
        self.files_scanned: int = 0
        self.files_hashed: int = 0
        self.total_hashed: int = 0
        self.current_file: str = ""
        self.completed: bool = False
        self.error: Optional[str] = None

        # Results
        self._all_files: List[Tuple[str, int]] = []
        self._file_sizes: Dict[str, int] = {}
        self._hash_map: Dict[str, List[str]] = defaultdict(list)
        self._lock = threading.Lock()

    # ------------------------------------------------------------------
    # Status
    # ------------------------------------------------------------------

    def get_status(self) -> dict:
        pct = 0
        if self.phase == "hashing" and self.total_hashed > 0:
            pct = int((self.files_hashed / self.total_hashed) * 100)
        elif self.completed:
            pct = 100

        return {
            "phase": self.phase,
            "files_scanned": self.files_scanned,
            "total_hashed": self.total_hashed,
            "files_hashed": self.files_hashed,
            "current_file": self.current_file,
            "completed": self.completed,
            "error": self.error,
            "percent": pct,
        }

    # ------------------------------------------------------------------
    # Scan entry point (runs in thread pool)
    # ------------------------------------------------------------------

    def scan(self) -> None:
        try:
            self.phase = "scanning"
            self._collect_files()
            self.phase = "hashing"
            self._find_duplicates()
            self.phase = "done"
        except Exception as exc:
            self.error = str(exc)
        finally:
            self.completed = True

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _collect_files(self) -> None:
        for root, dirs, files in os.walk(self.path):
            # Prune unwanted directories in-place
            dirs[:] = [
                d for d in dirs
                if d.lower() not in _SKIP_DIRS and not d.startswith(".")
            ]
            for fname in files:
                fpath = os.path.join(root, fname)
                try:
                    size = os.path.getsize(fpath)
                    if size >= self.min_size and size > 0:
                        self._all_files.append((fpath, size))
                        self._file_sizes[fpath] = size
                except (OSError, PermissionError):
                    pass
                self.files_scanned += 1

    def _md5(self, path: str) -> Optional[str]:
        h = hashlib.md5()
        try:
            with open(path, "rb") as fh:
                while chunk := fh.read(65536):
                    h.update(chunk)
            return h.hexdigest()
        except (OSError, PermissionError):
            return None

    def _find_duplicates(self) -> None:
        # Group by size — only hash files that share the same size
        size_groups: Dict[int, List[str]] = defaultdict(list)
        for fpath, size in self._all_files:
            size_groups[size].append(fpath)

        candidates = [
            (size, paths)
            for size, paths in size_groups.items()
            if len(paths) > 1
        ]
        self.total_hashed = sum(len(p) for _, p in candidates)

        for size, paths in candidates:
            for fpath in paths:
                self.current_file = fpath
                digest = self._md5(fpath)
                if digest:
                    key = f"{size}:{digest}"
                    with self._lock:
                        self._hash_map[key].append(fpath)
                self.files_hashed += 1

    # ------------------------------------------------------------------
    # Result accessors
    # ------------------------------------------------------------------

    def get_duplicates(self) -> dict:
        groups = [
            {
                "key": key,
                "file_size": self._file_sizes.get(paths[0], 0),
                "wasted_bytes": self._file_sizes.get(paths[0], 0) * (len(paths) - 1),
                "files": paths,
                "count": len(paths),
            }
            for key, paths in self._hash_map.items()
            if len(paths) > 1
        ]
        groups.sort(key=lambda x: x["wasted_bytes"], reverse=True)
        return {
            "groups": groups,
            "group_count": len(groups),
            "total_wasted_bytes": sum(g["wasted_bytes"] for g in groups),
        }

    def get_large_files(self, limit: int = 100) -> dict:
        files = [{"path": p, "size": s} for p, s in self._all_files]
        files.sort(key=lambda x: x["size"], reverse=True)
        return {"files": files[:limit]}

    def get_stats(self) -> dict:
        dup = self.get_duplicates()
        return {
            "total_files": len(self._all_files),
            "total_size_bytes": sum(s for _, s in self._all_files),
            "duplicate_groups": dup["group_count"],
            "wasted_bytes": dup["total_wasted_bytes"],
        }
