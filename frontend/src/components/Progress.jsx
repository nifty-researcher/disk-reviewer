import { Loader2 } from 'lucide-react'

const PHASE_LABELS = {
  idle: 'Starting…',
  scanning: 'Collecting files…',
  hashing: 'Computing hashes…',
  done: 'Scan complete!',
}

export default function Progress({ progress, scanPath }) {
  const phase = progress?.phase ?? 'idle'
  const percent = progress?.percent ?? 0
  const isIndeterminate = phase === 'scanning' || phase === 'idle'

  return (
    <div className="max-w-2xl mx-auto mt-12">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center">
        <Loader2
          className="animate-spin text-blue-400 mx-auto mb-4"
          size={40}
        />
        <h2 className="text-xl font-semibold text-white mb-1">
          Scanning disk…
        </h2>
        <p className="text-slate-500 font-mono text-sm mb-6 truncate">
          {scanPath}
        </p>

        {/* Progress bar */}
        <div className="relative h-2 bg-slate-800 rounded-full overflow-hidden mb-3">
          {isIndeterminate ? (
            <div
              className="absolute inset-y-0 w-1/3 bg-blue-500 rounded-full animate-[slide_1.5s_ease-in-out_infinite]"
              style={{
                animation: 'slide 1.5s ease-in-out infinite',
              }}
            />
          ) : (
            <div
              className="absolute inset-y-0 left-0 bg-blue-500 rounded-full transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          )}
        </div>

        <style>{`
          @keyframes slide {
            0%   { left: -33%; }
            100% { left: 100%;  }
          }
        `}</style>

        <div className="flex justify-between text-xs text-slate-500 mb-6">
          <span>{PHASE_LABELS[phase] ?? phase}</span>
          {!isIndeterminate && <span>{percent}%</span>}
        </div>

        {/* Stats box */}
        {progress && (
          <div className="bg-slate-800 rounded-lg p-3 text-left space-y-1.5">
            <Row
              label="Files found"
              value={(progress.files_scanned ?? 0).toLocaleString()}
            />
            {phase === 'hashing' && (
              <Row
                label="Files hashed"
                value={`${(progress.files_hashed ?? 0).toLocaleString()} / ${(progress.total_hashed ?? 0).toLocaleString()}`}
              />
            )}
            {progress.current_file && (
              <div className="flex gap-4 text-xs">
                <span className="text-slate-400 flex-shrink-0">
                  Processing
                </span>
                <span className="text-slate-500 font-mono truncate">
                  {progress.current_file}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between text-xs">
      <span className="text-slate-400">{label}</span>
      <span className="text-slate-200 tabular-nums">{value}</span>
    </div>
  )
}
