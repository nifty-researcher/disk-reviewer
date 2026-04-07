import { formatBytes, basename, dirname } from '../utils'

export default function LargeFilesView({ files }) {
  if (!files)
    return <div className="text-slate-500 text-sm py-8">Loading…</div>

  const list = files.files ?? []

  if (list.length === 0) {
    return (
      <div className="text-center py-16 text-slate-500">No files found.</div>
    )
  }

  const maxSize = list[0]?.size ?? 1

  return (
    <div>
      <div className="mb-3 text-xs text-slate-500">
        Top {list.length} largest files
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs text-slate-500 uppercase tracking-wider">
              <th className="text-left px-4 py-3 w-8">#</th>
              <th className="text-left px-4 py-3">File</th>
              <th className="text-right px-4 py-3 w-24">Size</th>
            </tr>
          </thead>
          <tbody>
            {list.map((file, idx) => {
              const barWidth = Math.max(4, Math.round((file.size / maxSize) * 100))
              return (
                <tr
                  key={file.path}
                  className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors"
                >
                  <td className="px-4 py-2.5 text-slate-600 text-xs">{idx + 1}</td>
                  <td className="px-4 py-2.5 min-w-0">
                    <div className="font-mono text-xs text-slate-400 truncate" title={file.path}>
                      {dirname(file.path)}
                    </div>
                    <div className="font-mono text-xs text-slate-200 truncate font-medium">
                      {basename(file.path)}
                    </div>
                    {/* Visual bar */}
                    <div className="mt-1 h-0.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600/60 rounded-full"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-300 text-xs font-medium tabular-nums">
                    {formatBytes(file.size)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
