import { useMemo, useState } from "react";
import {
	ChevronDown,
	ChevronRight,
	Check,
	Trash2,
	Wand2,
	AlertTriangle,
	Layers,
} from "lucide-react";
import { formatBytes, basename, dirname, getFileInsight } from "../utils";

function GroupItem({ group, selected, setSelected, expanded, toggleExpanded }) {
	const toggleFile = (path) => {
		setSelected((prev) => {
			const next = new Set(prev);
			next.has(path) ? next.delete(path) : next.add(path);
			return next;
		});
	};

	const autoSelectGroup = () => {
		setSelected((prev) => {
			const next = new Set(prev);
			group.files.slice(1).forEach((path) => next.add(path));
			return next;
		});
	};

	const clearGroupSelection = () => {
		setSelected((prev) => {
			const next = new Set(prev);
			group.files.forEach((path) => next.delete(path));
			return next;
		});
	};

	const groupSelectedCount = group.files.filter((path) =>
		selected.has(path),
	).length;
	const filename = basename(group.files[0]);

	return (
		<div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
			<button
				onClick={toggleExpanded}
				className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-800/50 transition-colors text-left"
			>
				{expanded ? (
					<ChevronDown size={15} className="text-slate-500 flex-shrink-0" />
				) : (
					<ChevronRight size={15} className="text-slate-500 flex-shrink-0" />
				)}
				<span className="flex-1 text-sm text-slate-200 font-medium truncate">
					{filename}
				</span>
				{groupSelectedCount > 0 && (
					<span className="text-xs text-blue-400 flex-shrink-0">
						{groupSelectedCount} selected
					</span>
				)}
				<span className="text-xs text-slate-500 flex-shrink-0">
					{group.count} copies
				</span>
				<span className="text-xs font-medium text-slate-400 ml-3 flex-shrink-0">
					{formatBytes(group.file_size)}
				</span>
				<span className="text-xs font-semibold text-red-400 ml-2 flex-shrink-0">
					-{formatBytes(group.wasted_bytes)} wasted
				</span>
			</button>

			{expanded && (
				<div className="border-t border-slate-800 p-4 space-y-3">
					<div className="flex items-center justify-between">
						<span className="text-xs text-slate-500">
							Select files to move to Recycle Bin
						</span>
						<div className="flex gap-2">
							<button
								onClick={autoSelectGroup}
								className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 transition-colors"
							>
								<Wand2 size={11} />
								Auto-select duplicates
							</button>
							{groupSelectedCount > 0 && (
								<button
									onClick={clearGroupSelection}
									className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
								>
									Clear group
								</button>
							)}
						</div>
					</div>

					<div className="space-y-1.5">
						{group.files.map((file, idx) => {
							const isSelected = selected.has(file);
							const info = getFileInsight(file);
							const title = `Type: ${info.fileType}\nLikely does: ${info.likelyPurpose}\nRisk: ${info.riskHint}\nPath: ${file}`;

							return (
								<div
									key={file}
									title={title}
									onClick={() => toggleFile(file)}
									className={`flex items-center gap-3 p-2.5 rounded-lg cursor-pointer transition-colors select-none ${
										isSelected
											? "bg-red-950/50 border border-red-800/60"
											: "bg-slate-800/50 hover:bg-slate-800 border border-transparent"
									}`}
								>
									<div
										className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${
											isSelected
												? "bg-red-600 border-red-500"
												: "border-slate-600"
										}`}
									>
										{isSelected && <Check size={10} className="text-white" />}
									</div>

									<div className="flex-1 min-w-0">
										<span className="font-mono text-xs text-slate-500">
											{dirname(file)}
										</span>
										<span className="font-mono text-xs text-slate-200">
											{basename(file)}
										</span>
										<div className="text-[10px] text-slate-500 mt-0.5">
											{info.extension} · {info.fileType}
										</div>
									</div>

									{idx === 0 && !isSelected && (
										<span className="text-xs text-emerald-500 flex-shrink-0 font-medium">
											original
										</span>
									)}
									{isSelected && (
										<span className="text-xs text-red-400 flex-shrink-0 font-medium">
											delete
										</span>
									)}
								</div>
							);
						})}
					</div>
				</div>
			)}
		</div>
	);
}

export default function DuplicatesView({
	duplicates,
	onDelete,
	onCancelDelete,
}) {
	const [search, setSearch] = useState("");
	const [sortBy, setSortBy] = useState("wasted");
	const [selected, setSelected] = useState(new Set());
	const [expandedGroups, setExpandedGroups] = useState(new Set());
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [cancelingDelete, setCancelingDelete] = useState(false);
	const [deleteJobId, setDeleteJobId] = useState(null);
	const [deleteProgress, setDeleteProgress] = useState(null);
	const [lastDeleteSummary, setLastDeleteSummary] = useState("");

	const groups = useMemo(() => {
		if (!duplicates) return [];
		let list = duplicates.groups;

		if (search) {
			const q = search.toLowerCase();
			list = list.filter((g) =>
				g.files.some((f) => f.toLowerCase().includes(q)),
			);
		}

		if (sortBy === "size")
			list = [...list].sort((a, b) => b.file_size - a.file_size);
		else if (sortBy === "count")
			list = [...list].sort((a, b) => b.count - a.count);

		return list;
	}, [duplicates, search, sortBy]);

	if (!duplicates) {
		return <div className="text-slate-500 text-sm py-8">Loading…</div>;
	}

	if (duplicates.group_count === 0) {
		return (
			<div className="text-center py-16 text-slate-500">
				<div className="text-5xl mb-3">✨</div>
				<div className="text-lg font-medium text-slate-300">
					No duplicates found
				</div>
				<div className="text-sm mt-1">
					The scanned directory has no duplicate files.
				</div>
			</div>
		);
	}

	const selectablePaths = groups.flatMap((group) => group.files);
	const selectedCount = selected.size;

	const selectAllFiltered = () => {
		setSelected(new Set(selectablePaths));
	};

	const clearAllSelection = () => {
		setSelected(new Set());
	};

	const toggleExpandGroup = (key) => {
		setExpandedGroups((prev) => {
			const next = new Set(prev);
			if (next.has(key)) next.delete(key);
			else next.add(key);
			return next;
		});
	};

	const handleBulkDelete = async () => {
		if (selectedCount === 0) return;

		setDeleting(true);
		setCancelingDelete(false);
		setDeleteJobId(null);
		setDeleteProgress({
			phase: "queued",
			processed: 0,
			total: selectedCount,
			percent: 0,
		});
		setConfirmOpen(false);
		try {
			const result = await onDelete(
				[...selected],
				(progress) => {
					if (progress) {
						setDeleteProgress(progress);
					}
				},
				(jobId) => setDeleteJobId(jobId),
			);
			const blocked = result?.blocked ?? 0;
			const deleted = result?.deleted ?? 0;
			if (result?.canceled) {
				setLastDeleteSummary(
					`Delete canceled. ${deleted} file${deleted !== 1 ? "s" : ""} moved before cancel.`,
				);
			} else if (blocked > 0) {
				setLastDeleteSummary(
					`Moved ${deleted} file${deleted !== 1 ? "s" : ""} to Recycle Bin. ${blocked} protected file${blocked !== 1 ? "s were" : " was"} blocked.`,
				);
			} else {
				setLastDeleteSummary(
					`Moved ${deleted} file${deleted !== 1 ? "s" : ""} to Recycle Bin.`,
				);
			}
		} catch (err) {
			setLastDeleteSummary(`Delete failed: ${err.message}`);
		} finally {
			setDeleting(false);
			setCancelingDelete(false);
			setDeleteJobId(null);
			setDeleteProgress(null);
			setSelected(new Set());
		}
	};

	const handleCancelDelete = async () => {
		if (!deleteJobId || !onCancelDelete) return;
		setCancelingDelete(true);
		try {
			await onCancelDelete(deleteJobId);
		} catch (err) {
			setLastDeleteSummary(`Cancel failed: ${err.message}`);
		} finally {
			setCancelingDelete(false);
		}
	};

	return (
		<div>
			{/* Warning box */}
			<div className="mb-6 bg-yellow-950/40 border border-yellow-700/60 rounded-xl p-4 flex gap-3 text-yellow-300 text-sm">
				<span className="mt-0.5 text-lg leading-none">⚠️</span>
				<span>
					<strong>Warning!</strong> Reviewer currently relies on filenames at the end of path. Some files may be critical for applications to function. Path analysis automatically makes changes to directories. Use this version with caution.
				</span>
			</div>

			<div className="flex flex-col md:flex-row md:items-center gap-3 mb-4">
				<input
					type="text"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Filter by filename or path…"
					className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition-colors"
				/>
				<select
					value={sortBy}
					onChange={(e) => setSortBy(e.target.value)}
					className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-300 focus:outline-none focus:border-blue-500"
				>
					<option value="wasted">Sort: Wasted Space</option>
					<option value="size">Sort: File Size</option>
					<option value="count">Sort: Copy Count</option>
				</select>
				<button
					onClick={selectAllFiltered}
					className="flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-700 hover:bg-blue-600 text-white text-xs font-medium rounded-lg transition-colors"
				>
					<Layers size={13} />
					Select all duplicates for bulk delete
				</button>
			</div>

			<div className="mb-3 text-xs text-slate-500">
				{groups.length} group{groups.length !== 1 ? "s" : ""} ·{" "}
				<span className="text-amber-400 font-medium">
					{formatBytes(duplicates.total_wasted_bytes)} reclaimable
				</span>
			</div>

			{selectedCount > 0 && (
				<div className="mb-4 bg-red-950/35 border border-red-800/60 rounded-lg p-3">
					<div className="text-xs text-red-300 mb-2">
						{selectedCount} file{selectedCount !== 1 ? "s" : ""} selected. This
						action cannot be undone in-app, but files can usually be recovered
						from Recycle Bin.
					</div>
					<div className="flex gap-2">
						{!confirmOpen && (
							<button
								onClick={() => setConfirmOpen(true)}
								className="flex items-center gap-1.5 px-3 py-1.5 bg-red-700 hover:bg-red-600 text-white text-xs font-medium rounded-lg transition-colors"
							>
								<Trash2 size={12} />
								Delete selected
							</button>
						)}
						<button
							onClick={clearAllSelection}
							className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs rounded transition-colors"
						>
							Clear selection
						</button>
					</div>

					{confirmOpen && (
						<div className="mt-3 bg-red-950/40 border border-red-800/60 rounded-lg p-3 flex items-start gap-2">
							<AlertTriangle
								size={14}
								className="text-red-400 mt-0.5 flex-shrink-0"
							/>
							<div className="flex-1">
								<p className="text-xs text-red-300 mb-2">
									Confirm delete for {selectedCount} selected file
									{selectedCount !== 1 ? "s" : ""}? Protected system files are
									blocked automatically.
								</p>
								<div className="flex gap-2">
									<button
										onClick={handleBulkDelete}
										disabled={deleting}
										className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white text-xs rounded font-medium transition-colors disabled:opacity-50"
									>
										{deleting ? "Moving…" : "Confirm"}
									</button>
									<button
										onClick={() => setConfirmOpen(false)}
										className="px-3 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs rounded transition-colors"
									>
										Cancel
									</button>
								</div>
							</div>
						</div>
					)}
				</div>
			)}

			{deleting && deleteProgress && (
				<div className="mb-4 bg-slate-900 border border-slate-800 rounded-lg p-3">
					<div className="relative h-2 bg-slate-800 rounded-full overflow-hidden mb-2.5">
						<div
							className="absolute inset-y-0 left-0 bg-red-500 rounded-full transition-all duration-200"
							style={{ width: `${deleteProgress.percent ?? 0}%` }}
						/>
					</div>
					<div className="flex justify-between text-xs text-slate-400 mb-1.5">
						<span>
							Deleting files...{" "}
							{(deleteProgress.processed ?? 0).toLocaleString()} /{" "}
							{(deleteProgress.total ?? 0).toLocaleString()}
						</span>
						<span>{deleteProgress.percent ?? 0}%</span>
					</div>
					{deleteProgress.current_file && (
						<div className="text-[11px] text-slate-500 font-mono truncate">
							{deleteProgress.current_file}
						</div>
					)}
					<div className="mt-2.5">
						<button
							onClick={handleCancelDelete}
							disabled={cancelingDelete || !deleteJobId}
							className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs rounded transition-colors disabled:opacity-50"
						>
							{cancelingDelete ? "Canceling..." : "Cancel delete"}
						</button>
					</div>
				</div>
			)}

			{lastDeleteSummary && (
				<div className="mb-4 bg-slate-800/60 border border-slate-700 rounded-lg p-3 text-xs text-slate-300">
					{lastDeleteSummary}
				</div>
			)}

			<div className="space-y-2">
				{groups.map((group) => (
					<GroupItem
						key={group.key}
						group={group}
						selected={selected}
						setSelected={setSelected}
						expanded={expandedGroups.has(group.key)}
						toggleExpanded={() => toggleExpandGroup(group.key)}
					/>
				))}
			</div>
		</div>
	);
}
