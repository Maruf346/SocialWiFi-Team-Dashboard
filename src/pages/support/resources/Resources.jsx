import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../../context/useAuth'
import { teamSupportApi } from '../../../services/teamSupportApi'

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  txt: 'text/plain',
  csv: 'text/csv',
  mp4: 'video/mp4',
}

const getResourceFilename = (resource) =>
  resource.file_name || resource.title || `resource-${resource.id}`

const resolveTypedBlob = (blob, resource) => {
  const filename = getResourceFilename(resource).toLowerCase()
  const ext = (resource.file_type || filename.split('.').pop() || '').toLowerCase()
  const inferredMime = MIME_BY_EXT[ext]

  if (inferredMime && (!blob.type || blob.type === 'application/octet-stream')) {
    return new Blob([blob], { type: inferredMime })
  }
  return blob
}

const triggerBrowserDownload = (downloadUrl, filename) => {
  const anchor = document.createElement('a')
  anchor.href = downloadUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

const Resources = () => {
  const { accessToken } = useAuth()
  const [resources, setResources] = useState([])
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [activeTransfer, setActiveTransfer] = useState(null)
  const [error, setError] = useState('')

  const loadResources = useCallback(async (signal) => {
    if (!accessToken) return

    setIsLoading(true)
    setError('')

    try {
      const data = await teamSupportApi.listResources(accessToken, { search }, { signal })
      setResources(Array.isArray(data) ? data : [])
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Unable to load resources.')
      }
    } finally {
      setIsLoading(false)
    }
  }, [accessToken, search])

  useEffect(() => {
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => {
      loadResources(controller.signal)
    }, 0)

    return () => {
      window.clearTimeout(timeoutId)
      controller.abort()
    }
  }, [loadResources])

  const fetchResourceBlob = async (resource) => {
    const rawBlob = await teamSupportApi.downloadResource(accessToken, resource.id)
    return resolveTypedBlob(rawBlob, resource)
  }

  const openResource = async (resource) => {
    if (!accessToken || activeTransfer) return

    const filename = getResourceFilename(resource)
    const previewTab = window.open('', '_blank')
    if (previewTab) {
      previewTab.opener = null
      try {
        previewTab.document.title = filename
        const msg = previewTab.document.createElement('p')
        msg.style.cssText = 'font-family:sans-serif;padding:24px;color:#444;'
        msg.textContent = 'Loading resource...'
        previewTab.document.body.replaceChildren(msg)
      } catch {
        // Ignore document restrictions if any
      }
    }

    setActiveTransfer({ id: resource.id, action: 'open' })
    setError('')

    try {
      const access = await teamSupportApi.getResourceAccessUrl(accessToken, resource.id, 'inline')
      if (access?.url) {
        if (previewTab && !previewTab.closed) {
          previewTab.location.replace(access.url)
        } else {
          window.open(access.url, '_blank', 'noopener,noreferrer')
        }
        return
      }

      const blob = await fetchResourceBlob(resource)
      const blobUrl = URL.createObjectURL(blob)

      if (previewTab && !previewTab.closed) {
        previewTab.location.replace(blobUrl)
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120000)
      } else {
        triggerBrowserDownload(blobUrl, filename)
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000)
      }
    } catch (err) {
      if (previewTab && !previewTab.closed) {
        previewTab.close()
      }
      setError(err.message || 'Unable to open resource.')
    } finally {
      setActiveTransfer(null)
    }
  }

  const downloadResource = async (resource) => {
    if (!accessToken || activeTransfer) return

    setActiveTransfer({ id: resource.id, action: 'download' })
    setError('')

    try {
      const access = await teamSupportApi.getResourceAccessUrl(accessToken, resource.id, 'attachment')
      if (access?.url) {
        triggerBrowserDownload(access.url, getResourceFilename(resource))
        return
      }

      const blob = await fetchResourceBlob(resource)
      const blobUrl = URL.createObjectURL(blob)
      triggerBrowserDownload(blobUrl, getResourceFilename(resource))
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000)
    } catch (err) {
      setError(err.message || 'Unable to download resource.')
    } finally {
      setActiveTransfer(null)
    }
  }

  const applySearch = () => {
    setSearch(searchInput.trim())
  }

  return (
    <div className="min-h-full px-2 py-2 text-[#888] md:px-10 md:py-4">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-xl font-normal text-[#999] md:text-2xl">Resources</h1>
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-end justify-end gap-2 text-sm">
        <label htmlFor="resource-search">
          Search:
          <span className="ml-2 inline-flex items-center gap-1">
            <input
              id="resource-search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && applySearch()}
              className="h-8 w-56 border border-[#ccc] px-2 outline-none"
            />
            <button
              type="button"
              onClick={applySearch}
              className="h-8 border border-[#ccc] bg-[#f4f4f4] px-2 text-xs cursor-pointer"
            >
              Go
            </button>
          </span>
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-sm">
          <thead>
            <tr className="bg-[#f3f3f3] text-left text-xs uppercase text-[#888]">
              <th className="px-2 py-2">Resources</th>
              <th className="px-2 py-2">Category</th>
              <th className="px-2 py-2">Size</th>
              <th className="w-28 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-[#888]">
                  Loading resources...
                </td>
              </tr>
            ) : resources.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-[#888]">
                  No resources found.
                </td>
              </tr>
            ) : resources.map((resource) => {
              const isOpening = activeTransfer?.id === resource.id && activeTransfer.action === 'open'
              const isDownloadingRow =
                activeTransfer?.id === resource.id && activeTransfer.action === 'download'

              return (
                <tr key={resource.id} className="border-b border-white bg-[#f7f7f7] even:bg-[#fbfbfb]">
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => openResource(resource)}
                      disabled={Boolean(activeTransfer)}
                      className="font-semibold underline underline-offset-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {resource.title || resource.file_name || 'Untitled resource'}
                    </button>
                    {isOpening && (
                      <span className="ml-2 text-xs text-[#ff823d]">Opening...</span>
                    )}
                    {resource.description && (
                      <p className="mt-1 text-xs text-[#666]">{resource.description}</p>
                    )}
                  </td>
                  <td className="px-2 py-2 text-xs text-[#666]">{resource.category || '-'}</td>
                  <td className="px-2 py-2 text-xs text-[#666]">{resource.file_size_formatted || '-'}</td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => downloadResource(resource)}
                      disabled={Boolean(activeTransfer)}
                      className="rounded border border-[#bbb] bg-[#f5f5f5] px-2 py-1 text-xs hover:bg-[#e8e8e8] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isDownloadingRow ? 'Downloading...' : 'Download'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="border-b border-[#eee] py-4 text-sm">
        {resources.length} resources
      </p>
    </div>
  )
}

export default Resources