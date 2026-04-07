import { useState, useEffect, useRef } from "react";
import { Loader2, ExternalLink } from "lucide-react";
import { api } from "../api";
import { formatBytes } from "../utils";

const SECTIONS = [
	{ id: "python", label: "🐍  Python Installations" },
	{ id: "similar", label: "📁  Similar Directories" },
];

export default function PathAnalyzer({ scanPath }) {
	const [section, setSection] = useState("python");
	const [pythonData, setPythonData] = useState(null);
	const [similarData, setSimilarData] = useState(null);
	const [loading, setLoading] = useState(false);
	const [jobId, setJobId] = useState(null);
	const [canceling, setCanceling] = useState(false);
	const [progress, setProgress] = useState(null);
	const [error, setError] = useState(null);
	const [notice, setNotice] = useState("");
	const esRef = useRef(null);

	useEffect(() => {
		load();
		return () => esRef.current?.close();
	}, [scanPath]);

	const load = async () => {
		setLoading(true);
		setCanceling(false);
		setError(null);
		setNotice("");
		setPythonData(null);
		setSimilarData(null);
		setJobId(null);
		setProgress({
			phase: "queued",
			percent: 0,
			completed_steps: 0,
			total_steps: 200,
		});

		try {
			const start = await api.startAnalyzePath(scanPath);
			const startedJobId = start.job_id;
			setJobId(startedJobId);

			const streamResult = await new Promise((resolve) => {
				esRef.current?.close();
				const es = api.analyzePathProgressStream(startedJobId);
				esRef.current = es;

				es.onmessage = (evt) => {
					const msg = JSON.parse(evt.data);
					if (msg.done || msg.completed || msg.canceled) {
						es.close();
						resolve(msg);
						return;
					}
					setProgress(msg);
				};

				es.onerror = () => {
					es.close();
					resolve({});
				};
			});

			if (streamResult?.canceled) {
				setNotice("Path analysis canceled.");
				return;
			}

			const result = await api.getAnalyzePathResult(startedJobId);
			if (result?.canceled) {
				setNotice("Path analysis canceled.");
				return;
			}
			setPythonData(result.python);
			setSimilarData(result.similar);
			setProgress({
				phase: "done",
				percent: 100,
				completed_steps: 200,
				total_steps: 200,
			});
		} catch (err) {
			setError(err.message);
		} finally {
			setJobId(null);
			setCanceling(false);
			setLoading(false);
		}
	};

	const cancelAnalysis = async () => {
		if (!jobId) return;
		setCanceling(true);
		try {
			await api.cancelAnalyzePathJob(jobId);
		} catch (err) {
			setError(`Failed to cancel analysis: ${err.message}`);
			setCanceling(false);
		}
	};

	const openInExplorer = (path) => {
		// Best-effort: copy path to clipboard as a fallback
		navigator.clipboard?.writeText(path).catch(() => {});
	};

	if (loading) {
		const phase = progress?.phase ?? "queued";
		const percent = progress?.percent ?? 0;
		const phaseLabel =
			phase === "python"
				? "Analyzing Python installations..."
				: phase === "similar"
					? "Analyzing similar directories..."
					: "Preparing analysis...";

		return (
			<div className="max-w-2xl mx-auto py-10">
				<div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
					<div className="flex items-center justify-between gap-3 text-slate-400 mb-3">
						<div className="flex items-center gap-2">
							<Loader2 className="animate-spin" size={16} />
							{phaseLabel}
						</div>
						<button
							onClick={cancelAnalysis}
							disabled={!jobId || canceling}
							className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded transition-colors disabled:opacity-50"
						>
							{canceling ? "Canceling..." : "Cancel"}
						</button>
					</div>
					<div className="relative h-2 bg-slate-800 rounded-full overflow-hidden mb-2">
						<div
							className="absolute inset-y-0 left-0 bg-blue-500 rounded-full transition-all duration-200"
							style={{ width: `${percent}%` }}
						/>
					</div>
					<div className="flex justify-between text-xs text-slate-500 mb-1">
						<span>
							{(progress?.completed_steps ?? 0).toLocaleString()} /{" "}
							{(progress?.total_steps ?? 0).toLocaleString()} steps
						</span>
						<span>{percent}%</span>
					</div>
					{progress?.current_path && (
						<div className="text-[11px] text-slate-600 font-mono truncate">
							{progress.current_path}
						</div>
					)}
				</div>
			</div>
		);
	}

	if (error) {
		return (
			<div className="text-red-400 text-sm py-4">
				Failed to analyze paths: {error}
			</div>
		);
	}

	if (notice) {
		return <div className="text-slate-400 text-sm py-4">{notice}</div>;
	}

	return (
		<div>
			{/* Warning box */}
			<div className="mb-6 bg-yellow-950/40 border border-yellow-700/60 rounded-xl p-4 flex gap-3 text-yellow-300 text-sm">
				<span className="mt-0.5 text-lg leading-none">⚠️</span>
				<span>
					<strong>Warning!</strong> Reviewer currently relies on filenames at the end of path. Some files may be critical for applications to function. Path analysis automatically makes changes to directories. Use this version with caution.
				</span>
			</div>

			{/* Section tabs */}
			<div className="flex gap-2 mb-6">
				{SECTIONS.map((s) => (
					<button
						key={s.id}
						onClick={() => setSection(s.id)}
						className={`px-4 py-1.5 text-sm rounded-full transition-colors ${
							section === s.id
								? "bg-blue-600 text-white"
								: "bg-slate-800 text-slate-400 hover:text-slate-200"
						}`}
					>
						{s.label}
					</button>
				))}
			</div>

			{/* Python installations */}
			{section === "python" && pythonData && (
				<div>
					{pythonData.count === 0 ? (
						<div className="text-slate-500 text-sm py-12 text-center">
							No Python installations found on this system.
						</div>
					) : (
						<>
							<div className="text-xs text-slate-500 mb-3">
								{pythonData.count} installation
								{pythonData.count !== 1 ? "s" : ""} found
							</div>

							<div className="space-y-2">
								{pythonData.installations.map((inst) => (
									<div
										key={inst.path}
										className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-start justify-between gap-4"
									>
										<div className="min-w-0 flex-1">
											<div
												className="font-mono text-sm text-slate-200 truncate font-medium"
												title={inst.path}
											>
												{inst.path}
											</div>
											<div className="text-xs text-emerald-400 mt-0.5">
												{inst.version}
											</div>
											<div
												className="font-mono text-xs text-slate-600 mt-0.5 truncate"
												title={inst.executable}
											>
												{inst.executable}
											</div>
										</div>
										<div className="flex flex-col items-end gap-1.5 flex-shrink-0">
											<span className="text-sm font-semibold text-amber-400">
												{formatBytes(inst.size_bytes)}
											</span>
											<button
												onClick={() => openInExplorer(inst.path)}
												title="Copy path to clipboard"
												className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300 transition-colors"
											>
												<ExternalLink size={11} />
												Copy path
											</button>
										</div>
									</div>
								))}
							</div>

							{pythonData.count > 1 && (
								<div className="mt-4 bg-amber-950/30 border border-amber-900/50 rounded-lg p-4 text-sm text-amber-300 flex gap-2">
									<span className="mt-0.5">💡</span>
									<span>
										You have <strong>{pythonData.count}</strong> Python
										installations. Consider consolidating to one managed by{" "}
										<strong>pyenv</strong> or a single conda environment to
										reclaim{" "}
										<strong>
											{formatBytes(
												pythonData.installations
													.slice(1)
													.reduce((s, i) => s + i.size_bytes, 0),
											)}
										</strong>
										.
									</span>
								</div>
							)}
						</>
					)}
				</div>
			)}

			{/* Similar directories */}
			{section === "similar" && similarData && (
				<div>
					{similarData.total === 0 ? (
						<div className="text-slate-500 text-sm py-12 text-center">
							No duplicate directory names found in the scanned path.
						</div>
					) : (
						<>
							<div className="text-xs text-slate-500 mb-3">
								{similarData.total} directory name
								{similarData.total !== 1 ? "s" : ""} found in multiple locations
							</div>

							<div className="space-y-2">
								{similarData.groups.map((group) => (
									<div
										key={group.name}
										className="bg-slate-900 border border-slate-800 rounded-xl p-4"
									>
										<div className="flex items-center gap-2 mb-2">
											<span className="font-mono text-sm font-semibold text-slate-200">
												{group.name}
											</span>
											<span className="text-xs bg-slate-700 text-slate-400 rounded-full px-2 py-0.5">
												×{group.count}
											</span>
										</div>
										<div className="space-y-0.5">
											{group.paths.map((p) => (
												<div
													key={p}
													className="font-mono text-xs text-slate-500 truncate"
													title={p}
												>
													{p}
												</div>
											))}
										</div>
									</div>
								))}
							</div>
						</>
					)}
				</div>
			)}
		</div>
	);
}
