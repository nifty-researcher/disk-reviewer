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

    _RISKY_DIR_NAMES = {
        "windows",
        "program files",
        "program files (x86)",
        "programdata",
        "system volume information",
        "$recycle.bin",
        "appdata",
    }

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

    def recommend_directory_merges(self, base_path: str, similar_groups: List[dict]) -> dict:
        recommendations: list[dict] = []

        for idx, group in enumerate(similar_groups):
            name = group.get("name", "")
            paths = [os.path.normpath(p) for p in group.get("paths", []) if os.path.isdir(p)]
            if len(paths) < 2:
                continue

            metrics = {p: self._dir_metrics(p) for p in paths}
            sorted_paths = sorted(
                paths,
                key=lambda p: (
                    metrics[p]["size_bytes"],
                    metrics[p]["file_count"],
                    -len(p),
                ),
                reverse=True,
            )
            target_path = sorted_paths[0]
            source_paths = sorted_paths[1:]

            risk_flags: list[str] = []
            reasons: list[str] = [
                f"Chose '{target_path}' as target because it has the most content.",
            ]

            if any(self._is_risky_path(p) for p in sorted_paths):
                risk_flags.append("Contains system-adjacent directory paths.")

            if any(self._is_nested_pair(target_path, src) for src in source_paths):
                risk_flags.append("One or more paths are nested inside another path.")

            empty_sources = [src for src in source_paths if metrics[src]["file_count"] == 0]
            if empty_sources:
                reasons.append(f"{len(empty_sources)} source directories are empty and safe to absorb.")

            total_source_files = sum(metrics[src]["file_count"] for src in source_paths)
            total_source_bytes = sum(metrics[src]["size_bytes"] for src in source_paths)
            reasons.append(
                f"Merge would move about {total_source_files} files ({total_source_bytes} bytes) into one location."
            )

            should_merge = len(risk_flags) == 0
            confidence = "high" if should_merge and total_source_files > 0 else "medium"
            if risk_flags:
                confidence = "low"

            recommendations.append(
                {
                    "id": f"{name}:{idx}",
                    "name": name,
                    "target_path": target_path,
                    "source_paths": source_paths,
                    "action": "merge" if should_merge else "do_not_merge",
                    "confidence": confidence,
                    "reasons": reasons,
                    "risk_flags": risk_flags,
                    "target_metrics": metrics[target_path],
                    "source_metrics": {src: metrics[src] for src in source_paths},
                }
            )

        return {
            "recommendations": recommendations,
            "merge_count": sum(1 for r in recommendations if r["action"] == "merge"),
            "do_not_merge_count": sum(1 for r in recommendations if r["action"] == "do_not_merge"),
        }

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

    def _dir_metrics(self, path: str) -> dict:
        file_count = 0
        size_bytes = 0
        try:
            for root, _, files in os.walk(path):
                for fname in files:
                    file_count += 1
                    fpath = os.path.join(root, fname)
                    try:
                        size_bytes += os.path.getsize(fpath)
                    except (OSError, PermissionError):
                        pass
        except (OSError, PermissionError):
            pass
        return {"file_count": file_count, "size_bytes": size_bytes}

    def _is_risky_path(self, path: str) -> bool:
        lowered = os.path.normcase(path).lower()
        parts = [part.strip().lower() for part in lowered.split(os.sep) if part.strip()]
        return any(part in self._RISKY_DIR_NAMES for part in parts)

    def _is_nested_pair(self, a: str, b: str) -> bool:
        a_abs = os.path.normcase(os.path.abspath(a))
        b_abs = os.path.normcase(os.path.abspath(b))
        try:
            return os.path.commonpath([a_abs, b_abs]) in (a_abs, b_abs)
        except ValueError:
            return False
