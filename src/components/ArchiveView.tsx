import React, {useEffect, useMemo, useState} from 'react';
import {Copy, FileDown, FolderOpen, Plus, Search, Share2, Sparkles, Trash2} from 'lucide-react';
import {DAY_KEYS, TimesheetStatus, WeeklyTimesheet} from '../types/timesheet';
import {COPY} from '../utils/i18n';
import {calculateWeeklyTotals, formatDuration, formatIsoToUKDate} from '../utils/time';
import {resetViewportView} from '../utils/viewport';

interface ArchiveViewProps {
  timesheets: WeeklyTimesheet[];
  activeId: string | null;
  onSelect: (sheet: WeeklyTimesheet) => void;
  onCreateNew: () => void;
  onLoadSample: () => void;
  onDuplicate: (sheet: WeeklyTimesheet) => void;
  onDelete: (id: string) => void;
}

export const ArchiveView: React.FC<ArchiveViewProps> = ({
  timesheets,
  activeId,
  onSelect,
  onCreateNew,
  onLoadSample,
  onDuplicate,
  onDelete,
}) => {
  const t = COPY;
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TimesheetStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    resetViewportView({force: true});
  }, [statusFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return timesheets.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      const routeText = DAY_KEYS.map((k) => s.days[k]?.route ?? '')
        .join(' ')
        .toLowerCase();
      return (
        s.weekCommencing.includes(q) ||
        formatIsoToUKDate(s.weekCommencing).includes(q) ||
        s.employeeName.toLowerCase().includes(q) ||
        s.vehicleReg.toLowerCase().includes(q) ||
        routeText.includes(q)
      );
    });
  }, [timesheets, query, statusFilter]);

  if (timesheets.length === 0) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{t.emptyTitle}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.emptyDesc}</p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-semibold rounded-xl bg-slate-900 dark:bg-emerald-700 text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t.newWeek}
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              {t.loadSample}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-hidden">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.archiveSearch}
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg gap-0.5">
            {(
              [
                ['all', t.filterAll],
                ['draft', t.filterDraft],
                ['submitted', t.filterSubmitted],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === val
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onCreateNew}
            className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-emerald-700 text-white whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.newWeek}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-y-auto sheet-scroll">
        {filtered.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.noResults}
          </p>
        ) : (
          <>
            {/* Mobile compact touch rows */}
            <div className="sm:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((s) => {
                const totals = calculateWeeklyTotals(
                  s.days,
                  s.includeBreaksInTotalPoa,
                  s.mileageStart,
                  s.mileageEnd
                );
                const confirmingDelete = confirmDeleteId === s.id;
                return (
                  <div
                    key={s.id}
                    className={`px-3.5 py-3 space-y-2.5 ${
                      s.id === activeId ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(s)}
                      className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                          {formatIsoToUKDate(s.weekCommencing)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {s.employeeName || '—'} · {s.vehicleReg || '—'} ·{' '}
                          {s.status === 'submitted' ? t.statusSubmitted : t.statusDraft}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white [word-spacing:-0.28em]">
                          {formatDuration(totals.totalNetMinutes, '0min')}
                        </div>
                        <div className="text-[10.5px] text-emerald-700 dark:text-emerald-400 [word-spacing:-0.28em]">
                          POA {formatDuration(totals.totalPoaMinutes, '0min')}
                        </div>
                      </div>
                    </button>

                    {confirmingDelete ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          {t.cancel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(s.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[44px] px-3 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          {t.delete}
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void import('../utils/pdfExport').then((m) =>
                              m.shareTimesheetPdf(s, 'both')
                            )
                          }
                          className="min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-indigo-700 dark:text-indigo-400 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Share PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicate(s)}
                          className="min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.duplicate}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          className="min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.delete}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <table className="hidden sm:table w-full border-collapse text-left">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-3 lg:px-4">{t.weekCommencing}</th>
                  <th className="py-2.5 px-3 lg:px-4">{t.employeeName}</th>
                  <th className="py-2.5 px-3 lg:px-4">{t.vehicleReg}</th>
                  <th className="py-2.5 px-2.5 lg:px-4 text-right">{t.netHours}</th>
                  <th className="hidden md:table-cell py-2.5 px-2.5 lg:px-4 text-right">{t.dutyHours}</th>
                  <th className="py-2.5 px-2.5 lg:px-4 text-right">{t.poa}</th>
                  <th className="hidden md:table-cell py-2.5 px-2.5 lg:px-4 text-right">{t.metricMileage}</th>
                  <th className="py-2.5 px-3 lg:px-4 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filtered.map((s) => {
                  const totals = calculateWeeklyTotals(
                    s.days,
                    s.includeBreaksInTotalPoa,
                    s.mileageStart,
                    s.mileageEnd
                  );
                  return (
                    <tr
                      key={s.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        s.id === activeId ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                      }`}
                    >
                      <td className="py-2 px-3 lg:px-4">
                        <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatIsoToUKDate(s.weekCommencing)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.status === 'submitted' ? t.statusSubmitted : t.statusDraft} ·{' '}
                          {totals.workedDays} {t.daysWorked}
                        </div>
                      </td>
                      <td className="py-2 px-3 lg:px-4 text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                        {s.employeeName || '—'}
                      </td>
                      <td className="py-2 px-3 lg:px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {s.vehicleReg || '—'}
                      </td>
                      <td className="py-2 px-2.5 lg:px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap [word-spacing:-0.28em]">
                        {formatDuration(totals.totalNetMinutes, '0min')}
                      </td>
                      <td className="hidden md:table-cell py-2 px-2.5 lg:px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap [word-spacing:-0.28em]">
                        {formatDuration(totals.totalDutyMinutes, '0min')}
                      </td>
                      <td className="py-2 px-2.5 lg:px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap [word-spacing:-0.28em]">
                        {formatDuration(totals.totalPoaMinutes, '0min')}
                      </td>
                      <td className="hidden md:table-cell py-2 px-2.5 lg:px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {totals.mileageDelta !== null
                          ? `${totals.mileageDelta.toLocaleString()} ${t.miles}`
                          : '—'}
                      </td>
                      <td className="py-2 px-3 lg:px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === s.id ? (
                          <div className="inline-flex items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                onDelete(s.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 rounded bg-red-600 text-white font-semibold cursor-pointer"
                            >
                              {t.delete}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                            >
                              {t.cancel}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onSelect(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              {t.open}
                            </button>
                            <button
                              type="button"
                              title={t.exportBoth}
                              onClick={() =>
                                void import('../utils/pdfExport').then((m) => m.exportCombinedPdf(s))
                              }
                              className="p-1.5 text-slate-500 hover:text-emerald-700 cursor-pointer"
                            >
                              <FileDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title={t.duplicate}
                              onClick={() => onDuplicate(s)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title={t.delete}
                              onClick={() => setConfirmDeleteId(s.id)}
                              className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
};
