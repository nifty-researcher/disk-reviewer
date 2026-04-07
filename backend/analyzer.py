import glob
import os
import subprocess
from collections import defaultdict
from typing import Callable, List


class PathAnalyzer:
    """Analyzes the filesystem for redundant paths and installations."""

    # ------------------------------------------------------------------
    # Python installations
    # ------------------------------------------------------------------

    def find_python_installations(self, progress_cb: Callable[[dict], None] | None = None) -> dict:
        patterns = [
            r"C:\Python*",
            r"C:\Program Files\Python*",
            r"C:\Program Files (x86)\Python*",
            os.path.expanduser(r"~\AppData\Local\Programs\Python\Python*"),
            os.path.expanduser(r"~\miniconda*"),
            os.path.expanduser(r"~\anaconda*"),
            os.path.expanduser(r"~\miniforge*"),
            os.path.expanduser(r"~\mambaforge*"),
            r"C:\ProgramData\miniconda*",
            r"C:\ProgramData\anaconda*",
            r"C:\tools\python*",
        ]

        seen: set[str] = set()
        found = []
        matches: list[str] = []

        for pattern in patterns:
            matches.extend(glob.glob(pattern))

        total = max(len(matches), 1)
        for idx, match in enumerate(matches, start=1):
            if progress_cb:
                progress_cb({"done": idx - 1, "total": total, "current": match})

                norm = os.path.normpath(match)
                if norm in seen or not os.path.isdir(norm):
                    continue
                seen.add(norm)

                # Locate the Python executable
                exe_candidates = [
                    os.path.join(norm, "python.exe"),
                    os.path.join(norm, "bin", "python.exe"),
                    os.path.join(norm, "bin", "python3"),
                ]
                exe = next((c for c in exe_candidates if os.path.isfile(c)), "")
                version = self._python_version(exe) if exe else "n/a"
                size = self._dir_size(norm)

                found.append(
                    {
                        "path": norm,
                        "executable": exe,
                        "version": version,
                        "size_bytes": size,
                    }
                )

            if progress_cb:
                progress_cb({"done": idx, "total": total, "current": match})

        found.sort(key=lambda x: x["size_bytes"], reverse=True)
        return {"installations": found, "count": len(found)}

    def _python_version(self, exe: str) -> str:
        try:
            result = subprocess.run(
                [exe, "--version"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            return (result.stdout + result.stderr).strip()
        except Exception:
            return "unknown"

    # ------------------------------------------------------------------
    # Similar directories
    # ------------------------------------------------------------------

    def find_similar_directories(self, base_path: str, progress_cb: Callable[[dict], None] | None = None) -> dict:
        name_map: dict[str, List[str]] = defaultdict(list)
        dirs_seen = 0
        emit_every = 100
        try:
            for root, dirs, _ in os.walk(base_path):
                dirs[:] = [d for d in dirs if not d.startswith(".")]
                for d in dirs:
                    name_map[d.lower()].append(os.path.join(root, d))
                    dirs_seen += 1
                    if progress_cb and dirs_seen % emit_every == 0:
                        progress_cb({"done": dirs_seen, "total": dirs_seen + 1, "current": root})
        except (PermissionError, OSError):
            pass

        if progress_cb:
            progress_cb({"done": dirs_seen, "total": max(dirs_seen, 1), "current": base_path})

        groups = [
            {"name": name, "paths": paths, "count": len(paths)}
            for name, paths in name_map.items()
            if len(paths) > 1
        ]
        groups.sort(key=lambda x: x["count"], reverse=True)
        return {"groups": groups[:100], "total": len(groups)}

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _dir_size(self, path: str) -> int:
        total = 0
        try:
            for root, _, files in os.walk(path):
                for f in files:
                    try:
                        total += os.path.getsize(os.path.join(root, f))
                    except (OSError, PermissionError):
                        pass
        except (OSError, PermissionError):
            pass
        return total
