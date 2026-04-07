import asyncio
import datetime
import json
import os
import shutil
import stat
import uuid
from typing import List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, field_validator

from scanner import Scanner
from analyzer import PathAnalyzer

app = FastAPI(title="DiskReviewer API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store
_sessions: dict[str, Scanner] = {}

# Core OS areas and critical filenames that should never be deleted by this app.
_PROTECTED_DIRS = tuple(
    os.path.normcase(os.path.abspath(p))
    for p in [
        r"C:\Windows",
        r"C:\Program Files",
        r"C:\Program Files (x86)",
        r"C:\ProgramData",
        r"C:\Recovery",
        r"C:\System Volume Information",
        r"C:\$Recycle.Bin",
        r"C:\Boot",
    ]
)

_PROTECTED_FILENAMES = {
    "pagefile.sys",
    "hiberfil.sys",
    "swapfile.sys",
    "bootmgr",
    "bootnxt",
    "ntldr",
    "bootsect.bak",
}


class ScanRequest(BaseModel):
    path: str
    min_size_kb: int = 0

    @field_validator("path")
    @classmethod
    def validate_path(cls, v: str) -> str:
        norm = os.path.normpath(v)
        if not os.path.isdir(norm):
            raise ValueError(f"Not a valid directory: {v}")
        return norm


class DeleteRequest(BaseModel):
    files: List[str]
    use_trash: bool = True


class MoveRequest(BaseModel):
    files: List[str]
    destination: str


class AnalyzePathRequest(BaseModel):
    path: str

    @field_validator("path")
    @classmethod
    def validate_path(cls, v: str) -> str:
        norm = os.path.normpath(v)
        if not os.path.isdir(norm):
            raise ValueError(f"Not a valid directory: {v}")
        return norm


class ApplyRecommendationsRequest(BaseModel):
    recommendation_ids: List[str]


class _JobCancelled(Exception):
    pass


async def _run_scan(scanner: Scanner) -> None:
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(None, scanner.scan)


async def _run_delete_job(job: dict) -> None:
    loop = asyncio.get_running_loop()

    def worker() -> None:
        results = []
        files = job["files"]
        use_trash = job["use_trash"]
        total = len(files)

        job["phase"] = "deleting"
        job["total"] = total
        job["processed"] = 0

        for raw_path in files:
            if job.get("cancel_requested"):
                job["phase"] = "canceled"
                job["canceled"] = True
                break

            file_path = _normalize_path(raw_path)
            job["current_file"] = file_path

            if not os.path.isfile(file_path):
                results.append({"path": file_path, "success": False, "error": "File not found"})
                job["processed"] += 1
                continue

            blocked, reason = _is_protected_file(file_path)
            if blocked:
                results.append(
                    {
                        "path": file_path,
                        "success": False,
                        "blocked": True,
                        "error": reason,
                    }
                )
                job["processed"] += 1
                continue

            try:
                if use_trash:
                    import send2trash
                    send2trash.send2trash(file_path)
                else:
                    os.remove(file_path)
                results.append({"path": file_path, "success": True, "blocked": False})
            except Exception as exc:
                results.append({"path": file_path, "success": False, "blocked": False, "error": str(exc)})

            job["processed"] += 1

        job["results"] = results
        job["deleted"] = sum(1 for r in results if r["success"])
        job["blocked"] = sum(1 for r in results if r.get("blocked"))

    try:
        await loop.run_in_executor(None, worker)
        if job.get("canceled"):
            job["phase"] = "canceled"
        else:
            job["phase"] = "done"
    except Exception as exc:
        job["error"] = str(exc)
    finally:
        job["completed"] = True


async def _run_analyze_path_job(job: dict) -> None:
    loop = asyncio.get_running_loop()

    def worker() -> None:
        analyzer = PathAnalyzer()
        total_steps = 200

        def ensure_not_canceled() -> None:
            if job.get("cancel_requested"):
                raise _JobCancelled()

        job["phase"] = "python"
        job["total_steps"] = total_steps
        job["completed_steps"] = 0

        def python_progress(data: dict) -> None:
            ensure_not_canceled()
            done = int(data.get("done", 0))
            total = max(int(data.get("total", 1)), 1)
            job["current_path"] = data.get("current", "")
            job["completed_steps"] = int((done / total) * 100)

        def similar_progress(data: dict) -> None:
            ensure_not_canceled()
            done = int(data.get("done", 0))
            total = max(int(data.get("total", 1)), 1)
            job["current_path"] = data.get("current", "")
            job["completed_steps"] = 100 + int((done / total) * 100)

        ensure_not_canceled()
        python = analyzer.find_python_installations(progress_cb=python_progress)
        ensure_not_canceled()
        job["phase"] = "similar_identify"
        similar = analyzer.find_similar_directories(job["path"], progress_cb=similar_progress)
        ensure_not_canceled()
        job["phase"] = "similar_recommend"
        recommendations = analyzer.recommend_directory_merges(job["path"], similar.get("groups", []))
        job["completed_steps"] = job["total_steps"]
        ensure_not_canceled()

        job["result"] = {
            "python": python,
            "similar": {
                "identified": similar,
                "recommendations": recommendations,
            },
        }

    try:
        await loop.run_in_executor(None, worker)
        if job.get("canceled"):
            job["phase"] = "canceled"
        else:
            job["phase"] = "done"
    except _JobCancelled:
        job["canceled"] = True
        job["phase"] = "canceled"
    except Exception as exc:
        job["error"] = str(exc)
    finally:
        job["completed"] = True


@app.post("/api/scan")
async def start_scan(request: ScanRequest):
    scan_id = str(uuid.uuid4())
    scanner = Scanner(scan_id, request.path, request.min_size_kb * 1024)
    _sessions[scan_id] = scanner
    asyncio.create_task(_run_scan(scanner))
    return {"scan_id": scan_id, "path": request.path}


@app.get("/api/scan/{scan_id}/progress")
async def scan_progress(scan_id: str):
    scanner = _require_session(scan_id)

    async def event_gen():
        while not scanner.completed:
            yield f"data: {json.dumps(scanner.get_status())}\n\n"
            await asyncio.sleep(0.4)
        # Send final state
        yield f"data: {json.dumps(scanner.get_status())}\n\n"
        yield 'data: {"done": true}\n\n'

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/scan/{scan_id}/duplicates")
async def get_duplicates(scan_id: str):
    return _require_session(scan_id).get_duplicates()


@app.get("/api/scan/{scan_id}/large-files")
async def get_large_files(scan_id: str, limit: int = 100):
    return _require_session(scan_id).get_large_files(limit)


@app.get("/api/scan/{scan_id}/stats")
async def get_stats(scan_id: str):
    return _require_session(scan_id).get_stats()


@app.get("/api/analyze/python")
async def analyze_python():
    return PathAnalyzer().find_python_installations()


@app.get("/api/analyze/similar-dirs")
async def analyze_similar_dirs(path: str):
    norm = os.path.normpath(path)
    if not os.path.isdir(norm):
        raise HTTPException(status_code=400, detail="Invalid path")
    return PathAnalyzer().find_similar_directories(norm)


_delete_jobs: dict[str, dict] = {}
_analyze_jobs: dict[str, dict] = {}


@app.post("/api/analyze/path/start")
async def start_analyze_path(request: AnalyzePathRequest):
    job_id = str(uuid.uuid4())
    _analyze_jobs[job_id] = {
        "id": job_id,
        "path": request.path,
        "phase": "queued",
        "completed_steps": 0,
        "total_steps": 200,
        "current_path": "",
        "cancel_requested": False,
        "canceled": False,
        "completed": False,
        "error": None,
        "result": None,
    }
    asyncio.create_task(_run_analyze_path_job(_analyze_jobs[job_id]))
    return {"job_id": job_id, "path": request.path}


@app.get("/api/analyze/path/{job_id}/progress")
async def analyze_path_progress(job_id: str):
    if job_id not in _analyze_jobs:
        raise HTTPException(status_code=404, detail="Analyze job not found")
    job = _analyze_jobs[job_id]

    async def event_gen():
        while not job["completed"]:
            pct = int((job["completed_steps"] / max(job["total_steps"], 1)) * 100)
            yield f"data: {json.dumps({
                'phase': job['phase'],
                'current_path': job['current_path'],
                'completed_steps': job['completed_steps'],
                'total_steps': job['total_steps'],
                'percent': pct,
                'cancel_requested': job['cancel_requested'],
                'canceled': job['canceled'],
                'completed': job['completed'],
                'error': job['error'],
            })}\n\n"
            await asyncio.sleep(0.35)

        pct = int((job["completed_steps"] / max(job["total_steps"], 1)) * 100)
        yield f"data: {json.dumps({
            'phase': job['phase'],
            'current_path': job['current_path'],
            'completed_steps': job['completed_steps'],
            'total_steps': job['total_steps'],
            'percent': pct,
            'cancel_requested': job['cancel_requested'],
            'canceled': job['canceled'],
            'completed': job['completed'],
            'error': job['error'],
        })}\n\n"
        yield 'data: {"done": true}\n\n'

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/analyze/path/{job_id}/result")
async def analyze_path_result(job_id: str):
    if job_id not in _analyze_jobs:
        raise HTTPException(status_code=404, detail="Analyze job not found")
    job = _analyze_jobs[job_id]
    if not job["completed"]:
        raise HTTPException(status_code=409, detail="Analyze job is still running")
    if job["canceled"]:
        return {"canceled": True}
    if job["error"]:
        raise HTTPException(status_code=500, detail=job["error"])
    return job["result"]


@app.post("/api/analyze/path/{job_id}/cancel")
async def cancel_analyze_path(job_id: str):
    if job_id not in _analyze_jobs:
        raise HTTPException(status_code=404, detail="Analyze job not found")
    job = _analyze_jobs[job_id]
    if job["completed"]:
        return {"job_id": job_id, "cancel_requested": False, "completed": True, "canceled": job["canceled"]}
    job["cancel_requested"] = True
    return {"job_id": job_id, "cancel_requested": True, "completed": False}


@app.post("/api/files/delete/start")
async def start_delete_files(request: DeleteRequest):
    job_id = str(uuid.uuid4())
    _delete_jobs[job_id] = {
        "id": job_id,
        "files": request.files,
        "use_trash": request.use_trash,
        "phase": "queued",
        "processed": 0,
        "total": len(request.files),
        "current_file": "",
        "cancel_requested": False,
        "canceled": False,
        "completed": False,
        "error": None,
        "results": [],
        "deleted": 0,
        "blocked": 0,
    }
    asyncio.create_task(_run_delete_job(_delete_jobs[job_id]))
    return {"job_id": job_id, "total": len(request.files)}


@app.get("/api/files/delete/{job_id}/progress")
async def delete_files_progress(job_id: str):
    if job_id not in _delete_jobs:
        raise HTTPException(status_code=404, detail="Delete job not found")
    job = _delete_jobs[job_id]

    async def event_gen():
        while not job["completed"]:
            pct = int((job["processed"] / max(job["total"], 1)) * 100)
            yield f"data: {json.dumps({
                'phase': job['phase'],
                'processed': job['processed'],
                'total': job['total'],
                'current_file': job['current_file'],
                'percent': pct,
                'cancel_requested': job['cancel_requested'],
                'canceled': job['canceled'],
                'completed': job['completed'],
                'error': job['error'],
            })}\n\n"
            await asyncio.sleep(0.2)

        pct = int((job["processed"] / max(job["total"], 1)) * 100)
        yield f"data: {json.dumps({
            'phase': job['phase'],
            'processed': job['processed'],
            'total': job['total'],
            'current_file': job['current_file'],
            'percent': pct,
            'cancel_requested': job['cancel_requested'],
            'canceled': job['canceled'],
            'completed': job['completed'],
            'error': job['error'],
        })}\n\n"
        yield 'data: {"done": true}\n\n'

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/files/delete/{job_id}/result")
async def delete_files_result(job_id: str):
    if job_id not in _delete_jobs:
        raise HTTPException(status_code=404, detail="Delete job not found")
    job = _delete_jobs[job_id]
    if not job["completed"]:
        raise HTTPException(status_code=409, detail="Delete job is still running")
    if job["error"]:
        raise HTTPException(status_code=500, detail=job["error"])
    return {
        "results": job["results"],
        "deleted": job["deleted"],
        "blocked": job["blocked"],
        "canceled": job["canceled"],
    }


@app.post("/api/files/delete/{job_id}/cancel")
async def cancel_delete_files(job_id: str):
    if job_id not in _delete_jobs:
        raise HTTPException(status_code=404, detail="Delete job not found")
    job = _delete_jobs[job_id]
    if job["completed"]:
        return {"job_id": job_id, "cancel_requested": False, "completed": True, "canceled": job["canceled"]}
    job["cancel_requested"] = True
    return {"job_id": job_id, "cancel_requested": True, "completed": False}


@app.post("/api/files/delete")
async def delete_files(request: DeleteRequest):
    start = await start_delete_files(request)
    job_id = start["job_id"]
    while True:
        job = _delete_jobs[job_id]
        if job["completed"]:
            break
        await asyncio.sleep(0.1)
    return await delete_files_result(job_id)


@app.post("/api/files/move")
async def move_files(request: MoveRequest):
    dest_dir = os.path.normpath(request.destination)
    os.makedirs(dest_dir, exist_ok=True)
    results = []
    for raw_path in request.files:
        src = os.path.normpath(raw_path)
        try:
            dst = os.path.join(dest_dir, os.path.basename(src))
            shutil.move(src, dst)
            results.append({"path": src, "dest": dst, "success": True})
        except Exception as exc:
            results.append({"path": src, "success": False, "error": str(exc)})

    return {"results": results, "moved": sum(1 for r in results if r["success"])}


@app.post("/api/analyze/path/{job_id}/apply")
async def apply_analyze_path_recommendations(job_id: str, request: ApplyRecommendationsRequest):
    if job_id not in _analyze_jobs:
        raise HTTPException(status_code=404, detail="Analyze job not found")

    job = _analyze_jobs[job_id]
    if not job["completed"]:
        raise HTTPException(status_code=409, detail="Analyze job is still running")
    if job["canceled"]:
        raise HTTPException(status_code=409, detail="Analyze job was canceled")
    if job["error"]:
        raise HTTPException(status_code=500, detail=job["error"])

    similar = (job.get("result") or {}).get("similar") or {}
    recs_data = similar.get("recommendations") or {}
    recommendations = recs_data.get("recommendations", [])

    selected = set(request.recommendation_ids)
    accepted_recommendations = [
        rec for rec in recommendations if rec.get("id") in selected and rec.get("action") == "merge"
    ]

    if not accepted_recommendations:
        return {
            "applied": 0,
            "message": "No merge recommendations selected.",
            "restore_readme": "",
            "manifest_path": "",
            "recommendation_results": [],
        }

    try:
        return _apply_merge_recommendations(job["path"], accepted_recommendations)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to apply recommendations: {exc}")


def _require_session(scan_id: str) -> Scanner:
    if scan_id not in _sessions:
        raise HTTPException(status_code=404, detail="Scan session not found")
    return _sessions[scan_id]


def _normalize_path(path: str) -> str:
    return os.path.normpath(path)


def _is_path_under(path: str, base: str) -> bool:
    try:
        return os.path.commonpath([path, base]) == base
    except ValueError:
        return False


def _is_protected_file(path: str) -> tuple[bool, str]:
    abs_path = os.path.normcase(os.path.abspath(path))
    real_path = os.path.normcase(os.path.realpath(path))
    file_name = os.path.basename(abs_path).lower()

    if file_name in _PROTECTED_FILENAMES:
        return True, "Critical system filename is protected"

    for protected_dir in _PROTECTED_DIRS:
        if _is_path_under(abs_path, protected_dir) or _is_path_under(real_path, protected_dir):
            return True, "File is inside a protected system directory"

    # Use Windows file attributes when available to block system files.
    attrs = _get_windows_file_attrs(path)
    if attrs is not None:
        system_attr = getattr(stat, "FILE_ATTRIBUTE_SYSTEM", 0)
        hidden_attr = getattr(stat, "FILE_ATTRIBUTE_HIDDEN", 0)
        if system_attr and (attrs & system_attr):
            return True, "Windows system file attribute is set"
        if hidden_attr and (attrs & hidden_attr) and _looks_system_adjacent(abs_path):
            return True, "Hidden file in system-adjacent location is protected"

    return False, ""


def _get_windows_file_attrs(path: str) -> int | None:
    try:
        st = os.stat(path)
    except OSError:
        return None
    return getattr(st, "st_file_attributes", None)


def _looks_system_adjacent(abs_path: str) -> bool:
    lowered = abs_path.lower()
    return (
        "\\windows\\" in lowered
        or "\\program files\\" in lowered
        or "\\programdata\\" in lowered
    )


def _apply_merge_recommendations(base_path: str, recommendations: list[dict]) -> dict:
    base_abs = os.path.normcase(os.path.abspath(base_path))
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    restore_dir = os.path.join(base_path, ".diskreviewer_restore", f"merge-{stamp}")
    os.makedirs(restore_dir, exist_ok=True)

    operations: list[dict] = []
    recommendation_results: list[dict] = []

    for rec in recommendations:
        target = os.path.normpath(rec.get("target_path", ""))
        sources = [os.path.normpath(p) for p in rec.get("source_paths", [])]
        rec_id = rec.get("id", "")

        if not target or not _is_path_under(os.path.normcase(os.path.abspath(target)), base_abs):
            recommendation_results.append(
                {
                    "id": rec_id,
                    "success": False,
                    "error": "Target path is outside the analyzed base path.",
                    "moved_files": 0,
                }
            )
            continue

        os.makedirs(target, exist_ok=True)
        moved_files = 0
        skipped_files = 0

        for src in sources:
            src_abs = os.path.normcase(os.path.abspath(src))
            if not _is_path_under(src_abs, base_abs) or not os.path.isdir(src):
                skipped_files += 1
                continue
            if _is_nested_path(src, target) or _is_nested_path(target, src):
                skipped_files += 1
                continue

            for root, _, files in os.walk(src):
                rel_root = os.path.relpath(root, src)
                for fname in files:
                    src_file = os.path.join(root, fname)
                    rel_file = fname if rel_root == "." else os.path.join(rel_root, fname)
                    dst_file = os.path.join(target, rel_file)

                    if os.path.exists(dst_file):
                        dst_file = _collision_destination(target, src, rel_file)

                    os.makedirs(os.path.dirname(dst_file), exist_ok=True)
                    shutil.move(src_file, dst_file)
                    operations.append(
                        {
                            "recommendation_id": rec_id,
                            "from": src_file,
                            "to": dst_file,
                        }
                    )
                    moved_files += 1

            _remove_empty_directories(src)

        recommendation_results.append(
            {
                "id": rec_id,
                "name": rec.get("name", ""),
                "target_path": target,
                "source_paths": sources,
                "success": True,
                "moved_files": moved_files,
                "skipped_paths": skipped_files,
            }
        )

    manifest_path = os.path.join(restore_dir, "manifest.json")
    readme_path = os.path.join(restore_dir, "README_RESTORE.txt")

    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(
            {
                "created_at": datetime.datetime.now().isoformat(),
                "base_path": base_path,
                "recommendation_results": recommendation_results,
                "operations": operations,
            },
            fh,
            indent=2,
        )

    with open(readme_path, "w", encoding="utf-8") as fh:
        fh.write(_build_restore_readme(base_path, manifest_path, operations))

    return {
        "applied": sum(1 for r in recommendation_results if r.get("success")),
        "restore_readme": readme_path,
        "manifest_path": manifest_path,
        "recommendation_results": recommendation_results,
    }


def _is_nested_path(path_a: str, path_b: str) -> bool:
    a = os.path.normcase(os.path.abspath(path_a))
    b = os.path.normcase(os.path.abspath(path_b))
    try:
        return os.path.commonpath([a, b]) == a
    except ValueError:
        return False


def _collision_destination(target: str, source_root: str, rel_file: str) -> str:
    source_tag = os.path.basename(source_root).replace(" ", "_") or "source"
    conflict_base = os.path.join(target, "__merge_conflicts__", source_tag)
    dst = os.path.join(conflict_base, rel_file)

    if not os.path.exists(dst):
        return dst

    name, ext = os.path.splitext(dst)
    counter = 1
    while True:
        candidate = f"{name}.{counter}{ext}"
        if not os.path.exists(candidate):
            return candidate
        counter += 1


def _remove_empty_directories(path: str) -> None:
    if not os.path.isdir(path):
        return
    for root, dirs, _ in os.walk(path, topdown=False):
        for d in dirs:
            subdir = os.path.join(root, d)
            try:
                os.rmdir(subdir)
            except OSError:
                pass
    try:
        os.rmdir(path)
    except OSError:
        pass


def _build_restore_readme(base_path: str, manifest_path: str, operations: list[dict]) -> str:
    lines = [
        "DiskReviewer Restore Instructions",
        "=" * 32,
        "",
        f"Analyzed base path: {base_path}",
        f"Manifest: {manifest_path}",
        "",
        "To undo merges, use this PowerShell script pattern:",
        "",
        "$manifest = Get-Content -Raw -LiteralPath '<manifest_path_here>' | ConvertFrom-Json",
        "foreach ($op in $manifest.operations) {",
        "  $sourceDir = Split-Path -Parent $op.from",
        "  New-Item -ItemType Directory -Force -Path $sourceDir | Out-Null",
        "  Move-Item -LiteralPath $op.to -Destination $op.from -Force",
        "}",
        "",
        "Executed operations:",
    ]

    if not operations:
        lines.append("- No files were moved.")
    else:
        for op in operations:
            lines.append(f"- {op['to']} -> {op['from']}")

    return "\n".join(lines) + "\n"
