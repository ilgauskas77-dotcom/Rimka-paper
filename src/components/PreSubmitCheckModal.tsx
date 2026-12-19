import React, {useState} from 'react';
import {AlertTriangle, CheckCircle2, ChevronRight, X} from 'lucide-react';
import {COPY} from '../utils/i18n';
import {CheckTarget, PreSubmitCheckResult} from '../utils/validation';
import {ViewportModalOverlay} from './ViewportModal';

interface PreSubmitCheckModalProps {
  result: PreSubmitCheckResult;
  actionLabel: string;
  onJumpToFix: (target: CheckTarget) => void;
  onShareAnyway: () => void;
  onClose: () => void;
}

export const PreSubmitCheckModal: React.FC<PreSubmitCheckModalProps> = ({
  result,
  actionLabel,
  onJumpToFix,
  onShareAnyway,
  onClose,
}) => {
  const [showPassed, setShowPassed] = useState(false);
  const visibleItems = showPassed ? result.items : result.items.filter((i) => !i.passed);

  return (
    <ViewportModalOverlay
      onClose={onClose}
      ariaLabelledBy="presubmit-check-title"
      className="bg-black/60 backdrop-blur-[2px] p-3 sm:p-5"
    >
      <div
        className="w-full max-w-md max-h-full flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                result.allReady
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
              }`}
            >
              {result.allReady ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="presubmit-check-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight"
              >
                {COPY.missingItemsTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {result.allReady ? COPY.noMissingItems : COPY.incompleteShareSub}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.close}
            className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto sheet-scroll p-3.5 space-y-2.5">
          {!result.allReady && (
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {COPY.missingCountText}
              </span>
              <button
                type="button"
                onClick={() => setShowPassed((v) => !v)}
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                {showPassed ? COPY.hidePassedItems : COPY.showPassedItems}
              </button>
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onJumpToFix(item.target)}
                className="w-full min-h-[52px] px-3 py-2.5 flex items-center justify-between gap-3 text-left bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {item.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                  <span>{item.passed ? COPY.passLabel : COPY.goFix}</span>
                  {!item.passed && <ChevronRight className="w-3.5 h-3.5" />}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {COPY.cancel}
          </button>
          <button
            type="button"
            onClick={onShareAnyway}
            className="min-h-[44px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
          >
            {result.allReady ? actionLabel : COPY.shareAnyway}
          </button>
        </div>
      </div>
    </ViewportModalOverlay>
  );
};
