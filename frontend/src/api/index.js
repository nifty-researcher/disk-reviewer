const BASE = 'http://localhost:8000'

const post = (url, body) =>
  fetch(`${BASE}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(requireOk)

const get = (url) => fetch(`${BASE}${url}`).then(requireOk)

async function requireOk(res) {
  if (!res.ok) {
    let msg = `API ${res.status}`
    try {
      const data = await res.json()
      msg = data.detail || msg
    } catch {}
    throw new Error(msg)
  }
  return res.json()
}

export const api = {
  startScan: (path, minSizeKb = 0) =>
    post('/api/scan', { path, min_size_kb: minSizeKb }),

  getStats: (scanId) => get(`/api/scan/${scanId}/stats`),
  getDuplicates: (scanId) => get(`/api/scan/${scanId}/duplicates`),
  getLargeFiles: (scanId, limit = 100) =>
    get(`/api/scan/${scanId}/large-files?limit=${limit}`),

  analyzePython: () => get('/api/analyze/python'),
  analyzeSimilarDirs: (path) =>
    get(`/api/analyze/similar-dirs?path=${encodeURIComponent(path)}`),

  startAnalyzePath: (path) => post('/api/analyze/path/start', { path }),
  analyzePathProgressStream: (jobId) =>
    new EventSource(`${BASE}/api/analyze/path/${jobId}/progress`),
  getAnalyzePathResult: (jobId) => get(`/api/analyze/path/${jobId}/result`),
  cancelAnalyzePathJob: (jobId) => post(`/api/analyze/path/${jobId}/cancel`, {}),
  applyAnalyzePathRecommendations: (jobId, recommendationIds) =>
    post(`/api/analyze/path/${jobId}/apply`, { recommendation_ids: recommendationIds }),

  deleteFiles: (files, useTrash = true) =>
    post('/api/files/delete', { files, use_trash: useTrash }),

  startDeleteFiles: (files, useTrash = true) =>
    post('/api/files/delete/start', { files, use_trash: useTrash }),
  deleteFilesProgressStream: (jobId) =>
    new EventSource(`${BASE}/api/files/delete/${jobId}/progress`),
  getDeleteFilesResult: (jobId) => get(`/api/files/delete/${jobId}/result`),
  cancelDeleteFilesJob: (jobId) => post(`/api/files/delete/${jobId}/cancel`, {}),

  moveFiles: (files, destination) =>
    post('/api/files/move', { files, destination }),

  /** Returns an EventSource for the scan progress stream. */
  progressStream: (scanId) =>
    new EventSource(`${BASE}/api/scan/${scanId}/progress`),
}
