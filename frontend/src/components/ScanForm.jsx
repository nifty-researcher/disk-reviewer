import { useState } from 'react'
import { FolderOpen, Search, SlidersHorizontal, Zap } from 'lucide-react'

const QUICK_PATHS = [
  { label: 'Home', path: 'C:\\Users' },
  { label: 'Downloads', path: '' },
  { label: 'Documents', path: '' },
  { label: 'Desktop', path: '' },
]

export default function ScanForm({ onScan }) {
  const [path, setPath] = useState('C:\\Users')
  const [minSizeKb, setMinSizeKb] = useState(0)
  const [showAdvanced, setShowAdvanced] = useState(false)

  const handleSubmit = (e) => {
    e.preventDefault()
    const trimmed = path.trim()
    if (!trimmed) return
    onScan({ path: trimmed, minSizeKb: Number(minSizeKb) })
  }

  return (
    <div className="max-w-2xl mx-auto mt-10">
      {/* Hero */}
      <div className="text-center mb-10">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-blue-600/20 border border-blue-500/30 mb-4">
          <Search className="text-blue-400" size={28} />
        </div>
        <h2 className="text-3xl font-bold text-white mb-2">DiskReviewer</h2>
        <p className="text-slate-400 max-w-md mx-auto">
          Find duplicate files, discover space hogs, and clean up redundant
          app installations.
        </p>
      </div>

      {/* Scan form */}
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
      >
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-1.5">
            Directory to scan
          </label>
          <div className="relative">
            <FolderOpen
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
              size={16}
            />
            <input
              type="text"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="C:\Users\YourName"
              className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-9 pr-4 py-2.5 text-white font-mono text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
            />
          </div>
        </div>

        {/* Advanced toggle */}
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors"
        >
          <SlidersHorizontal size={12} />
          {showAdvanced ? 'Hide' : 'Show'} advanced options
        </button>

        {showAdvanced && (
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              Minimum file size (KB)
            </label>
            <input
              type="number"
              value={minSizeKb}
              onChange={(e) => setMinSizeKb(e.target.value)}
              min="0"
              placeholder="0 = include all files"
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              e.g. set to 100 to skip files smaller than 100 KB
            </p>
          </div>
        )}

        <button
          type="submit"
          className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-semibold py-3 rounded-lg transition-colors"
        >
          <Zap size={16} />
          Start Scan
        </button>
      </form>

      {/* Feature cards */}
      <div className="mt-6 grid grid-cols-3 gap-3">
        {[
          {
            icon: '🔁',
            title: 'Duplicate Files',
            desc: 'Find exact copies wasting disk space',
          },
          {
            icon: '📦',
            title: 'Large Files',
            desc: 'Spot the biggest space consumers',
          },
          {
            icon: '🔧',
            title: 'Path Cleanup',
            desc: 'Consolidate Python & app installs',
          },
        ].map((f) => (
          <div
            key={f.title}
            className="bg-slate-900 border border-slate-800 rounded-xl p-4"
          >
            <div className="text-2xl mb-2">{f.icon}</div>
            <div className="text-sm font-medium text-slate-200">{f.title}</div>
            <div className="text-xs text-slate-500 mt-0.5">{f.desc}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
