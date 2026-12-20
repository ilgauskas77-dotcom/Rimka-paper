import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Clock,
  Copy,
  Droplets,
  Eraser,
  Lock,
  Sparkles,
} from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS_ACE,
  DayEntry,
  DayKey,
  DriverProfile,
  FIELD_LIMITS,
  WeeklyTimesheet,
  createEmptyDay,
} from '../types/timesheet';
import {tapHaptic} from '../utils/haptics';
import {
  applyDayDefaultsOnEdit,
  applyDayMonthInputEdit,
  applyDurationInputEdit,
  applyTimeInputEdit,
  calculateDutyMinutes,
  calculateNetMinutes,
  calculateWeeklyTotals,
  formatDuration,
  formatIsoToUKDate,
  getCurrentTimeHHMM,
  getDayDateDDMM,
  getPreviousDayKey,
  getTodayDDMM,
  normalizeDayMonthInput,
  normalizeDurationInput,
  normalizeTimeInput,
  parseDurationToMinutes,
  parseTimeToMinutes,
} from '../utils/time';
import {CheckTarget} from '../utils/validation';
import {SignaturePad} from './SignaturePad';

const FRIDGE_PRESETS = ['-18', '+1', '+4'] as const;
const BREAK_PRESETS = ['0min', '15min', '30min', '45min', '1h'] as const;
const POA_PRESETS = ['30min', '1h', '2h'] as const;

interface MobileDayCardViewProps {
  sheet: WeeklyTimesheet;
  profile: DriverProfile;
  selectedDay: DayKey;
  onSelectDay: (dayKey: DayKey) => void;
  previousMileageEnd: {mileageEnd: string; weekCommencing: string} | null;
  recentRoutes?: string[];
  focusRequest: {target: CheckTarget; nonce: number} | null;
  onChange: (next: WeeklyTimesheet, fieldKey?: string) => void;
  onDuplicate: () => void;
  onDayCleared?: (dayLabel: string) => void;
}

export const MobileDayCardView: React.FC<MobileDayCardViewProps> = ({
  sheet,
  profile,
  selectedDay,
  onSelectDay,
  previousMileageEnd,
  recentRoutes = [],
  focusRequest,
  onChange,
  onDuplicate,
  onDayCleared,
}) => {
  const [openExtras, setOpenExtras] = useState<'week' | 'sign' | null>(null);
  const [confirmClearDay, setConfirmClearDay] = useState(false);
  const isLocked = sheet.status === 'submitted';

  const swipeStartRef = useRef<{x: number; y: number} | null>(null);
  const employeeNameRef = useRef<HTMLInputElement | null>(null);
  const vehicleRegRef = useRef<HTMLInputElement | null>(null);
  const mileageStartRef = useRef<HTMLInputElement | null>(null);
  const mileageEndRef = useRef<HTMLInputElement | null>(null);
  const startTimeRef = useRef<HTMLInputElement | null>(null);
  const breakTimeRef = useRef<HTMLInputElement | null>(null);
  const finishTimeRef = useRef<HTMLInputElement | null>(null);
  const signatureSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setConfirmClearDay(false);
  }, [selectedDay, sheet.id]);

  useEffect(() => {
    if (!focusRequest) return;
    const {target} = focusRequest;
    if (target.kind === 'day') {
      onSelectDay(target.dayKey);
      const timer = window.setTimeout(() => {
        const el = target.field === 'startTime' ? startTimeRef.current : finishTimeRef.current;
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
        el?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    if (target.kind === 'signature') {
      setOpenExtras('sign');
      const timer = window.setTimeout(() => {
        signatureSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 60);
      return () => window.clearTimeout(timer);
    }
    setOpenExtras('week');
    const timer = window.setTimeout(() => {
      const refMap = {
        employeeName: employeeNameRef,
        vehicleReg: vehicleRegRef,
        mileageStart: mileageStartRef,
        mileageEnd: mileageEndRef,
      };
      const el = refMap[target.field].current;
      el?.scrollIntoView({behavior: 'smooth', block: 'center'});
      el?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusRequest, onSelectDay]);

  const day = sheet.days[selectedDay];
  const prevDayKey = getPreviousDayKey(selectedDay);
  const netMinutes = useMemo(() => calculateNetMinutes(day), [day]);
  const dutyMinutes = useMemo(() => calculateDutyMinutes(day), [day]);
  const breakMinutes = useMemo(() => parseDurationToMinutes(day.breakTaken) ?? 0, [day.breakTaken]);
  const totals = useMemo(
    () =>
      calculateWeeklyTotals(
        sheet.days,
        sheet.includeBreaksInTotalPoa,
        sheet.mileageStart,
        sheet.mileageEnd
      ),
    [sheet.days, sheet.includeBreaksInTotalPoa, sheet.mileageStart, sheet.mileageEnd]
  );

  const hgvReminder = useMemo(() => {
    if (dutyMinutes === null) return null;
    if (dutyMinutes > 900) return 'Check times: duty exceeds 15h';
    if (dutyMinutes >= 540 && breakMinutes < 45) {
      return 'HGV reminder: 45m break recommended for 9h+ duty';
    }
    if (dutyMinutes >= 360 && breakMinutes === 0) {
      return 'HGV reminder: add break (30m min for 6h+ duty)';
    }
    return null;
  }, [dutyMinutes, breakMinutes]);

  const commit = (next: WeeklyTimesheet, fieldKey?: string) => {
    const nextTotals = calculateWeeklyTotals(
      next.days,
      next.includeBreaksInTotalPoa,
      next.mileageStart,
      next.mileageEnd
    );
    onChange(
      {
        ...next,
        totalNetMinutes: nextTotals.totalNetMinutes,
        totalDutyMinutes: nextTotals.totalDutyMinutes,
        totalPoaMinutes: nextTotals.totalPoaMinutes,
      },
      fieldKey
    );
  };

  const updateField = <K extends keyof WeeklyTimesheet>(
    field: K,
    value: WeeklyTimesheet[K],
    discrete = false
  ) => {
    if (isLocked) return;
    commit({...sheet, [field]: value}, discrete ? `discrete:${String(field)}` : `field:${String(field)}`);
  };

  const updateDay = (patch: Partial<DayEntry>, discreteKey?: string) => {
    if (isLocked) return;
    const synced: Partial<DayEntry> = {...patch};
    if (patch.nightOutAce !== undefined && patch.nightOutBaarda === undefined) {
      synced.nightOutBaarda =
        patch.nightOutAce === 'YES' ? 'Y' : patch.nightOutAce === 'NO' ? 'N' : '';
    } else if (patch.nightOutBaarda !== undefined && patch.nightOutAce === undefined) {
      synced.nightOutAce =
        patch.nightOutBaarda === 'Y' ? 'YES' : patch.nightOutBaarda === 'N' ? 'NO' : '';
    }
    const enriched = applyDayDefaultsOnEdit(day, synced, profile);
    commit(
      {
        ...sheet,
        days: {
          ...sheet.days,
          [selectedDay]: {...day, ...enriched},
        },
      },
      discreteKey ? `discrete:${selectedDay}.${discreteKey}` : `day:${selectedDay}.${Object.keys(patch)[0] ?? 'edit'}`
    );
  };

  const stampNow = (field: 'startTime' | 'finishTime') => {
    tapHaptic();
    const raw = getCurrentTimeHHMM();
    const formatted = normalizeTimeInput(raw) || raw;
    updateDay({[field]: formatted}, field);
  };

  const nudgeTime = (field: 'startTime' | 'finishTime', deltaMin: number) => {
    if (isLocked) return;
    tapHaptic(8);
    const normalized = normalizeTimeInput(day[field]) || getCurrentTimeHHMM();
    const baseMin = parseTimeToMinutes(normalized) ?? 0;
    const wrapped = (baseMin + deltaMin + 1440) % 1440;
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    updateDay({[field]: `${h}:${String(m).padStart(2, '0')}`}, field);
  };

  const copyPrevDay = () => {
    if (!prevDayKey || isLocked) return;
    const src = sheet.days[prevDayKey];
    updateDay(
      {
        startTime: src.startTime,
        breakTaken: src.breakTaken,
        finishTime: src.finishTime,
        customerName: src.customerName,
        poa: src.poa,
        nightOutAce: src.nightOutAce,
        nightOutBaarda: src.nightOutBaarda,
      },
      'copyPrev'
    );
  };

  const clearSelectedDay = () => {
    if (isLocked) return;
    const keptDate = day.date || getDayDateDDMM(sheet.weekCommencing, selectedDay);
    commit(
      {
        ...sheet,
        days: {
          ...sheet.days,
          [selectedDay]: createEmptyDay(keptDate),
        },
      },
      `discrete:clearDay_${selectedDay}`
    );
    setConfirmClearDay(false);
    onDayCleared?.(DAY_LABELS_ACE[selectedDay]);
  };

  const handleCardTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, canvas, button')) {
      swipeStartRef.current = null;
      return;
    }
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = {x: e.touches[0].clientX, y: e.touches[0].clientY};
  };

  const handleCardTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (!swipeStartRef.current || e.changedTouches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const idx = DAY_KEYS.indexOf(selectedDay);
    if (dx < 0 && idx < DAY_KEYS.length - 1) {
      onSelectDay(DAY_KEYS[idx + 1]);
    } else if (dx > 0 && idx > 0) {
      onSelectDay(DAY_KEYS[idx - 1]);
    }
  };

  const inputCls =
    'w-full min-h-[44px] bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 disabled:opacity-60';

  const hasSignature = Boolean(sheet.signatureDataUrl?.startsWith('data:image/png;base64,'));
  const missingWeekItems = [
    !sheet.employeeName.trim() ? 'name' : null,
    !sheet.vehicleReg.trim() ? 'reg' : null,
    !sheet.mileageStart.trim() || !sheet.mileageEnd.trim() ? 'miles' : null,
  ].filter(Boolean) as string[];
  const suggestedRoutes = recentRoutes
    .filter((r) => r.trim() && r.trim().toLowerCase() !== day.route.trim().toLowerCase())
    .slice(0, 5);

  return (
    <div className="h-full overflow-y-auto sheet-scroll pb-24 space-y-3">
      {isLocked && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/80 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-950 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>This week is locked. Duplicate as a draft to edit.</span>
          </div>
          <button
            type="button"
            onClick={onDuplicate}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg bg-amber-900 text-white hover:bg-amber-800 dark:bg-amber-700 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>
        </div>
      )}

      {/* Horizontal Sun–Sat Day Selector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2">
        <div className="grid grid-cols-7 gap-1">
          {DAY_KEYS.map((key) => {
            const entry = sheet.days[key];
            const active = key === selectedDay;
            const hasTimes = Boolean(entry.startTime.trim() && entry.finishTime.trim());
            const hasPartial = Boolean(entry.startTime.trim() || entry.finishTime.trim());
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectDay(key)}
                className={`min-h-[54px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="text-[11px] font-bold leading-none">{DAY_LABELS_ACE[key]}</span>
                <span
                  className={`text-[10px] font-mono tabular-nums leading-none ${
                    active ? 'text-white/80' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {entry.date || '—'}
                </span>
                <span
                  className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                    hasTimes
                      ? active
                        ? 'bg-emerald-300'
                        : 'bg-emerald-600 dark:bg-emerald-400'
                      : hasPartial
                        ? active
                          ? 'bg-amber-300'
                          : 'bg-amber-500'
                        : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <section
          onTouchStart={handleCardTouchStart}
          onTouchEnd={handleCardTouchEnd}
          className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                {DAY_LABELS_ACE[selectedDay]}{' '}
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 font-medium text-sm">
                  {day.date || getDayDateDDMM(sheet.weekCommencing, selectedDay)}
                </span>
              </h2>
              <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                Net:{' '}
                <span className="font-bold text-slate-900 dark:text-white">
                  {netMinutes !== null ? formatDuration(netMinutes) : '—'}
                </span>
                {' · '}Duty:{' '}
                <span className="font-semibold">
                  {dutyMinutes !== null ? formatDuration(dutyMinutes) : '—'}
                </span>
              </div>
            </div>

            {!isLocked && (
              <div className="flex items-center gap-1.5">
                {confirmClearDay ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmClearDay(false)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={clearSelectedDay}
                      className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
                    >
                      Clear {DAY_LABELS_ACE[selectedDay]}
                    </button>
                  </>
                ) : (
                  <>
                    {prevDayKey && (
                      <button
                        type="button"
                        onClick={copyPrevDay}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>Copy {DAY_LABELS_ACE[prevDayKey]}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmClearDay(true)}
                      aria-label="Clear day"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:border-red-300 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Eraser className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Shift Times */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Start Time
                  </label>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => stampNow('startTime')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Now</span>
                    </button>
                  )}
                </div>
                <input
                  ref={startTimeRef}
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="next"
                  disabled={isLocked}
                  maxLength={FIELD_LIMITS.timeStr}
                  value={day.startTime}
                  placeholder="5:30"
                  onChange={(e) => {
                    const prevDigits = day.startTime.replace(/\D/g, '');
                    const formatted = applyTimeInputEdit(day.startTime, e.target.value);
                    const nextDigits = formatted.replace(/\D/g, '');
                    updateDay({startTime: formatted});
                    if (nextDigits.length === 4 && prevDigits.length < 4) {
                      window.setTimeout(() => {
                        if (!day.breakTaken.trim()) {
                          breakTimeRef.current?.focus();
                        } else {
                          finishTimeRef.current?.focus();
                        }
                      }, 0);
                    }
                  }}
                  onBlur={() => {
                    const norm = normalizeTimeInput(day.startTime);
                    if (norm !== day.startTime) updateDay({startTime: norm});
                  }}
                  className={`${inputCls} font-mono tabular-nums text-base`}
                />
                {!isLocked && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => nudgeTime('startTime', -15)}
                      className="min-h-[30px] flex-1 rounded-lg text-[11px] font-mono font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      -15m
                    </button>
                    <button
                      type="button"
                      onClick={() => nudgeTime('startTime', 15)}
                      className="min-h-[30px] flex-1 rounded-lg text-[11px] font-mono font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      +15m
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Break Taken
                </label>
                <input
                  ref={breakTimeRef}
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="next"
                  disabled={isLocked}
                  maxLength={FIELD_LIMITS.timeStr}
                  value={day.breakTaken}
                  placeholder="45min"
                  onChange={(e) =>
                    updateDay({breakTaken: applyDurationInputEdit(day.breakTaken, e.target.value)})
                  }
                  onBlur={() => {
                    const norm = normalizeDurationInput(day.breakTaken);
                    if (norm !== day.breakTaken) updateDay({breakTaken: norm});
                  }}
                  className={`${inputCls} font-mono tabular-nums text-base`}
                />
                {!isLocked && (
                  <div className="flex flex-wrap items-center gap-1">
                    {BREAK_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          tapHaptic(8);
                          updateDay({breakTaken: preset}, 'breakTaken');
                        }}
                        className={`min-h-[30px] px-2 rounded-lg text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                          day.breakTaken === preset
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset === '0min' ? '0' : preset.replace('min', 'm')}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Finish Time
                  </label>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => stampNow('finishTime')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      <Clock className="w-3 h-3" />
                      <span>Now</span>
                    </button>
                  )}
                </div>
                <input
                  ref={finishTimeRef}
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="done"
                  disabled={isLocked}
                  maxLength={FIELD_LIMITS.timeStr}
                  value={day.finishTime}
                  placeholder="17:30"
                  onChange={(e) => {
                    const prevDigits = day.finishTime.replace(/\D/g, '');
                    const formatted = applyTimeInputEdit(day.finishTime, e.target.value);
                    const nextDigits = formatted.replace(/\D/g, '');
                    updateDay({finishTime: formatted});
                    if (nextDigits.length === 4 && prevDigits.length < 4) {
                      window.setTimeout(() => {
                        finishTimeRef.current?.blur();
                      }, 0);
                    }
                  }}
                  onBlur={() => {
                    const norm = normalizeTimeInput(day.finishTime);
                    if (norm !== day.finishTime) updateDay({finishTime: norm});
                  }}
                  className={`${inputCls} font-mono tabular-nums text-base`}
                />
                {!isLocked && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => nudgeTime('finishTime', -15)}
                      className="min-h-[30px] flex-1 rounded-lg text-[11px] font-mono font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      -15m
                    </button>
                    <button
                      type="button"
                      onClick={() => nudgeTime('finishTime', 15)}
                      className="min-h-[30px] flex-1 rounded-lg text-[11px] font-mono font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      +15m
                    </button>
                  </div>
                )}
              </div>
            </div>

            {hgvReminder && (
              <div
                role="note"
                className="flex items-center gap-2 rounded-xl border border-amber-300/80 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11.5px] font-medium text-amber-900 dark:text-amber-300"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{hgvReminder}</span>
              </div>
            )}
          </div>

          {/* Route + Recent Route Suggestions */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Route (start / finish, reloads, rejections)
            </label>
            <textarea
              rows={2}
              enterKeyHint="next"
              disabled={isLocked}
              maxLength={FIELD_LIMITS.route}
              value={day.route}
              placeholder="YARD - ..."
              onChange={(e) => updateDay({route: e.target.value})}
              className={`${inputCls} resize-none`}
            />
            {!isLocked && suggestedRoutes.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto sheet-scroll pb-0.5">
                <span className="text-[10.5px] font-medium text-slate-400 shrink-0">Recent:</span>
                {suggestedRoutes.map((route) => (
                  <button
                    key={route}
                    type="button"
                    onClick={() => updateDay({route}, 'route')}
                    className="min-h-[30px] max-w-[200px] truncate px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {route}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Fridge Temps with Quick Presets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Fridge Front (°C)
                </label>
                {!isLocked && (
                  <div className="flex items-center gap-1">
                    {FRIDGE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          tapHaptic(8);
                          updateDay({fridgeFront: preset}, 'fridgeFront');
                        }}
                        className={`min-h-[30px] px-2 rounded-lg text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                          day.fridgeFront === preset
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset}°
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                type="text"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.fridge}
                value={day.fridgeFront}
                placeholder="+1"
                onChange={(e) => updateDay({fridgeFront: e.target.value})}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Fridge Rear (°C)
                </label>
                {!isLocked && (
                  <div className="flex items-center gap-1">
                    {FRIDGE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          tapHaptic(8);
                          updateDay({fridgeRear: preset}, 'fridgeRear');
                        }}
                        className={`min-h-[30px] px-2 rounded-lg text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                          day.fridgeRear === preset
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset}°
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                type="text"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.fridge}
                value={day.fridgeRear}
                placeholder="+1"
                onChange={(e) => updateDay({fridgeRear: e.target.value})}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          {/* Toggles: Night Out & Load Secure */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Night Out
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['YES', 'NO'] as const).map((val) => {
                  const active = day.nightOutAce === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        tapHaptic(8);
                        updateDay({nightOutAce: active ? '' : val}, 'nightOutAce');
                      }}
                      className={`min-h-[44px] rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? val === 'YES'
                            ? 'border-emerald-600 bg-emerald-700 text-white'
                            : 'border-slate-700 bg-slate-800 text-white dark:bg-slate-700'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Load Secure
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['Y', 'YES'],
                    ['N', 'NO'],
                  ] as const
                ).map(([val, label]) => {
                  const active = day.loadSecure === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        tapHaptic(8);
                        updateDay({loadSecure: active ? '' : val}, 'loadSecure');
                      }}
                      className={`min-h-[44px] rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? val === 'Y'
                            ? 'border-emerald-600 bg-emerald-700 text-white'
                            : 'border-amber-600 bg-amber-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Date, POA, Customer */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date (DD/MM)
              </label>
              <input
                type="text"
                inputMode="numeric"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.dayDate}
                value={day.date}
                placeholder="DD/MM"
                onChange={(e) =>
                  updateDay({date: applyDayMonthInputEdit(day.date, e.target.value)})
                }
                onBlur={() => {
                  const norm = normalizeDayMonthInput(day.date);
                  if (norm !== day.date) updateDay({date: norm});
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  POA
                </label>
                {!isLocked && (
                  <div className="flex items-center gap-1">
                    {POA_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          tapHaptic(8);
                          updateDay({poa: preset}, 'poa');
                        }}
                        className={`min-h-[28px] px-1.5 rounded-lg text-[10.5px] font-mono font-semibold border transition-colors cursor-pointer ${
                          day.poa === preset
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset.replace('min', 'm')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                type="text"
                inputMode="numeric"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.timeStr}
                value={day.poa}
                placeholder="1h 30min"
                onChange={(e) => updateDay({poa: applyDurationInputEdit(day.poa, e.target.value)})}
                onBlur={() => {
                  const norm = normalizeDurationInput(day.poa);
                  if (norm !== day.poa) updateDay({poa: norm});
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.customerName}
                value={day.customerName}
                placeholder="BAARDA"
                onChange={(e) => updateDay({customerName: e.target.value})}
                className={inputCls}
              />
            </div>
          </div>

          {/* Fuel, Expenses, Customer Signature, Comments */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Fuel / AdBlue
              </label>
              <input
                type="text"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.fuelAdblue}
                value={day.fuelAdblue}
                placeholder="Litres / receipts"
                onChange={(e) => updateDay({fuelAdblue: e.target.value})}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Expenses (Ace &amp; Baarda)
              </label>
              <input
                type="text"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.expenses}
                value={day.customerExpenses || day.baardaExpenses}
                placeholder="£ parking, tolls..."
                onChange={(e) =>
                  updateDay({customerExpenses: e.target.value, baardaExpenses: e.target.value})
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Customer Signature (Name)
              </label>
              <input
                type="text"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.customerSignature}
                value={day.customerSignature}
                placeholder="Signed by"
                onChange={(e) => updateDay({customerSignature: e.target.value})}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Other Comments
              </label>
              <input
                type="text"
                enterKeyHint="done"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.otherComments}
                value={day.otherComments}
                placeholder="Notes for this day"
                onChange={(e) => updateDay({otherComments: e.target.value})}
                className={inputCls}
              />
            </div>
          </div>
        </section>

        {/* Secondary Weekly Details & Signature */}
        <div className="lg:col-span-4 space-y-3">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenExtras((cur) => (cur === 'week' ? null : 'week'))}
              aria-expanded={openExtras === 'week'}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-1.5">
                  <span>Driver, Mileage &amp; Washes</span>
                  {missingWeekItems.length > 0 && (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                </div>
                <div
                  className={`text-xs truncate mt-0.5 ${
                    missingWeekItems.length > 0
                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                      : 'text-slate-500 dark:text-slate-400 font-mono tabular-nums'
                  }`}
                >
                  {missingWeekItems.length > 0
                    ? `Missing: ${missingWeekItems.join(', ')}`
                    : `${sheet.vehicleReg}${
                        totals.mileageDelta !== null
                          ? ` · ${totals.mileageDelta.toLocaleString()} mi`
                          : ''
                      }`}
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  openExtras === 'week' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openExtras === 'week' && (
              <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Driver Name
                    </label>
                    <input
                      ref={employeeNameRef}
                      type="text"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.employeeName}
                      value={sheet.employeeName}
                      placeholder="Enter driver name"
                      onChange={(e) => updateField('employeeName', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Vehicle Reg
                    </label>
                    <input
                      ref={vehicleRegRef}
                      type="text"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.vehicleReg}
                      value={sheet.vehicleReg}
                      placeholder="AB24 CDE"
                      onChange={(e) => updateField('vehicleReg', e.target.value.toUpperCase())}
                      className={`${inputCls} font-mono uppercase`}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Mileage Start
                      </label>
                      <input
                        ref={mileageStartRef}
                        type="text"
                        inputMode="numeric"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.mileage}
                        value={sheet.mileageStart}
                        placeholder="Start"
                        onChange={(e) => updateField('mileageStart', e.target.value)}
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Mileage End
                      </label>
                      <input
                        ref={mileageEndRef}
                        type="text"
                        inputMode="numeric"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.mileage}
                        value={sheet.mileageEnd}
                        placeholder="End"
                        onChange={(e) => updateField('mileageEnd', e.target.value)}
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                    </div>
                  </div>

                  {!isLocked && previousMileageEnd && !sheet.mileageStart.trim() && (
                    <button
                      type="button"
                      onClick={() => updateField('mileageStart', previousMileageEnd.mileageEnd, true)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        <span>Use prev end ({previousMileageEnd.mileageEnd})</span>
                      </span>
                      <span className="font-mono text-[10.5px] opacity-80">
                        {formatIsoToUKDate(previousMileageEnd.weekCommencing).slice(0, 5)}
                      </span>
                    </button>
                  )}

                  {totals.mileageDelta !== null && (
                    <div className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                      Weekly Miles: {totals.mileageDelta.toLocaleString()} mi
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Wash Dates (DD/MM)</span>
                  </div>
                  {(
                    [
                      ['truckWashDate', 'Truck Wash'],
                      ['trailerWashDate', 'Trailer Wash'],
                      ['trailerWashInternalDate', 'Trailer Internal'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field} className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 dark:text-slate-400 w-28 shrink-0">
                        {label}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.washDate}
                        value={sheet[field]}
                        placeholder="DD/MM"
                        onChange={(e) =>
                          updateField(field, applyDayMonthInputEdit(sheet[field], e.target.value))
                        }
                        onBlur={() => {
                          const norm = normalizeDayMonthInput(sheet[field]);
                          if (norm !== sheet[field]) updateField(field, norm);
                        }}
                        className={`${inputCls} min-h-[40px] py-1.5 font-mono tabular-nums flex-1 min-w-0`}
                      />
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={() => updateField(field, getTodayDDMM(), true)}
                          className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          Today
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Additional Notes
                  </label>
                  <textarea
                    rows={2}
                    disabled={isLocked}
                    maxLength={FIELD_LIMITS.additionalNotes}
                    value={sheet.additionalNotes}
                    placeholder="Defects, reloads, or additional notes..."
                    onChange={(e) => updateField('additionalNotes', e.target.value)}
                    className={`${inputCls} resize-none`}
                  />
                </div>
              </div>
            )}
          </section>

          <section
            ref={signatureSectionRef}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setOpenExtras((cur) => (cur === 'sign' ? null : 'sign'))}
              aria-expanded={openExtras === 'sign'}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-1.5">
                  <span>Driver Signature</span>
                  {!hasSignature && (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                </div>
                <div
                  className={`text-xs mt-0.5 ${
                    hasSignature
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-amber-700 dark:text-amber-400 font-medium'
                  }`}
                >
                  {hasSignature ? 'Signed on this week' : 'Not signed yet — tap to sign'}
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  openExtras === 'sign' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openExtras === 'sign' && (
              <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                {!isLocked && !hasSignature && profile.signatureDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateField('signatureDataUrl', profile.signatureDataUrl || '', true)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Use Saved Default Signature</span>
                  </button>
                )}
                <SignaturePad
                  label="Sign directly below"
                  size="md"
                  disabled={isLocked}
                  value={sheet.signatureDataUrl || ''}
                  onChange={(dataUrl) => updateField('signatureDataUrl', dataUrl, true)}
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
