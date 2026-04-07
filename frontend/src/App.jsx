import { useState, useEffect, useRef } from "react";
import {
	HardDrive,
	BarChart2,
	Copy,
	FileText,
	FolderSearch,
	Search,
} from "lucide-react";
import ScanForm from "./components/ScanForm";
import Progress from "./components/Progress";
import StatsCards from "./components/StatsCards";
import DuplicatesView from "./components/DuplicatesView";
import LargeFilesView from "./components/LargeFilesView";
import PathAnalyzer from "./components/PathAnalyzer";
import { api } from "./api";

const TABS = [
	{ id: "overview", label: "Overview", Icon: BarChart2 },
	{ id: "duplicates", label: "Duplicates", Icon: Copy },
	{ id: "large-files", label: "Large Files", Icon: HardDrive },
	{ id: "paths", label: "Path Analysis", Icon: FolderSearch },
];

export default function App() {
	// view: 'home' | 'scanning' | 'results'
	const [view, setView] = useState("home");
	const [scanId, setScanId] = useState(null);
	const [scanPath, setScanPath] = useState("");

	const [progress, setProgress] = useState(null);
	const [stats, setStats] = useState(null);
	const [duplicates, setDuplicates] = useState(null);
	const [largeFiles, setLargeFiles] = useState(null);

	const [activeTab, setActiveTab] = useState("overview");
	const [globalError, setGlobalError] = useState(null);

	const esRef = useRef(null);

	// Clean up SSE on unmount
	useEffect(() => () => esRef.current?.close(), []);

	// ── Start scan ────────────────────────────────────────────────────────────

	const startScan = async ({ path, minSizeKb }) => {
		setGlobalError(null);
		setProgress(null);
		setStats(null);
		setDuplicates(null);
		setLargeFiles(null);

		try {
			const data = await api.startScan(path, minSizeKb);
			setScanId(data.scan_id);
			setScanPath(path);
			setView("scanning");

			// Open SSE progress stream
			esRef.current?.close();
			const es = api.progressStream(data.scan_id);
			esRef.current = es;

			es.onmessage = (evt) => {
				const msg = JSON.parse(evt.data);
				if (msg.done) {
					es.close();
					loadResults(data.scan_id, path);
					return;
				}
				setProgress(msg);
				if (msg.completed) {
					es.close();
					loadResults(data.scan_id, path);
				}
			};

			es.onerror = () => {
				es.close();
				// Attempt to load results even if SSE errors
				loadResults(data.scan_id, path);
			};
		} catch (err) {
			setGlobalError(
				err.message.includes("Failed to fetch")
					? "Cannot reach the backend. Make sure the Python server is running on port 8000."
					: err.message,
			);
		}
	};

	// ── Load results after scan finishes ──────────────────────────────────────

	const loadResults = async (id) => {
		try {
			const [s, d, l] = await Promise.all([
				api.getStats(id),
				api.getDuplicates(id),
				api.getLargeFiles(id),
			]);
			setStats(s);
			setDuplicates(d);
			setLargeFiles(l);
			setView("results");
			setActiveTab("overview");
		} catch (err) {
			setGlobalError("Failed to load scan results: " + err.message);
		}
	};

	// ── Delete handler (called from DuplicatesView) ───────────────────────────

	const handleDelete = async (files, onProgress, onJobStart) => {
		const start = await api.startDeleteFiles(files, true);
		const jobId = start.job_id;
		onJobStart?.(jobId);

		const result = await new Promise((resolve, reject) => {
			const es = api.deleteFilesProgressStream(jobId);

			es.onmessage = async (evt) => {
				const msg = JSON.parse(evt.data);
				if (msg.done || msg.completed) {
					es.close();
					try {
						const finalResult = await api.getDeleteFilesResult(jobId);
						resolve(finalResult);
					} catch (err) {
						reject(err);
					}
					return;
				}
				onProgress?.(msg);
			};

			es.onerror = async () => {
				es.close();
				try {
					const finalResult = await api.getDeleteFilesResult(jobId);
					resolve(finalResult);
				} catch {
					reject(
						new Error("Delete progress stream disconnected before completion"),
					);
				}
			};
		});

		onProgress?.(null);
		const firstError = result?.results?.find(
			(row) => !row.success && row.error,
		);
		if (result?.canceled) {
			setGlobalError(null);
		} else if (firstError) {
			setGlobalError(firstError.error);
		} else {
			setGlobalError(null);
		}

		// Refresh duplicate list and stats
		const [d, s] = await Promise.all([
			api.getDuplicates(scanId),
			api.getStats(scanId),
		]);
		setDuplicates(d);
		setStats(s);
		return result;
	};

	const cancelDelete = async (jobId) => {
		if (!jobId) return;
		await api.cancelDeleteFilesJob(jobId);
	};

	// ── Render ────────────────────────────────────────────────────────────────

	const resetToHome = () => {
		esRef.current?.close();
		setView("home");
		setGlobalError(null);
		setProgress(null);
	};

	return (
		<div className="min-h-screen bg-slate-950 text-slate-100">
			{/* Top bar */}
			<header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
				<div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
					<HardDrive className="text-blue-400" size={20} />
					<span className="font-semibold text-white">DiskReviewer</span>

					{view !== "home" && (
						<>
							{scanPath && (
								<div className="hidden sm:flex items-center gap-1.5 ml-3 text-xs text-slate-500">
									<Search size={12} />
									<span className="font-mono text-slate-400 max-w-xs truncate">
										{scanPath}
									</span>
								</div>
							)}
							<button
								onClick={resetToHome}
								className="ml-auto text-sm text-slate-400 hover:text-white transition-colors"
							>
								← New Scan
							</button>
						</>
					)}
				</div>
			</header>

			<main className="max-w-6xl mx-auto px-4 py-8">
				{/* Global error banner */}
				{globalError && (
					<div className="mb-6 p-4 bg-red-950/60 border border-red-800 rounded-xl text-red-300 text-sm flex items-start gap-2">
						<span className="mt-0.5 flex-shrink-0">⚠️</span>
						<span>{globalError}</span>
					</div>
				)}

				{/* Views */}
				{view === "home" && <ScanForm onScan={startScan} />}

				{view === "scanning" && (
					<Progress progress={progress} scanPath={scanPath} />
				)}

				{view === "results" && (
					<div>
						{/* Tab bar */}
						<div className="flex gap-0.5 mb-6 border-b border-slate-800 overflow-x-auto">
							{TABS.map(({ id, label, Icon }) => (
								<button
									key={id}
									onClick={() => setActiveTab(id)}
									className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
										activeTab === id
											? "border-blue-500 text-blue-400"
											: "border-transparent text-slate-400 hover:text-slate-200"
									}`}
								>
									<Icon size={14} />
									{label}
									{id === "duplicates" && duplicates?.group_count > 0 && (
										<span className="text-xs bg-amber-600/80 text-white rounded-full px-1.5 py-0.5 leading-none">
											{duplicates.group_count}
										</span>
									)}
								</button>
							))}
						</div>

						{/* Tab content */}
						{activeTab === "overview" && <StatsCards stats={stats} />}
						{activeTab === "duplicates" && (
							<DuplicatesView
								duplicates={duplicates}
								onDelete={handleDelete}
								onCancelDelete={cancelDelete}
							/>
						)}
						{activeTab === "large-files" && (
							<LargeFilesView files={largeFiles} />
						)}
						{activeTab === "paths" && <PathAnalyzer scanPath={scanPath} />}
					</div>
				)}
			</main>
		</div>
	);
}
