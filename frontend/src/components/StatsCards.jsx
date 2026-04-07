import { HardDrive, Copy, Trash2, FileText } from 'lucide-react'
import { formatBytes } from '../utils'

export default function StatsCards({ stats }) {
  if (!stats) return null

  const cards = [
    {
      label: 'Total Files',
      value: stats.total_files.toLocaleString(),
      icon: FileText,
      color: 'text-blue-400',
      ring: 'border-blue-900/50 bg-blue-950/30',
    },
    {
      label: 'Total Size',
      value: formatBytes(stats.total_size_bytes),
      icon: HardDrive,
      color: 'text-slate-300',
      ring: 'border-slate-700/50 bg-slate-800/30',
    },
    {
      label: 'Duplicate Groups',
      value: stats.duplicate_groups.toLocaleString(),
      icon: Copy,
      color: 'text-amber-400',
      ring: 'border-amber-900/50 bg-amber-950/30',
    },
    {
      label: 'Reclaimable Space',
      value: formatBytes(stats.wasted_bytes),
      icon: Trash2,
      color: 'text-emerald-400',
      ring: 'border-emerald-900/50 bg-emerald-950/30',
    },
  ]

  return (
    <div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {cards.map((card) => {
          const Icon = card.icon
          return (
            <div
              key={card.label}
              className={`border rounded-xl p-5 ${card.ring}`}
            >
              <Icon className={`mb-3 ${card.color}`} size={20} />
              <div className="text-2xl font-bold text-white">{card.value}</div>
              <div className="text-xs text-slate-400 mt-0.5">{card.label}</div>
            </div>
          )
        })}
      </div>

      {stats.duplicate_groups > 0 ? (
        <div className="bg-emerald-950/30 border border-emerald-900/50 rounded-lg p-4 text-sm text-emerald-300 flex items-start gap-2">
          <span className="text-base mt-0.5">💡</span>
          <span>
            Found <strong>{stats.duplicate_groups}</strong> duplicate group(s).
            You can reclaim up to{' '}
            <strong>{formatBytes(stats.wasted_bytes)}</strong> of disk space by
            removing the extra copies.
          </span>
        </div>
      ) : (
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-lg p-4 text-sm text-slate-400 flex items-center gap-2">
          <span className="text-base">✨</span>
          No duplicate files found in the scanned directory.
        </div>
      )}
    </div>
  )
}
