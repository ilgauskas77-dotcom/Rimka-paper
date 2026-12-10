import React from 'react';
import {
  BookOpen,
  Calendar,
  Clock,
  CloudUpload,
  Copy,
  Droplets,
  Eraser,
  Expand,
  FileSpreadsheet,
  FolderDown,
  FolderOpen,
  Lock,
  Maximize2,
  MessageCircle,
  Minimize2,
  Moon,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  Sparkles,
  Sun,
  Undo2,
  Unlock,
  UserCheck,
  UserCircle2,
  X,
  ZoomIn,
} from 'lucide-react';
import {CloudUser} from '../lib/cloudflareDb';
import {DAY_LABELS_ACE, DayKey, DriverProfile, WeeklyTimesheet} from '../types/timesheet';
import {ZoomMode} from './PaperSheetView';
import {PaperFormView} from './PaperSheetView';
import {calculateWeeklyTotals, formatDuration, getTodayDDMM} from '../utils/time';

export type QuickDockTab = 'week' | 'undo' | 'view' | 'tools' | 'pdf';

interface QuickMenuDrawerProps {
  tab: QuickDockTab;
  sheet: WeeklyTimesheet;
  profile: DriverProfile;
  todayKey: DayKey;
  prevDayKey: DayKey | null;
  undoCount: number;
  formView: PaperFormView;
  zoomMode: ZoomMode;
  pinchZoom: number;
  activeScale: number;
  isFullscreen: boolean;
  darkMode: boolean;
  timesheetsCount: number;
  cloudUser: CloudUser | null;
  cloudConnected: boolean;
  onClose: () => void;
  // Quick Week actions
  onClockInToday: () => void;
  onClockOutToday: () => void;
  onCopyPrevDayToToday: () => void;
  onDuplicateWeek: () => void;
  onToggleLockWeek: () => void;
  onCreateNewWeek: () => void;
  // Quick Undo actions
  onUndoSteps: (steps: number) => void;
  onClearTodayOnly: () => void;
  onResetAllBreaks: () => void;
  onClearNotesAndWashes: () => void;
  onOpenFullClear: () => void;
  // Quick View actions
  onSelectZoomPreset: (mode: ZoomMode, pinch: number) => void;
  onSelectFormView: (view: PaperFormView) => void;
  onToggleFullscreen: () => void;
  onToggleDarkMode: () => void;
  // Quick Tools actions
  onApplyProfileDefaults: () => void;
  onStampWashToday: (field: 'truckWashDate' | 'trailerWashDate') => void;
  onOpenSavedWeeks: () => void;
  onQuickSyncOrAccount: () => void;
  onOpenHowTo: () => void;
  // Quick PDF actions
  onQuickPdfShare: (scope: PaperFormView) => void;
  onQuickPdfWhatsApp: () => void;
  onQuickPdfDownloadBoth: () => void;
  onQuickPdfPrint: () => void;
}

const TITLES: Record<QuickDockTab, string> = {
  week: 'Quick Week',
  undo: 'Quick Undo',
  view: 'Quick View',
  tools: 'Quick Tools',
  pdf: 'Quick PDF',
};

export const QuickMenuDrawer: React.FC<QuickMenuDrawerProps> = ({
  tab,
  sheet,
  profile,
  todayKey,
  prevDayKey,
  undoCount,
  formView,
  zoomMode,
  pinchZoom,
  activeScale,
  isFullscreen,
  darkMode,
  timesheetsCount,
  cloudUser,
  cloudConnected,
  onClose,
  onClockInToday,
  onClockOutToday,
  onCopyPrevDayToToday,
  onDuplicateWeek,
  onToggleLockWeek,
  onCreateNewWeek,
  onUndoSteps,
  onClearTodayOnly,
  onResetAllBreaks,
  onClearNotesAndWashes,
  onOpenFullClear,
  onSelectZoomPreset,
  onSelectFormView,
  onToggleFullscreen,
  onToggleDarkMode,
  onApplyProfileDefaults,
  onStampWashToday,
  onOpenSavedWeeks,
  onQuickSyncOrAccount,
  onOpenHowTo,
  onQuickPdfShare,
  onQuickPdfWhatsApp,
  onQuickPdfDownloadBoth,
  onQuickPdfPrint,
}) => {
  const isLocked = sheet.status === 'submitted';
  const todayLabel = DAY_LABELS_ACE[todayKey];
  const todayEntry = sheet.days[todayKey];
  const todayDateStr = todayEntry?.date || getTodayDDMM();
  const prevDayLabel = prevDayKey ? DAY_LABELS_ACE[prevDayKey] : null;
  const totals = calculateWeeklyTotals(
    sheet.days,
    sheet.includeBreaksInTotalPoa,
    sheet.mileageStart,
    sheet.mileageEnd
  );

  const actionBtnCls =
    'min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer';

  return (
    <div
      role="region"
      aria-label={TITLES[tab]}
      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[calc(100%-1rem)] max-w-md rounded-2xl border border-emerald-500/40 dark:border-emerald-500/40 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            {TITLES[tab]}
          </span>
          <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {tab === 'week' && `${todayLabel} ${todayDateStr}`}
            {tab === 'undo' && `${undoCount} step${undoCount === 1 ? '' : 's'}`}
            {tab === 'view' && `${Math.round(activeScale * 100)}% · ${formView.toUpperCase()}`}
            {tab === 'tools' && (cloudUser ? cloudUser.email : 'Driver shortcuts')}
            {tab === 'pdf' &&
              `${totals.workedDays}d · ${formatDuration(totals.totalNetMinutes, '0min')}`}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {tab === 'week' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isLocked}
              onClick={onClockInToday}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 disabled:pointer-events-none text-white flex items-center gap-2 text-left cursor-pointer"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight">Clock In Now</div>
                <div className="text-[10px] font-mono opacity-85 truncate">
                  {todayEntry?.startTime ? `Current: ${todayEntry.startTime}` : `${todayLabel} Start`}
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={isLocked}
              onClick={onClockOutToday}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none text-white flex items-center gap-2 text-left cursor-pointer"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight">Clock Out Now</div>
                <div className="text-[10px] font-mono opacity-85 truncate">
                  {todayEntry?.finishTime
                    ? `Current: ${todayEntry.finishTime}`
                    : `${todayLabel} Finish`}
                </div>
              </div>
            </button>
          </div>

          <button
            type="button"
            disabled={isLocked || !prevDayKey}
            onClick={onCopyPrevDayToToday}
            className={`w-full ${actionBtnCls}`}
          >
            <span className="inline-flex items-center gap-2">
              <Copy className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>
                {prevDayLabel ? `Repeat ${prevDayLabel} → ${todayLabel}` : 'Repeat Yesterday'}
              </span>
            </span>
            <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
              {prevDayLabel ? 'Hours, break, POA' : 'Sun = week start'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onDuplicateWeek} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                <span>Duplicate Week</span>
              </span>
            </button>
            <button type="button" onClick={onToggleLockWeek} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1.5">
                {isLocked ? (
                  <Unlock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                )}
                <span>{isLocked ? 'Reopen Draft' : 'Lock Week'}</span>
              </span>
            </button>
          </div>

          <button type="button" onClick={onCreateNewWeek} className={`w-full ${actionBtnCls}`}>
            <span className="inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Start New Week…</span>
            </span>
            <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
              Sunday picker
            </span>
          </button>
        </div>
      )}

      {tab === 'undo' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={undoCount === 0}
              onClick={() => onUndoSteps(1)}
              className="min-h-[46px] px-3 py-2 rounded-xl bg-slate-900 dark:bg-emerald-700 text-white hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <Undo2 className="w-4 h-4 shrink-0" />
              <span>Undo 1 Step</span>
            </button>
            <button
              type="button"
              disabled={undoCount < 2}
              onClick={() => onUndoSteps(Math.min(3, undoCount))}
              className={actionBtnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                <span>Undo {Math.min(3, Math.max(2, undoCount))} Steps</span>
              </span>
            </button>
          </div>

          <button
            type="button"
            disabled={isLocked}
            onClick={onClearTodayOnly}
            className={`w-full ${actionBtnCls}`}
          >
            <span className="inline-flex items-center gap-2">
              <Eraser className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Clear {todayLabel} Only</span>
            </span>
            <span className="text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
              Keep other 6 days
            </span>
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={onResetAllBreaks}
            className={`w-full ${actionBtnCls}`}
          >
            <span className="inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Reset Worked Breaks</span>
            </span>
            <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
              {profile.defaultBreak || '45min'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isLocked}
              onClick={onClearNotesAndWashes}
              className={actionBtnCls}
            >
              <span className="truncate">Clear Notes &amp; Wash</span>
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={onOpenFullClear}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 hover:bg-red-100/80 dark:hover:bg-red-950/50 text-red-700 dark:text-red-400 disabled:opacity-40 flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5 shrink-0" />
              <span>Clear Full Sheet…</span>
            </button>
          </div>
        </div>
      )}

      {tab === 'view' && (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => onSelectZoomPreset('fit', 1)}
              className={`h-10 inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold cursor-pointer ${
                zoomMode === 'fit' && pinchZoom <= 1.05
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectZoomPreset('actual', 1)}
              className={`h-10 inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold cursor-pointer ${
                zoomMode === 'actual' && Math.abs(pinchZoom - 1) <= 0.05
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>100%</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectZoomPreset('actual', 1.3)}
              className={`h-10 inline-flex items-center justify-center gap-1 rounded-lg text-xs font-semibold cursor-pointer ${
                zoomMode === 'actual' && pinchZoom >= 1.25
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span>130%</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['ace', 'Ace Only'],
                ['baarda', 'Baarda Only'],
                ['both', 'Ace + Baarda'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onSelectFormView(val)}
                className={`h-10 px-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  formView === val
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onToggleFullscreen} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1.5">
                <Expand className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
              </span>
            </button>
            <button type="button" onClick={onToggleDarkMode} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1.5">
                {darkMode ? (
                  <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                )}
                <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
              </span>
            </button>
          </div>
        </div>
      )}

      {tab === 'tools' && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={isLocked}
            onClick={onApplyProfileDefaults}
            className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 disabled:pointer-events-none text-white flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Apply Driver Defaults to Sheet</span>
            </span>
            <span className="text-[10.5px] font-normal opacity-85 truncate max-w-[110px]">
              {profile.employeeName || profile.defaultVehicleReg || 'Profile'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onStampWashToday('truckWashDate')}
              className={actionBtnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Truck Wash Today</span>
              </span>
            </button>
            <button
              type="button"
              disabled={isLocked}
              onClick={() => onStampWashToday('trailerWashDate')}
              className={actionBtnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Trailer Wash Today</span>
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onOpenSavedWeeks} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                <span>Saved Weeks ({timesheetsCount})</span>
              </span>
            </button>
            <button type="button" onClick={onQuickSyncOrAccount} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1.5">
                {cloudUser && cloudConnected ? (
                  <CloudUpload className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : cloudUser ? (
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : (
                  <UserCircle2 className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                )}
                <span>{cloudUser && cloudConnected ? 'Sync Cloud Now' : 'Sign In / Account'}</span>
              </span>
            </button>
          </div>

          <button type="button" onClick={onOpenHowTo} className={`w-full ${actionBtnCls}`}>
            <span className="inline-flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Open How to Use Guide</span>
            </span>
          </button>
        </div>
      )}

      {tab === 'pdf' && (
        <div className="space-y-2">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200">
            <span>Net: {formatDuration(totals.totalNetMinutes, '0min')}</span>
            <span>Duty: {formatDuration(totals.totalDutyMinutes, '0min')}</span>
            <span>POA: {formatDuration(totals.totalPoaMinutes, '0min')}</span>
          </div>

          <button
            type="button"
            onClick={() => onQuickPdfShare('both')}
            className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>Share Both PDF (Ace + Baarda)</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onQuickPdfShare('ace')}
              className={actionBtnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Share Ace PDF</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => onQuickPdfShare('baarda')}
              className={actionBtnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Share Baarda PDF</span>
              </span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button type="button" onClick={onQuickPdfWhatsApp} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1 truncate">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>WhatsApp</span>
              </span>
            </button>
            <button type="button" onClick={onQuickPdfDownloadBoth} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1 truncate">
                <FolderDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                <span>Save Both</span>
              </span>
            </button>
            <button type="button" onClick={onQuickPdfPrint} className={actionBtnCls}>
              <span className="inline-flex items-center gap-1 truncate">
                <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                <span>Print</span>
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
