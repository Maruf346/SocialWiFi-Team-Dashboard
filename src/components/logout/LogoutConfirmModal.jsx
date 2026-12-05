import { useEffect } from 'react'

const LogoutConfirmModal = ({ isOpen, isLoading = false, onCancel, onConfirm }) => {
  useEffect(() => {
    if (!isOpen) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isLoading) {
        onCancel?.()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isLoading, onCancel])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!isLoading) onCancel?.()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="logout-confirm-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-lg border border-[#e4e4e4] bg-white p-6 shadow-2xl"
      >
        <h2 id="logout-confirm-title" className="text-lg font-bold text-[#1B235E]">
          Confirm Log Out
        </h2>
        <p className="mt-2 text-sm text-[#555]">
          Are you sure you want to log out of your RightRoute Team Dashboard account?
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="rounded-[4px] border border-[#ccc] bg-white px-4 py-2 text-xs font-semibold text-[#444] transition hover:bg-[#f5f5f5] disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className="rounded-[4px] bg-[#ff823d] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#e56f2d] disabled:opacity-60 cursor-pointer"
          >
            {isLoading ? 'Logging out...' : 'Yes, Log Out'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default LogoutConfirmModal
