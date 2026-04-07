/**
 * Format bytes to a human-readable string.
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

/**
 * Extract the filename from a filesystem path (handles both / and \).
 * @param {string} filePath
 * @returns {string}
 */
export function basename(filePath) {
  return filePath.replace(/.*[\\/]/, '')
}

/**
 * Extract the directory part from a filesystem path.
 * @param {string} filePath
 * @returns {string}
 */
export function dirname(filePath) {
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return idx >= 0 ? filePath.slice(0, idx + 1) : ''
}

/**
 * Derive a human-readable file insight for tooltip hints.
 * @param {string} filePath
 * @returns {{ extension: string, fileType: string, likelyPurpose: string, riskHint: string }}
 */
export function getFileInsight(filePath) {
  const ext = getExtension(filePath)
  const lower = filePath.toLowerCase()

  const byExtension = {
    '.exe': {
      fileType: 'Windows executable',
      likelyPurpose: 'Runs an application or installer',
      riskHint: 'High risk: deleting can break an app',
    },
    '.dll': {
      fileType: 'Dynamic link library',
      likelyPurpose: 'Shared code used by applications',
      riskHint: 'High risk: deleting can break app startup',
    },
    '.sys': {
      fileType: 'System driver file',
      likelyPurpose: 'Kernel or hardware support component',
      riskHint: 'Critical risk: avoid deleting',
    },
    '.log': {
      fileType: 'Log file',
      likelyPurpose: 'Diagnostic or runtime logs',
      riskHint: 'Usually low risk if app is closed',
    },
    '.tmp': {
      fileType: 'Temporary file',
      likelyPurpose: 'Intermediate app or installer output',
      riskHint: 'Usually low risk',
    },
    '.zip': {
      fileType: 'Archive',
      likelyPurpose: 'Compressed bundle of files',
      riskHint: 'Low risk unless it is your only backup',
    },
    '.rar': {
      fileType: 'Archive',
      likelyPurpose: 'Compressed bundle of files',
      riskHint: 'Low risk unless it is your only backup',
    },
    '.7z': {
      fileType: 'Archive',
      likelyPurpose: 'Compressed bundle of files',
      riskHint: 'Low risk unless it is your only backup',
    },
    '.jpg': {
      fileType: 'Image',
      likelyPurpose: 'Photo or screenshot',
      riskHint: 'Low risk if duplicate confirmed',
    },
    '.jpeg': {
      fileType: 'Image',
      likelyPurpose: 'Photo or screenshot',
      riskHint: 'Low risk if duplicate confirmed',
    },
    '.png': {
      fileType: 'Image',
      likelyPurpose: 'Image asset or screenshot',
      riskHint: 'Low risk if duplicate confirmed',
    },
    '.mp4': {
      fileType: 'Video',
      likelyPurpose: 'Recorded video media',
      riskHint: 'Low risk if duplicate confirmed',
    },
    '.pdf': {
      fileType: 'PDF document',
      likelyPurpose: 'Document or manual',
      riskHint: 'Medium risk if this is a unique record',
    },
  }

  let info = byExtension[ext]
  if (!info) {
    if (lower.includes('\\windows\\') || lower.includes('\\program files\\')) {
      info = {
        fileType: ext ? `${ext.slice(1).toUpperCase()} file` : 'Unknown file',
        likelyPurpose: 'Likely part of system or installed software',
        riskHint: 'High risk: can affect OS or application stability',
      }
    } else {
      info = {
        fileType: ext ? `${ext.slice(1).toUpperCase()} file` : 'Unknown file',
        likelyPurpose: 'General data file',
        riskHint: 'Review path and filename before deleting',
      }
    }
  }

  return {
    extension: ext || '(no extension)',
    ...info,
  }
}

function getExtension(filePath) {
  const name = basename(filePath)
  const dotIndex = name.lastIndexOf('.')
  if (dotIndex <= 0) return ''
  return name.slice(dotIndex).toLowerCase()
}
