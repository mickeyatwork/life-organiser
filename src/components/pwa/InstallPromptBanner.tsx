import { Download, Share, X } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';

export function InstallPromptBanner() {
  const { canInstall, showIosTip, dismissed, promptInstall, dismissPrompt } = usePwaInstall();

  if (dismissed || (!canInstall && !showIosTip)) {
    return null;
  }

  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 shadow-xs">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
          {showIosTip ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        </div>
        <div>
          <p className="font-semibold">Install Life Organiser</p>
          {canInstall ? (
            <p className="text-xs text-sky-800">
              Add a shortcut to your desktop or home screen for quick offline access.
            </p>
          ) : (
            <p className="text-xs text-sky-800">
              Tap <span className="font-semibold">Share</span> then{' '}
              <span className="font-semibold">Add to Home Screen</span> for offline access.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {canInstall && (
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
          >
            Install
          </button>
        )}
        <button
          type="button"
          onClick={dismissPrompt}
          aria-label="Dismiss install prompt"
          className="rounded-lg p-1.5 text-sky-700 hover:bg-sky-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
