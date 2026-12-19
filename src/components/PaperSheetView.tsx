import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lock,
  Maximize2,
  Minimize2,
  PenLine,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS_ACE,
  DAY_LABELS_BAARDA,
  DayEntry,
  DayKey,
  DriverProfile,
  FIELD_LIMITS,
  WeeklyTimesheet,
  createEmptyDay,
} from '../types/timesheet';
import {
  addDaysToISO,
  applyDayDefaultsOnEdit,
  applyDayMonthInputEdit,
  applyDurationInputEdit,
  applyTimeInputEdit,
  calculateDutyMinutes,
  calculateNetMinutes,
  calculateWeeklyTotals,
  formatDuration,
  formatIsoToUKDate,
  getDayDateDDMM,
  getTodayDDMM,
  normalizeDayMonthInput,
  normalizeDurationInput,
  normalizeTimeInput,
  snapToSundayISO,
} from '../utils/time';
import {resetViewportView} from '../utils/viewport';
import {SignatureModal} from './SignaturePad';

export type PaperFormView = 'ace' | 'baarda' | 'both';
export type ZoomMode = 'fit' | 'actual';

type FillableDayField =
  | 'startTime'
  | 'breakTaken'
  | 'finishTime'
  | 'customerExpenses'
  | 'customerName'
  | 'customerSignature'
  | 'otherComments'
  | 'poa'
  | 'route'
  | 'fridgeFront'
  | 'fridgeRear'
  | 'fuelAdblue'
  | 'baardaExpenses';

const isClockFillField = (field: FillableDayField): boolean =>
  field === 'startTime' || field === 'finishTime';

const isDurationFillField = (field: FillableDayField): boolean =>
  field === 'breakTaken' || field === 'poa';

const SHEET_W = 1122;

interface PaperSheetViewProps {
  sheet: WeeklyTimesheet;
  profile: DriverProfile;
  formView: PaperFormView;
  zoomMode: ZoomMode;
  pinchZoom: number;
  onZoomModeChange: (next: ZoomMode) => void;
  onPinchZoomChange: (next: number) => void;
  onFitScaleChange?: (scale: number) => void;
  onZoomStep: (delta: number) => void;
  onChange: (next: WeeklyTimesheet, fieldKey?: string) => void;
  onDuplicate: () => void;
  onSaveDefaultSignature: (dataUrl: string) => void;
  isFullscreen: boolean;
  onFullscreenChange: (next: boolean) => void;
  previousMileageEnd?: {mileageEnd: string; weekCommencing: string} | null;
  canUndo?: boolean;
  onUndo?: () => void;
}

export const PaperSheetView: React.FC<PaperSheetViewProps> = ({
  sheet,
  profile,
  formView,
  zoomMode,
  pinchZoom,
  onZoomModeChange,
  onPinchZoomChange,
  onFitScaleChange,
  onZoomStep,
  onChange,
  onDuplicate,
  onSaveDefaultSignature,
  isFullscreen,
  onFullscreenChange,
  previousMileageEnd = null,
  canUndo = false,
  onUndo,
}) => {
  const [fitScale, setFitScale] = useState<number>(1);
  const [contentHeight, setContentHeight] = useState<number>(793);
  const [signOpen, setSignOpen] = useState(false);
  const [focusedCell, setFocusedCell] = useState<{
    form: 'ace' | 'baarda';
    dayIdx: number;
    field: FillableDayField;
  } | null>(null);
  const [dragFill, setDragFill] = useState<{
    form: 'ace' | 'baarda';
    field: FillableDayField;
    sourceIdx: number;
    targetIdx: number;
    value: string;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const nativeFsActiveRef = useRef(false);
  const pinchStateRef = useRef<{startDist: number; startZoom: number} | null>(null);
  const tapCandidateRef = useRef<{x: number; y: number; time: number; moved: boolean} | null>(null);
  const lastTapRef = useRef<{x: number; y: number; time: number} | null>(null);
  const lastDoubleTapHandledAtRef = useRef(0);
  const pinchZoomRef = useRef(1);
  pinchZoomRef.current = pinchZoom;
  const dragFillRef = useRef<typeof dragFill>(null);
  dragFillRef.current = dragFill;
  const aceRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const baardaRowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const latestSheetRef = useRef(sheet);
  latestSheetRef.current = sheet;
  const latestProfileRef = useRef(profile);
  latestProfileRef.current = profile;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const isLocked = sheet.status === 'submitted';

  const resetStageScroll = () => {
    if (stageRef.current) {
      stageRef.current.scrollTop = 0;
      stageRef.current.scrollLeft = 0;
    }
  };

  const getTouchDistance = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

  const toggleDoubleTapZoom = (clientX: number, clientY: number, targetEl: HTMLElement | null) => {
    const isZoomedIn = zoomMode === 'actual' || pinchZoomRef.current > 1.05;
    if (isZoomedIn) {
      if (targetEl?.closest('input, textarea, select')) return;
      onZoomModeChange('fit');
      onPinchZoomChange(1);
      resetStageScroll();
      resetViewportView({blur: true});
      return;
    }

    const stageEl = stageRef.current;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const curScale = Math.min(2, (zoomMode === 'fit' ? fitScale : 1) * pinchZoomRef.current) || 1;
    const sheetX = (stageEl.scrollLeft + (clientX - rect.left)) / curScale;
    const sheetY = (stageEl.scrollTop + (clientY - rect.top)) / curScale;

    onZoomModeChange('actual');
    onPinchZoomChange(1);
    resetViewportView({blur: false, resetInnerScroll: false});
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = stageRef.current;
        if (!el) return;
        const nextRect = el.getBoundingClientRect();
        el.scrollLeft = Math.max(0, sheetX - nextRect.width * 0.45);
        el.scrollTop = Math.max(0, sheetY - nextRect.height * 0.4);
      });
    });
  };

  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const targetEl = e.target instanceof HTMLElement ? e.target : null;
    if (dragFillRef.current || targetEl?.closest('[data-drag-fill-handle="true"]')) {
      tapCandidateRef.current = null;
      return;
    }
    if (e.touches.length === 2) {
      tapCandidateRef.current = null;
      pinchStateRef.current = {
        startDist: getTouchDistance(e.touches[0], e.touches[1]),
        startZoom: pinchZoomRef.current,
      };
    } else if (e.touches.length === 1) {
      tapCandidateRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        time: Date.now(),
        moved: false,
      };
    }
  };

  const handleStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (dragFillRef.current) return;
    if (e.touches.length === 2 && pinchStateRef.current) {
      e.preventDefault();
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (pinchStateRef.current.startDist > 10) {
        const maxPinch = zoomMode === 'fit' ? 3 : 2;
        const next = Math.max(
          1,
          Math.min(maxPinch, pinchStateRef.current.startZoom * (dist / pinchStateRef.current.startDist))
        );
        onPinchZoomChange(Math.round(next * 100) / 100);
      }
    } else if (e.touches.length === 1 && tapCandidateRef.current) {
      const dist = Math.hypot(
        e.touches[0].clientX - tapCandidateRef.current.x,
        e.touches[0].clientY - tapCandidateRef.current.y
      );
      if (dist > 14) tapCandidateRef.current.moved = true;
    }
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (dragFillRef.current) {
      tapCandidateRef.current = null;
      return;
    }
    if (e.touches.length < 2) {
      pinchStateRef.current = null;
      if (pinchZoomRef.current < 1.06) onPinchZoomChange(1);
    }

    if (e.touches.length === 0 && tapCandidateRef.current) {
      const candidate = tapCandidateRef.current;
      tapCandidateRef.current = null;
      if (candidate.moved) {
        lastTapRef.current = null;
        return;
      }
      const targetEl = e.target instanceof HTMLElement ? e.target : null;
      if (targetEl?.closest('button, a')) {
        lastTapRef.current = null;
        return;
      }
      const now = Date.now();
      const prev = lastTapRef.current;
      if (
        prev &&
        now - prev.time < 320 &&
        Math.hypot(candidate.x - prev.x, candidate.y - prev.y) < 36
      ) {
        lastTapRef.current = null;
        lastDoubleTapHandledAtRef.current = now;
        toggleDoubleTapZoom(candidate.x, candidate.y, targetEl);
      } else {
        lastTapRef.current = {x: candidate.x, y: candidate.y, time: now};
      }
    }
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - lastDoubleTapHandledAtRef.current < 500) return;
    const targetEl = e.target instanceof HTMLElement ? e.target : null;
    if (targetEl?.closest('button, a, [data-drag-fill-handle="true"]')) return;
    toggleDoubleTapZoom(e.clientX, e.clientY, targetEl);
  };

  const handleContentKeyDownCapture = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.nativeEvent.isComposing) return;
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.type === 'date') return;

    const container = contentRef.current;
    if (!container) return;
    const focusables = Array.from(
      container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        'input:not([disabled]):not([type="hidden"]):not([type="date"]), textarea:not([disabled])'
      )
    ).filter((el) => el.offsetParent !== null);

    const idx = focusables.indexOf(target);
    if (idx === -1) return;

    e.preventDefault();
    const nextEl = focusables[idx + 1];
    if (nextEl) {
      nextEl.focus();
      requestAnimationFrame(() => {
        nextEl.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'smooth'});
      });
    } else {
      target.blur();
    }
  };

  const handleSelectZoomMode = (next: ZoomMode) => {
    onZoomModeChange(next);
    onPinchZoomChange(1);
    if (next === 'fit') {
      resetStageScroll();
      resetViewportView({blur: true});
    } else {
      resetViewportView({blur: true, resetInnerScroll: false});
    }
  };

  const openSignatureModal = () => {
    if (isLocked) return;
    onZoomModeChange('fit');
    onPinchZoomChange(1);
    resetStageScroll();
    resetViewportView({blur: true});
    setSignOpen(true);
  };

  const closeSignatureModal = () => {
    setSignOpen(false);
    onZoomModeChange('fit');
    onPinchZoomChange(1);
    resetStageScroll();
    resetViewportView({blur: true});
  };

  const exitFullscreen = () => {
    onZoomModeChange('fit');
    onPinchZoomChange(1);
    onFullscreenChange(false);
    resetStageScroll();
    resetViewportView({blur: true});
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    nativeFsActiveRef.current = false;
  };

  useEffect(() => {
    resetStageScroll();
  }, [sheet.id, formView]);

  useEffect(() => {
    if (zoomMode === 'fit' && pinchZoom <= 1.01) {
      resetStageScroll();
    }
  }, [zoomMode, pinchZoom]);

  useEffect(() => {
    if (isFullscreen) {
      onZoomModeChange('fit');
      onPinchZoomChange(1);
      resetStageScroll();
      resetViewportView({blur: true});
      const el = rootRef.current;
      if (el && typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
        el.requestFullscreen()
          .then(() => {
            nativeFsActiveRef.current = true;
          })
          .catch(() => {
            nativeFsActiveRef.current = false;
          });
      }
    } else if (typeof document !== 'undefined' && document.fullscreenElement && nativeFsActiveRef.current) {
      document.exitFullscreen().catch(() => {});
      nativeFsActiveRef.current = false;
    }
  }, [isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !signOpen) {
        exitFullscreen();
      }
    };
    const onFsChange = () => {
      if (nativeFsActiveRef.current && !document.fullscreenElement) {
        nativeFsActiveRef.current = false;
        onZoomModeChange('fit');
        onPinchZoomChange(1);
        onFullscreenChange(false);
        resetViewportView({blur: true});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [isFullscreen, signOpen]);

  useEffect(() => {
    const stageEl = stageRef.current;
    const contentEl = contentRef.current;
    if (!stageEl || !contentEl) return;

    const recalc = () => {
      const cs = window.getComputedStyle(stageEl);
      const padX = parseFloat(cs.paddingLeft || '0') + parseFloat(cs.paddingRight || '0');
      const innerW = Math.max(240, stageEl.clientWidth - padX - 4);
      const nextScale = Math.floor(Math.max(0.26, Math.min(1, innerW / SHEET_W)) * 1000) / 1000;
      const nextH = Math.max(793, contentEl.offsetHeight);
      setFitScale((prev) => {
        if (Math.abs(prev - nextScale) > 0.003) {
          onFitScaleChange?.(nextScale);
          return nextScale;
        }
        return prev;
      });
      setContentHeight((prev) => (Math.abs(prev - nextH) > 2 ? nextH : prev));
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(stageEl);
    ro.observe(contentEl);
    window.addEventListener('resize', recalc);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', recalc);
    };
  }, [formView, zoomMode, sheet.id, isFullscreen]);

  const baseScale = zoomMode === 'fit' ? fitScale : 1;
  const activeScale = Math.min(2, baseScale * pinchZoom);

  const totals = calculateWeeklyTotals(
    sheet.days,
    sheet.includeBreaksInTotalPoa,
    sheet.mileageStart,
    sheet.mileageEnd
  );

  const addressLines = (sheet.agencyAddress || '88 Station Lane\nFeatherstone\nWF7 5BB')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const commitSheet = (next: WeeklyTimesheet, fieldKey?: string) => {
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
    key: K,
    value: WeeklyTimesheet[K],
    discrete = false
  ) => {
    if (isLocked) return;
    if (key === 'weekCommencing' && typeof value === 'string') {
      const sundayValue = snapToSundayISO(value);
      const nextDays = {...sheet.days};
      for (const dk of DAY_KEYS) {
        nextDays[dk] = {...nextDays[dk], date: getDayDateDDMM(sundayValue, dk)};
      }
      commitSheet({...sheet, weekCommencing: sundayValue, days: nextDays}, 'discrete:weekCommencing');
      return;
    }
    commitSheet({...sheet, [key]: value}, discrete ? `discrete:${String(key)}` : String(key));
  };

  const updateDay = (dayKey: DayKey, patch: Partial<DayEntry>, discreteKey?: string) => {
    if (isLocked) return;
    const current = sheet.days[dayKey];
    const enrichedPatch = applyDayDefaultsOnEdit(current, patch, profile);
    const firstKey = Object.keys(patch)[0] || 'day';
    commitSheet(
      {
        ...sheet,
        days: {
          ...sheet.days,
          [dayKey]: {...current, ...enrichedPatch},
        },
      },
      discreteKey ? `discrete:${dayKey}.${discreteKey}` : `${dayKey}.${firstKey}`
    );
  };

  const handleTimeBlur = (
    dayKey: DayKey,
    field: 'startTime' | 'finishTime'
  ) => {
    if (isLocked) return;
    const raw = sheet.days[dayKey][field];
    if (!raw.trim()) return;
    const normalized = normalizeTimeInput(raw);
    if (normalized !== raw) {
      updateDay(dayKey, {[field]: normalized});
    }
  };

  const handleDurationBlur = (
    dayKey: DayKey,
    field: 'breakTaken' | 'poa'
  ) => {
    if (isLocked) return;
    const raw = sheet.days[dayKey][field];
    if (!raw.trim()) return;
    const normalized = normalizeDurationInput(raw);
    if (normalized !== raw) {
      updateDay(dayKey, {[field]: normalized});
    }
  };

  const cycleNightOutAce = (dayKey: DayKey) => {
    if (isLocked) return;
    const cur = sheet.days[dayKey].nightOutAce;
    const next = cur === '' ? 'YES' : cur === 'YES' ? 'NO' : '';
    updateDay(dayKey, {nightOutAce: next}, 'nightOutAce');
  };

  const isDragActive = dragFill !== null;
  useEffect(() => {
    if (!isDragActive) return;

    const updateTargetFromY = (clientY: number) => {
      const cur = dragFillRef.current;
      if (!cur) return;
      const rowRefs = cur.form === 'ace' ? aceRowRefs.current : baardaRowRefs.current;
      let nextTarget = cur.sourceIdx;
      for (let i = cur.sourceIdx + 1; i < DAY_KEYS.length; i++) {
        const rowEl = rowRefs[i];
        if (!rowEl) continue;
        const rect = rowEl.getBoundingClientRect();
        if (clientY >= rect.top + Math.min(10, rect.height * 0.22)) {
          nextTarget = i;
        }
      }
      nextTarget = Math.max(cur.sourceIdx, Math.min(DAY_KEYS.length - 1, nextTarget));
      if (nextTarget !== cur.targetIdx) {
        const updated = {...cur, targetIdx: nextTarget};
        dragFillRef.current = updated;
        setDragFill(updated);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragFillRef.current) return;
      e.preventDefault();
      updateTargetFromY(e.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!dragFillRef.current || e.touches.length === 0) return;
      e.preventDefault();
      updateTargetFromY(e.touches[0].clientY);
    };

    const finishDrag = (commit: boolean) => {
      const finalDrag = dragFillRef.current;
      dragFillRef.current = null;
      setDragFill(null);
      if (!commit || !finalDrag || finalDrag.targetIdx <= finalDrag.sourceIdx) return;

      const curSheet = latestSheetRef.current;
      if (curSheet.status === 'submitted') return;
      const curProfile = latestProfileRef.current;
      const nextDays = {...curSheet.days};
      const sourceKey = DAY_KEYS[finalDrag.sourceIdx];
      const sourceDay = nextDays[sourceKey];
      if (sourceDay[finalDrag.field] !== finalDrag.value) {
        nextDays[sourceKey] = {
          ...sourceDay,
          ...applyDayDefaultsOnEdit(sourceDay, {[finalDrag.field]: finalDrag.value}, curProfile),
        };
      }
      for (let i = finalDrag.sourceIdx + 1; i <= finalDrag.targetIdx; i++) {
        const dk = DAY_KEYS[i];
        const prevDay = nextDays[dk];
        nextDays[dk] = {
          ...prevDay,
          ...applyDayDefaultsOnEdit(prevDay, {[finalDrag.field]: finalDrag.value}, curProfile),
        };
      }
      const nextTotals = calculateWeeklyTotals(
        nextDays,
        curSheet.includeBreaksInTotalPoa,
        curSheet.mileageStart,
        curSheet.mileageEnd
      );
      onChangeRef.current(
        {
          ...curSheet,
          days: nextDays,
          totalNetMinutes: nextTotals.totalNetMinutes,
          totalDutyMinutes: nextTotals.totalDutyMinutes,
          totalPoaMinutes: nextTotals.totalPoaMinutes,
        },
        `discrete:fillDown.${finalDrag.field}`
      );
    };

    const onPointerUp = () => finishDrag(true);
    const onPointerCancel = () => finishDrag(false);

    window.addEventListener('pointermove', onPointerMove, {passive: false});
    window.addEventListener('touchmove', onTouchMove, {passive: false});
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [isDragActive]);

  const handleCellFocus = (form: 'ace' | 'baarda', dayIdx: number, field: FillableDayField) => {
    setFocusedCell({form, dayIdx, field});
  };

  const handleCellBlur = (form: 'ace' | 'baarda', dayIdx: number, field: FillableDayField) => {
    setFocusedCell((prev) =>
      prev && prev.form === form && prev.dayIdx === dayIdx && prev.field === field ? null : prev
    );
  };

  const startDragFill = (
    e: React.PointerEvent,
    form: 'ace' | 'baarda',
    dayIdx: number,
    field: FillableDayField,
    rawValue: string
  ) => {
    if (isLocked || dayIdx >= DAY_KEYS.length - 1) return;
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    e.preventDefault();
    e.stopPropagation();
    const valueToCopy = isClockFillField(field)
      ? normalizeTimeInput(trimmed)
      : isDurationFillField(field)
      ? normalizeDurationInput(trimmed)
      : rawValue;
    const initial = {
      form,
      field,
      sourceIdx: dayIdx,
      targetIdx: dayIdx,
      value: valueToCopy,
    };
    dragFillRef.current = initial;
    setDragFill(initial);
  };

  const getCellFillState = (form: 'ace' | 'baarda', dayIdx: number, field: FillableDayField) => {
    const isFocused =
      !isLocked &&
      focusedCell?.form === form &&
      focusedCell.dayIdx === dayIdx &&
      focusedCell.field === field;
    const isSource =
      dragFill?.form === form && dragFill.field === field && dragFill.sourceIdx === dayIdx;
    const isTarget =
      dragFill !== null &&
      dragFill.form === form &&
      dragFill.field === field &&
      dayIdx > dragFill.sourceIdx &&
      dayIdx <= dragFill.targetIdx;
    return {isFocused, isSource, isTarget};
  };

  const getTdClassName = (
    base: string,
    form: 'ace' | 'baarda',
    dayIdx: number,
    field: FillableDayField
  ) => {
    const {isFocused, isSource, isTarget} = getCellFillState(form, dayIdx, field);
    const overflowCls =
      isFocused || isSource ? 'relative overflow-visible z-20' : 'relative overflow-hidden';
    const highlightCls = isSource
      ? 'ring-2 ring-inset ring-emerald-600 bg-emerald-50/70'
      : isTarget
      ? 'ring-2 ring-inset ring-emerald-500/80 bg-emerald-50/90'
      : '';
    return `${base} ${overflowCls} ${highlightCls}`;
  };

  const renderFillOverlayAndHandle = (
    form: 'ace' | 'baarda',
    dayIdx: number,
    field: FillableDayField,
    rawValue: string
  ) => {
    if (isLocked) return null;
    const {isFocused, isSource, isTarget} = getCellFillState(form, dayIdx, field);
    const showHandle =
      (isFocused || isSource) && dayIdx < DAY_KEYS.length - 1 && rawValue.trim().length > 0;
    return (
      <>
        {isTarget && dragFill && (
          <div className="no-print pointer-events-none absolute inset-0 flex items-center justify-center bg-emerald-100/80 px-1 text-center text-[11px] font-semibold text-emerald-900 truncate">
            {dragFill.value}
          </div>
        )}
        {showHandle && (
          <button
            type="button"
            tabIndex={-1}
            data-drag-fill-handle="true"
            onPointerDown={(e) => startDragFill(e, form, dayIdx, field, rawValue)}
            onTouchStart={(e) => e.stopPropagation()}
            aria-label="Drag straight down to fill days below"
            title="Drag straight down to fill days below"
            className={`no-print absolute -bottom-2.5 -right-2 w-7 h-7 flex items-center justify-center touch-none select-none cursor-ns-resize z-30 transition-transform ${
              isSource ? 'scale-125' : 'hover:scale-110'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-emerald-600 text-white shadow-md ring-2 ring-white flex items-center justify-center">
              <ArrowDown className="w-2.5 h-2.5 stroke-[2.75]" />
            </span>
          </button>
        )}
      </>
    );
  };

  const cellInputCls =
    'paper-input block w-full min-w-0 max-w-full box-border bg-transparent text-[#1e3a5f] font-sans lining-nums focus:outline-none focus:bg-sky-50/90 hover:bg-sky-50/50 transition-colors disabled:cursor-default disabled:hover:bg-transparent placeholder:text-slate-300';

  const numericCellInputCls =
    'paper-input block w-full min-w-0 max-w-full box-border bg-transparent text-[#1e3a5f] font-mono lining-nums tabular-nums leading-normal focus:outline-none focus:bg-sky-50/90 hover:bg-sky-50/50 transition-colors disabled:cursor-default disabled:hover:bg-transparent placeholder:text-slate-300';

  const underlineInputCls =
    'paper-input min-w-0 box-border bg-transparent border-b border-black text-[#1e3a5f] font-sans lining-nums focus:outline-none focus:bg-sky-50/80 hover:bg-sky-50/40 transition-colors disabled:cursor-default placeholder:text-slate-300';

  const acePaperSheet = (
    <article
      style={{width: `${SHEET_W}px`}}
      className="paper-a4-page box-border min-h-[793px] overflow-hidden bg-white text-black border border-slate-400 shadow-md px-9 py-7 flex flex-col justify-between gap-4"
    >
      <div>
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-[22px] font-bold tracking-tight uppercase leading-tight">
            {sheet.agencyName || 'ACE RECRUITMENT LTD'}
          </h3>
          <h4 className="text-[20px] font-normal tracking-wide whitespace-nowrap">
            WEEKLY TIMESHEET
          </h4>
          <div className="w-40 shrink-0" />
        </div>

        <div className="mt-2 grid grid-cols-12 gap-4 items-start">
          <div className="col-span-7 space-y-3.5 pt-2">
            <label className="flex items-end gap-4">
              <span className="text-[13px] w-32 shrink-0">Employee Name</span>
              <input
                type="text"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.employeeName}
                value={sheet.employeeName}
                placeholder="Write driver name"
                onChange={(e) => updateField('employeeName', e.target.value)}
                className={`${underlineInputCls} flex-1 max-w-[300px] pb-0.5 px-2 text-[14px]`}
              />
            </label>
            <div className="flex items-end gap-4">
              <span className="text-[13px] w-32 shrink-0">Week Commencing</span>
              <div className="flex-1 max-w-[300px] min-w-0 flex items-center justify-between gap-2 border-b border-black pb-0.5 px-1">
                {!isLocked && (
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'weekCommencing',
                        addDaysToISO(snapToSundayISO(sheet.weekCommencing), -7),
                        true
                      )
                    }
                    aria-label="Previous week"
                    title="Previous week"
                    className="no-print w-6 h-6 inline-flex items-center justify-center rounded text-slate-700 hover:bg-sky-100/80 active:bg-sky-200/70 transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
                <span className="flex-1 text-center text-[#1e3a5f] font-mono lining-nums text-[13.5px] font-semibold tabular-nums whitespace-nowrap">
                  Sun {formatIsoToUKDate(snapToSundayISO(sheet.weekCommencing))}
                </span>
                {!isLocked && (
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'weekCommencing',
                        addDaysToISO(snapToSundayISO(sheet.weekCommencing), 7),
                        true
                      )
                    }
                    aria-label="Next week"
                    title="Next week"
                    className="no-print w-6 h-6 inline-flex items-center justify-center rounded text-slate-700 hover:bg-sky-100/80 active:bg-sky-200/70 transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="col-span-5 text-[11.5px] leading-[1.42] pl-4">
            {addressLines.map((line, idx) => (
              <div key={idx}>{line}</div>
            ))}
            {sheet.agencyTel && <div>tel: {sheet.agencyTel}</div>}
            {sheet.agencyFax && <div>fax: {sheet.agencyFax}</div>}
            {sheet.agencyEmail && <div>Email {sheet.agencyEmail}</div>}
          </div>
        </div>

        <table className="mt-4 w-full border-collapse table-fixed text-[11.5px]">
          <colgroup>
            <col style={{width: '5.2%'}} />
            <col style={{width: '6%'}} />
            <col style={{width: '7.6%'}} />
            <col style={{width: '6%'}} />
            <col style={{width: '8.6%'}} />
            <col style={{width: '5.2%'}} />
            <col style={{width: '5.8%'}} />
            <col style={{width: '12.6%'}} />
            <col style={{width: '11.5%'}} />
            <col style={{width: '13%'}} />
            <col style={{width: '18.5%'}} />
          </colgroup>
          <thead>
            <tr className="h-12 align-bottom">
              <th className="border border-black px-1 py-1 text-left font-normal overflow-hidden">
                Day
              </th>
              <th className="border border-black px-1 py-1 text-left font-normal overflow-hidden">
                Start Time
              </th>
              <th className="border border-black px-1 py-1 text-left font-normal overflow-hidden">
                Break<br />Taken
              </th>
              <th className="border border-black px-1 py-1 text-left font-normal overflow-hidden">
                Finish<br />Time
              </th>
              <th className="border border-black px-1 py-1 text-left font-normal overflow-hidden">
                Total Hours<br />Less Break
              </th>
              <th className="border border-black px-1 py-1 text-left font-normal overflow-hidden">
                Night Out
              </th>
              <th className="border border-black px-1 py-1 text-left font-normal overflow-hidden">
                Customer<br />Expenses
              </th>
              <th className="border border-black px-1 py-1 text-center font-normal overflow-hidden">
                Customer name
              </th>
              <th className="border border-black px-1 py-1 text-center font-normal overflow-hidden">
                Customer Signature
              </th>
              <th className="border border-black px-1 py-1 text-center font-normal overflow-hidden">
                Other Comments
              </th>
              <th className="border border-black px-1 py-1 text-center font-normal overflow-hidden">
                POA and additional breaks<br />Must Be Recorded
              </th>
            </tr>
          </thead>
          <tbody>
            {DAY_KEYS.map((key, dayIdx) => {
              const d = sheet.days[key];
              const net = calculateNetMinutes(d);
              return (
                <tr
                  key={key}
                  ref={(el) => {
                    aceRowRefs.current[dayIdx] = el;
                  }}
                  className="h-[52px]"
                >
                  <td className="border border-black h-[52px] px-1.5 py-1 align-middle overflow-hidden">
                    <div className="text-[12px] font-medium leading-tight">
                      {DAY_LABELS_ACE[key]}
                    </div>
                    <div className="text-[9.5px] font-mono tabular-nums text-slate-400">
                      {d.date}
                    </div>
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'startTime'
                    )}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      enterKeyHint="next"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.timeStr}
                      value={d.startTime}
                      placeholder="5:30"
                      aria-label={`${DAY_LABELS_ACE[key]} Start Time`}
                      onChange={(e) =>
                        updateDay(key, {startTime: applyTimeInputEdit(d.startTime, e.target.value)})
                      }
                      onFocus={() => handleCellFocus('ace', dayIdx, 'startTime')}
                      onBlur={() => {
                        handleTimeBlur(key, 'startTime');
                        handleCellBlur('ace', dayIdx, 'startTime');
                      }}
                      className={`${numericCellInputCls} h-[50px] px-1 text-center text-[13.5px]`}
                    />
                    {renderFillOverlayAndHandle('ace', dayIdx, 'startTime', d.startTime)}
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'breakTaken'
                    )}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      enterKeyHint="next"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.timeStr}
                      value={d.breakTaken}
                      placeholder={profile.defaultBreak || '45min'}
                      aria-label={`${DAY_LABELS_ACE[key]} Break Taken`}
                      onChange={(e) =>
                        updateDay(key, {
                          breakTaken: applyDurationInputEdit(d.breakTaken, e.target.value),
                        })
                      }
                      onFocus={() => handleCellFocus('ace', dayIdx, 'breakTaken')}
                      onBlur={() => {
                        handleDurationBlur(key, 'breakTaken');
                        handleCellBlur('ace', dayIdx, 'breakTaken');
                      }}
                      className={`${numericCellInputCls} h-[50px] px-0.5 text-center [word-spacing:-0.32em] text-[13.5px] whitespace-nowrap`}
                    />
                    {renderFillOverlayAndHandle('ace', dayIdx, 'breakTaken', d.breakTaken)}
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'finishTime'
                    )}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      enterKeyHint="next"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.timeStr}
                      value={d.finishTime}
                      placeholder="17:30"
                      aria-label={`${DAY_LABELS_ACE[key]} Finish Time`}
                      onChange={(e) =>
                        updateDay(key, {
                          finishTime: applyTimeInputEdit(d.finishTime, e.target.value),
                        })
                      }
                      onFocus={() => handleCellFocus('ace', dayIdx, 'finishTime')}
                      onBlur={() => {
                        handleTimeBlur(key, 'finishTime');
                        handleCellBlur('ace', dayIdx, 'finishTime');
                      }}
                      className={`${numericCellInputCls} h-[50px] px-1 text-center text-[13.5px]`}
                    />
                    {renderFillOverlayAndHandle('ace', dayIdx, 'finishTime', d.finishTime)}
                  </td>
                  <td className="border border-black h-[52px] px-1 py-1 bg-slate-50/60 text-center [word-spacing:-0.32em] text-[13.5px] text-[#1e3a5f] font-mono lining-nums tabular-nums font-semibold align-middle overflow-hidden whitespace-nowrap">
                    {net !== null ? formatDuration(net) : ''}
                  </td>
                  <td className="border border-black h-[52px] p-0 align-middle overflow-hidden">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => cycleNightOutAce(key)}
                      aria-label={`${DAY_LABELS_ACE[key]} Night Out`}
                      title="Tap to cycle YES / NO / blank"
                      className="w-full h-[50px] flex items-center justify-center text-[13px] font-sans font-semibold text-[#1e3a5f] hover:bg-sky-50/70 focus:outline-none focus:bg-sky-50/90 cursor-pointer disabled:cursor-default"
                    >
                      {d.nightOutAce || (
                        <span className="text-[11px] font-sans text-slate-300">—</span>
                      )}
                    </button>
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'customerExpenses'
                    )}
                  >
                    <input
                      type="text"
                      enterKeyHint="next"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.expenses}
                      value={d.customerExpenses}
                      aria-label={`${DAY_LABELS_ACE[key]} Customer Expenses`}
                      onChange={(e) => updateDay(key, {customerExpenses: e.target.value})}
                      onFocus={() => handleCellFocus('ace', dayIdx, 'customerExpenses')}
                      onBlur={() => handleCellBlur('ace', dayIdx, 'customerExpenses')}
                      className={`${cellInputCls} h-[50px] px-1 text-[13px]`}
                    />
                    {renderFillOverlayAndHandle(
                      'ace',
                      dayIdx,
                      'customerExpenses',
                      d.customerExpenses
                    )}
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'customerName'
                    )}
                  >
                    <input
                      type="text"
                      enterKeyHint="next"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.customerName}
                      value={d.customerName}
                      placeholder={profile.defaultCustomer || ''}
                      aria-label={`${DAY_LABELS_ACE[key]} Customer name`}
                      onChange={(e) => updateDay(key, {customerName: e.target.value})}
                      onFocus={() => handleCellFocus('ace', dayIdx, 'customerName')}
                      onBlur={() => handleCellBlur('ace', dayIdx, 'customerName')}
                      className={`${cellInputCls} h-[50px] px-1.5 text-[13px]`}
                    />
                    {renderFillOverlayAndHandle('ace', dayIdx, 'customerName', d.customerName)}
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'customerSignature'
                    )}
                  >
                    <input
                      type="text"
                      enterKeyHint="next"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.customerSignature}
                      value={d.customerSignature}
                      aria-label={`${DAY_LABELS_ACE[key]} Customer Signature`}
                      onChange={(e) => updateDay(key, {customerSignature: e.target.value})}
                      onFocus={() => handleCellFocus('ace', dayIdx, 'customerSignature')}
                      onBlur={() => handleCellBlur('ace', dayIdx, 'customerSignature')}
                      className={`${cellInputCls} h-[50px] px-1.5 text-[13px]`}
                    />
                    {renderFillOverlayAndHandle(
                      'ace',
                      dayIdx,
                      'customerSignature',
                      d.customerSignature
                    )}
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'otherComments'
                    )}
                  >
                    <textarea
                      rows={2}
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.otherComments}
                      value={d.otherComments}
                      aria-label={`${DAY_LABELS_ACE[key]} Other Comments`}
                      onChange={(e) => updateDay(key, {otherComments: e.target.value})}
                      onFocus={() => handleCellFocus('ace', dayIdx, 'otherComments')}
                      onBlur={() => handleCellBlur('ace', dayIdx, 'otherComments')}
                      className={`${cellInputCls} h-[50px] px-1.5 py-1.5 text-[11.5px] leading-tight resize-none`}
                    />
                    {renderFillOverlayAndHandle('ace', dayIdx, 'otherComments', d.otherComments)}
                  </td>
                  <td
                    className={getTdClassName(
                      'border border-black h-[52px] p-0 align-middle',
                      'ace',
                      dayIdx,
                      'poa'
                    )}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      enterKeyHint="next"
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.timeStr}
                      value={d.poa}
                      placeholder="0min"
                      aria-label={`${DAY_LABELS_ACE[key]} POA`}
                      onChange={(e) =>
                        updateDay(key, {poa: applyDurationInputEdit(d.poa, e.target.value)})
                      }
                      onFocus={() => handleCellFocus('ace', dayIdx, 'poa')}
                      onBlur={() => {
                        handleDurationBlur(key, 'poa');
                        handleCellBlur('ace', dayIdx, 'poa');
                      }}
                      className={`${numericCellInputCls} h-[50px] px-2 text-center [word-spacing:-0.32em] text-[13.5px]`}
                    />
                    {renderFillOverlayAndHandle('ace', dayIdx, 'poa', d.poa)}
                  </td>
                </tr>
              );
            })}

            <tr className="h-[50px]">
              <td colSpan={3} />
              <td className="border border-black px-1 py-1 text-center font-bold text-[10.5px] align-top">
                Total<br />Hours
              </td>
              <td className="border border-black px-1 py-1 text-center [word-spacing:-0.32em] text-[14.5px] text-[#1e3a5f] font-mono lining-nums tabular-nums font-bold align-middle bg-slate-50/60 whitespace-nowrap overflow-hidden">
                {totals.totalNetMinutes > 0 ? formatDuration(totals.totalNetMinutes) : ''}
              </td>
              <td colSpan={4} />
              <td className="border border-black px-1 py-1 text-center font-bold text-[10px] align-top leading-tight">
                TOTAL POA and additional<br />breaks
              </td>
              <td className="border border-black px-2 py-1 text-center [word-spacing:-0.32em] text-[14.5px] text-[#1e3a5f] font-mono lining-nums tabular-nums font-bold align-middle bg-slate-50/60 whitespace-nowrap">
                {totals.totalPoaMinutes > 0 ? formatDuration(totals.totalPoaMinutes) : ''}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="space-y-3 text-[12px] pt-2">
        <p>Important- Please ensure you return to Ace Recruitment no later than 12:00 Sunday</p>
        <div className="flex items-end gap-3">
          <span>Signature</span>
          <button
            type="button"
            disabled={isLocked}
            onClick={openSignatureModal}
            className={`group relative inline-flex items-end min-w-72 min-h-[44px] border-b border-black pb-0.5 px-2 text-left transition-colors ${
              isLocked ? 'cursor-default' : 'hover:bg-sky-50/70 cursor-pointer'
            }`}
          >
            {sheet.signatureDataUrl ? (
              <img
                src={sheet.signatureDataUrl}
                alt="Driver signature"
                className="h-10 max-w-[240px] object-contain object-left -mb-1"
              />
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 group-hover:text-emerald-700 pb-0.5">
                <PenLine className="w-3.5 h-3.5" />
                <span>{isLocked ? 'No signature' : 'Tap line to sign by hand'}</span>
              </span>
            )}
          </button>
          {sheet.signatureDataUrl && !isLocked && (
            <button
              type="button"
              onClick={() => updateField('signatureDataUrl', '', true)}
              className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer pb-1"
            >
              Clear signature
            </button>
          )}
        </div>
        <p>
          You are signing to confirm hours chargeable to customers and to confirm the amount of POA
          is recorded for Working Time Legislation
        </p>
      </div>
    </article>
  );

  const baardaPaperSheet = (
    <article
      style={{width: `${SHEET_W}px`}}
      className="paper-a4-page box-border min-h-[793px] overflow-hidden bg-white text-black border border-slate-400 shadow-md px-7 py-6 flex flex-col justify-between gap-4"
    >
      <div>
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-[19px] font-bold tracking-tight pl-1">
            David Baarda Ltd Drivers daily log, Vehicle checks and Defect report
          </h3>
          <div className="text-right select-none shrink-0 pr-2 leading-none">
            <div className="text-[9px] font-bold italic text-black text-left pl-0.5 mb-0.5">
              David
            </div>
            <div className="border-t-[2.5px] border-b-[2px] border-[#669918] px-1 py-0.5 text-[21px] font-extrabold italic tracking-tight text-[#528412] leading-none">
              BAARDA
            </div>
            <div className="text-[8.5px] font-bold italic text-black text-right pr-0.5 mt-0.5">
              Ltd
            </div>
          </div>
        </div>

        <div className="mt-2.5 space-y-1.5 text-[12px]">
          <label className="flex items-end gap-2">
            <span className="font-bold whitespace-nowrap">Drivers Name:</span>
            <input
              type="text"
              enterKeyHint="next"
              disabled={isLocked}
              maxLength={FIELD_LIMITS.employeeName}
              value={sheet.employeeName}
              placeholder="Write driver name"
              onChange={(e) => updateField('employeeName', e.target.value)}
              className={`${underlineInputCls} w-72 px-2 pb-0.5 uppercase font-medium`}
            />
          </label>
          <div className="flex items-end justify-between gap-6 pl-44">
            <label className="flex items-end gap-2">
              <span className="font-bold whitespace-nowrap">Vehicle Reg:</span>
              <input
                type="text"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.vehicleReg}
                value={sheet.vehicleReg}
                placeholder="REG"
                onChange={(e) => updateField('vehicleReg', e.target.value.toUpperCase())}
                className={`${underlineInputCls} w-36 px-2 pb-0.5 uppercase font-mono`}
              />
            </label>
            <label className="flex items-end gap-2">
              <span className="font-bold whitespace-nowrap">Mileage Start:</span>
              <input
                type="text"
                inputMode="numeric"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.mileage}
                value={sheet.mileageStart}
                placeholder="Start"
                onChange={(e) => updateField('mileageStart', e.target.value)}
                className={`${underlineInputCls} w-28 px-2 pb-0.5 font-mono tabular-nums`}
              />
              {!isLocked && previousMileageEnd && !sheet.mileageStart.trim() && (
                <button
                  type="button"
                  onClick={() => updateField('mileageStart', previousMileageEnd.mileageEnd, true)}
                  className="no-print text-[10px] font-sans font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer pb-0.5"
                >
                  Use prev ({previousMileageEnd.mileageEnd})
                </button>
              )}
            </label>
            <label className="flex items-end gap-2">
              <span className="font-bold whitespace-nowrap">Mileage End:</span>
              <input
                type="text"
                inputMode="numeric"
                enterKeyHint="next"
                disabled={isLocked}
                maxLength={FIELD_LIMITS.mileage}
                value={sheet.mileageEnd}
                placeholder="End"
                onChange={(e) => updateField('mileageEnd', e.target.value)}
                className={`${underlineInputCls} w-28 px-2 pb-0.5 font-mono tabular-nums`}
              />
              {totals.mileageDelta !== null && (
                <span className="no-print text-[11px] font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap pb-0.5">
                  ({totals.mileageDelta.toLocaleString()} mi)
                </span>
              )}
            </label>
          </div>
        </div>

        <div className="relative mt-3">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center opacity-14 select-none pt-6"
          >
            <div className="w-[540px] leading-none">
              <div className="text-[32px] font-extrabold italic text-[#528412] text-left pl-2 mb-1">
                David
              </div>
              <div className="border-t-[6px] border-b-[6px] border-[#669918] py-1 text-center text-[88px] font-extrabold italic tracking-wider text-[#528412] leading-none">
                BAARDA
              </div>
              <div className="text-[28px] font-extrabold italic text-[#528412] text-right pr-2 mt-1">
                Ltd
              </div>
            </div>
          </div>

          <table className="relative z-10 w-full border-collapse table-fixed text-[10.5px]">
            <colgroup>
              <col style={{width: '4.8%'}} />
              <col style={{width: '5.5%'}} />
              <col style={{width: '30.5%'}} />
              <col style={{width: '4.4%'}} />
              <col style={{width: '4.4%'}} />
              <col style={{width: '3.1%'}} />
              <col style={{width: '3.1%'}} />
              <col style={{width: '5.8%'}} />
              <col style={{width: '5.8%'}} />
              <col style={{width: '8.7%'}} />
              <col style={{width: '7.7%'}} />
              <col style={{width: '3.1%'}} />
              <col style={{width: '3.1%'}} />
              <col style={{width: '10%'}} />
            </colgroup>
            <thead>
              <tr className="bg-[#e8ecee]">
                <th rowSpan={2} className="border border-black px-1 py-1 text-center overflow-hidden">
                  Day
                </th>
                <th rowSpan={2} className="border border-black px-1 py-1 text-center overflow-hidden">
                  Date
                </th>
                <th rowSpan={2} className="border border-black px-2 py-1 text-center overflow-hidden">
                  Start/finish points including reloads and rejections
                </th>
                <th colSpan={2} className="border border-black px-0.5 py-0.5 text-center text-[9.5px] overflow-hidden">
                  Fridge temp<br />settings
                </th>
                <th colSpan={2} className="border border-black px-0.5 py-0.5 text-center text-[9.5px] overflow-hidden">
                  Load<br />Secure
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 text-center text-[9.5px] overflow-hidden">
                  Time duty<br />started
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 text-center text-[9.5px] overflow-hidden">
                  Time duty<br />finished
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 text-center text-[9.5px] overflow-hidden">
                  Fuel Drawings<br />and AdBlue
                </th>
                <th rowSpan={2} className="border border-black px-0.5 py-1 text-center text-[9.5px] overflow-hidden">
                  Total time<br />spent on<br />duty
                </th>
                <th colSpan={2} className="border border-black px-0.5 py-0.5 text-center text-[9.5px] overflow-hidden">
                  Night<br />out
                </th>
                <th rowSpan={2} className="border border-black px-1 py-1 text-center text-[9.5px] overflow-hidden">
                  Expenses
                </th>
              </tr>
              <tr className="bg-[#e8ecee] text-[9.5px]">
                <th className="border border-black px-0.5 py-0.5 text-center overflow-hidden">Front</th>
                <th className="border border-black px-0.5 py-0.5 text-center overflow-hidden">Rear</th>
                <th className="border border-black px-0.5 py-0.5 text-center overflow-hidden">Y</th>
                <th className="border border-black px-0.5 py-0.5 text-center overflow-hidden">N</th>
                <th className="border border-black px-0.5 py-0.5 text-center overflow-hidden">Y</th>
                <th className="border border-black px-0.5 py-0.5 text-center overflow-hidden">N</th>
              </tr>
            </thead>
            <tbody>
              {DAY_KEYS.map((key, dayIdx) => {
                const d = sheet.days[key];
                const duty = calculateDutyMinutes(d);
                return (
                  <tr
                    key={key}
                    ref={(el) => {
                      baardaRowRefs.current[dayIdx] = el;
                    }}
                    className="h-[50px] bg-white/80"
                  >
                    <td className="border border-black h-[50px] px-1.5 py-1 font-bold align-middle overflow-hidden">
                      {DAY_LABELS_BAARDA[key]}
                    </td>
                    <td className="border border-black h-[50px] p-0 align-middle overflow-hidden">
                      <input
                        type="text"
                        inputMode="numeric"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.dayDate}
                        value={d.date}
                        placeholder="DD/MM"
                        aria-label={`${DAY_LABELS_BAARDA[key]} Date`}
                        onChange={(e) =>
                          updateDay(key, {date: applyDayMonthInputEdit(d.date, e.target.value)})
                        }
                        onBlur={() => {
                          const norm = normalizeDayMonthInput(d.date);
                          if (norm !== d.date) updateDay(key, {date: norm});
                        }}
                        className={`${numericCellInputCls} h-[48px] px-0.5 text-center text-[12px]`}
                      />
                    </td>
                    <td
                      className={getTdClassName(
                        'border border-black h-[50px] p-0 align-middle',
                        'baarda',
                        dayIdx,
                        'route'
                      )}
                    >
                      <textarea
                        rows={2}
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.route}
                        value={d.route}
                        placeholder="YARD - ..."
                        aria-label={`${DAY_LABELS_BAARDA[key]} Route`}
                        onChange={(e) => updateDay(key, {route: e.target.value})}
                        onFocus={() => handleCellFocus('baarda', dayIdx, 'route')}
                        onBlur={() => handleCellBlur('baarda', dayIdx, 'route')}
                        className={`${cellInputCls} h-[48px] px-1.5 py-1 text-[11.5px] leading-tight resize-none`}
                      />
                      {renderFillOverlayAndHandle('baarda', dayIdx, 'route', d.route)}
                    </td>
                    <td
                      className={getTdClassName(
                        'border border-black h-[50px] p-0 align-middle',
                        'baarda',
                        dayIdx,
                        'fridgeFront'
                      )}
                    >
                      <input
                        type="text"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.fridge}
                        value={d.fridgeFront}
                        placeholder="+1"
                        aria-label={`${DAY_LABELS_BAARDA[key]} Fridge Front`}
                        onChange={(e) => updateDay(key, {fridgeFront: e.target.value})}
                        onFocus={() => handleCellFocus('baarda', dayIdx, 'fridgeFront')}
                        onBlur={() => handleCellBlur('baarda', dayIdx, 'fridgeFront')}
                        className={`${numericCellInputCls} h-[48px] px-0.5 text-center text-[12px]`}
                      />
                      {renderFillOverlayAndHandle('baarda', dayIdx, 'fridgeFront', d.fridgeFront)}
                    </td>
                    <td
                      className={getTdClassName(
                        'border border-black h-[50px] p-0 align-middle',
                        'baarda',
                        dayIdx,
                        'fridgeRear'
                      )}
                    >
                      <input
                        type="text"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.fridge}
                        value={d.fridgeRear}
                        placeholder="+1"
                        aria-label={`${DAY_LABELS_BAARDA[key]} Fridge Rear`}
                        onChange={(e) => updateDay(key, {fridgeRear: e.target.value})}
                        onFocus={() => handleCellFocus('baarda', dayIdx, 'fridgeRear')}
                        onBlur={() => handleCellBlur('baarda', dayIdx, 'fridgeRear')}
                        className={`${numericCellInputCls} h-[48px] px-0.5 text-center text-[12px]`}
                      />
                      {renderFillOverlayAndHandle('baarda', dayIdx, 'fridgeRear', d.fridgeRear)}
                    </td>
                    <td className="border border-black h-[50px] p-0 align-middle overflow-hidden">
                      <button
                        type="button"
                        disabled={isLocked}
                        aria-label={`${DAY_LABELS_BAARDA[key]} Load Secure Yes`}
                        onClick={() =>
                          updateDay(key, {loadSecure: d.loadSecure === 'Y' ? '' : 'Y'}, 'loadSecure')
                        }
                        className={`w-full h-[48px] flex items-center justify-center font-bold text-[12.5px] cursor-pointer disabled:cursor-default transition-colors ${
                          d.loadSecure === 'Y'
                            ? 'text-[#1e3a5f] bg-emerald-50/70'
                            : 'text-transparent hover:bg-sky-50/60'
                        }`}
                      >
                        Y
                      </button>
                    </td>
                    <td className="border border-black h-[50px] p-0 align-middle overflow-hidden">
                      <button
                        type="button"
                        disabled={isLocked}
                        aria-label={`${DAY_LABELS_BAARDA[key]} Load Secure No`}
                        onClick={() =>
                          updateDay(key, {loadSecure: d.loadSecure === 'N' ? '' : 'N'}, 'loadSecure')
                        }
                        className={`w-full h-[48px] flex items-center justify-center font-bold text-[12.5px] cursor-pointer disabled:cursor-default transition-colors ${
                          d.loadSecure === 'N'
                            ? 'text-[#1e3a5f] bg-amber-50/70'
                            : 'text-transparent hover:bg-sky-50/60'
                        }`}
                      >
                        N
                      </button>
                    </td>
                    <td
                      className={getTdClassName(
                        'border border-black h-[50px] p-0 align-middle',
                        'baarda',
                        dayIdx,
                        'startTime'
                      )}
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.timeStr}
                        value={d.startTime}
                        placeholder="5:30"
                        aria-label={`${DAY_LABELS_BAARDA[key]} Time duty started`}
                        onChange={(e) =>
                          updateDay(key, {
                            startTime: applyTimeInputEdit(d.startTime, e.target.value),
                          })
                        }
                        onFocus={() => handleCellFocus('baarda', dayIdx, 'startTime')}
                        onBlur={() => {
                          handleTimeBlur(key, 'startTime');
                          handleCellBlur('baarda', dayIdx, 'startTime');
                        }}
                        className={`${numericCellInputCls} h-[48px] px-0.5 text-center text-[12px]`}
                      />
                      {renderFillOverlayAndHandle('baarda', dayIdx, 'startTime', d.startTime)}
                    </td>
                    <td
                      className={getTdClassName(
                        'border border-black h-[50px] p-0 align-middle',
                        'baarda',
                        dayIdx,
                        'finishTime'
                      )}
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.timeStr}
                        value={d.finishTime}
                        placeholder="17:30"
                        aria-label={`${DAY_LABELS_BAARDA[key]} Time duty finished`}
                        onChange={(e) =>
                          updateDay(key, {
                            finishTime: applyTimeInputEdit(d.finishTime, e.target.value),
                          })
                        }
                        onFocus={() => handleCellFocus('baarda', dayIdx, 'finishTime')}
                        onBlur={() => {
                          handleTimeBlur(key, 'finishTime');
                          handleCellBlur('baarda', dayIdx, 'finishTime');
                        }}
                        className={`${numericCellInputCls} h-[48px] px-0.5 text-center text-[12px]`}
                      />
                      {renderFillOverlayAndHandle('baarda', dayIdx, 'finishTime', d.finishTime)}
                    </td>
                    <td
                      className={getTdClassName(
                        'border border-black h-[50px] p-0 align-middle',
                        'baarda',
                        dayIdx,
                        'fuelAdblue'
                      )}
                    >
                      <input
                        type="text"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.fuelAdblue}
                        value={d.fuelAdblue}
                        aria-label={`${DAY_LABELS_BAARDA[key]} Fuel Drawings and AdBlue`}
                        onChange={(e) => updateDay(key, {fuelAdblue: e.target.value})}
                        onFocus={() => handleCellFocus('baarda', dayIdx, 'fuelAdblue')}
                        onBlur={() => handleCellBlur('baarda', dayIdx, 'fuelAdblue')}
                        className={`${cellInputCls} h-[48px] px-1 text-center text-[11.5px]`}
                      />
                      {renderFillOverlayAndHandle('baarda', dayIdx, 'fuelAdblue', d.fuelAdblue)}
                    </td>
                    <td className="border border-black h-[50px] px-0.5 py-1 text-center [word-spacing:-0.32em] font-mono lining-nums tabular-nums font-bold text-[#1e3a5f] bg-slate-50/70 align-middle text-[12px] whitespace-nowrap overflow-hidden">
                      {duty !== null ? formatDuration(duty) : ''}
                    </td>
                    <td className="border border-black h-[50px] p-0 align-middle overflow-hidden">
                      <button
                        type="button"
                        disabled={isLocked}
                        aria-label={`${DAY_LABELS_BAARDA[key]} Night out Yes`}
                        onClick={() =>
                          updateDay(
                            key,
                            {nightOutBaarda: d.nightOutBaarda === 'Y' ? '' : 'Y'},
                            'nightOutBaarda'
                          )
                        }
                        className={`w-full h-[48px] flex items-center justify-center font-bold text-[12.5px] cursor-pointer disabled:cursor-default transition-colors ${
                          d.nightOutBaarda === 'Y'
                            ? 'text-[#1e3a5f] bg-emerald-50/70'
                            : 'text-transparent hover:bg-sky-50/60'
                        }`}
                      >
                        Y
                      </button>
                    </td>
                    <td className="border border-black h-[50px] p-0 align-middle overflow-hidden">
                      <button
                        type="button"
                        disabled={isLocked}
                        aria-label={`${DAY_LABELS_BAARDA[key]} Night out No`}
                        onClick={() =>
                          updateDay(
                            key,
                            {nightOutBaarda: d.nightOutBaarda === 'N' ? '' : 'N'},
                            'nightOutBaarda'
                          )
                        }
                        className={`w-full h-[48px] flex items-center justify-center font-bold text-[12.5px] cursor-pointer disabled:cursor-default transition-colors ${
                          d.nightOutBaarda === 'N'
                            ? 'text-[#1e3a5f] bg-amber-50/70'
                            : 'text-transparent hover:bg-sky-50/60'
                        }`}
                      >
                        N
                      </button>
                    </td>
                    <td
                      className={getTdClassName(
                        'border border-black h-[50px] p-0 align-middle',
                        'baarda',
                        dayIdx,
                        'baardaExpenses'
                      )}
                    >
                      <input
                        type="text"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.expenses}
                        value={d.baardaExpenses}
                        aria-label={`${DAY_LABELS_BAARDA[key]} Expenses`}
                        onChange={(e) => updateDay(key, {baardaExpenses: e.target.value})}
                        onFocus={() => handleCellFocus('baarda', dayIdx, 'baardaExpenses')}
                        onBlur={() => handleCellBlur('baarda', dayIdx, 'baardaExpenses')}
                        className={`${cellInputCls} h-[48px] px-1 text-center text-[11.5px]`}
                      />
                      {renderFillOverlayAndHandle(
                        'baarda',
                        dayIdx,
                        'baardaExpenses',
                        d.baardaExpenses
                      )}
                    </td>
                  </tr>
                );
              })}

              <tr className="bg-white/90">
                <td colSpan={14} className="border border-black px-2 py-1.5 overflow-hidden">
                  <div className="flex items-start gap-2">
                    <span className="font-bold text-[10.5px] shrink-0 pt-0.5">
                      Any additional notes by staff member -
                    </span>
                    <textarea
                      rows={2}
                      disabled={isLocked}
                      maxLength={FIELD_LIMITS.additionalNotes}
                      value={sheet.additionalNotes}
                      placeholder="Write any defects, reloads, or additional notes..."
                      onChange={(e) => updateField('additionalNotes', e.target.value)}
                      className="paper-input flex-1 min-w-0 bg-transparent text-[#1e3a5f] font-serif text-[12px] leading-snug resize-none focus:outline-none focus:bg-sky-50/80 rounded px-1 py-0.5 placeholder:text-slate-300"
                    />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-5">
            <table className="w-full border-collapse table-fixed text-[11px]">
              <colgroup>
                <col style={{width: '46%'}} />
                <col style={{width: '54%'}} />
              </colgroup>
              <tbody>
                <tr className="h-9">
                  <td className="border border-black px-2 py-1 font-bold overflow-hidden">
                    Truck Wash
                  </td>
                  <td className="border border-black px-2 py-0.5 font-mono tabular-nums overflow-hidden">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] shrink-0">Date:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.washDate}
                        value={sheet.truckWashDate}
                        placeholder="DD/MM"
                        onChange={(e) =>
                          updateField(
                            'truckWashDate',
                            applyDayMonthInputEdit(sheet.truckWashDate, e.target.value)
                          )
                        }
                        onBlur={() => {
                          const norm = normalizeDayMonthInput(sheet.truckWashDate);
                          if (norm !== sheet.truckWashDate) updateField('truckWashDate', norm);
                        }}
                        className="paper-input w-full min-w-0 bg-transparent text-[#1e3a5f] font-mono lining-nums tabular-nums text-[12px] focus:outline-none focus:bg-sky-50/80 px-1"
                      />
                      {!isLocked && !sheet.truckWashDate && (
                        <button
                          type="button"
                          onClick={() => updateField('truckWashDate', getTodayDDMM(), true)}
                          className="no-print text-[10px] font-sans font-medium text-emerald-700 hover:underline shrink-0 cursor-pointer"
                        >
                          Today
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                <tr className="h-9">
                  <td className="border border-black px-2 py-1 font-bold overflow-hidden">
                    Trailer wash
                  </td>
                  <td className="border border-black px-2 py-0.5 font-mono tabular-nums overflow-hidden">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] shrink-0">Date:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.washDate}
                        value={sheet.trailerWashDate}
                        placeholder="DD/MM"
                        onChange={(e) =>
                          updateField(
                            'trailerWashDate',
                            applyDayMonthInputEdit(sheet.trailerWashDate, e.target.value)
                          )
                        }
                        onBlur={() => {
                          const norm = normalizeDayMonthInput(sheet.trailerWashDate);
                          if (norm !== sheet.trailerWashDate) updateField('trailerWashDate', norm);
                        }}
                        className="paper-input w-full min-w-0 bg-transparent text-[#1e3a5f] font-mono lining-nums tabular-nums text-[12px] focus:outline-none focus:bg-sky-50/80 px-1"
                      />
                      {!isLocked && !sheet.trailerWashDate && (
                        <button
                          type="button"
                          onClick={() => updateField('trailerWashDate', getTodayDDMM(), true)}
                          className="no-print text-[10px] font-sans font-medium text-emerald-700 hover:underline shrink-0 cursor-pointer"
                        >
                          Today
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                <tr className="h-9">
                  <td className="border border-black px-2 py-1 font-bold overflow-hidden">
                    Trailer wash internally
                  </td>
                  <td className="border border-black px-2 py-0.5 font-mono tabular-nums overflow-hidden">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] shrink-0">Date:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        enterKeyHint="next"
                        disabled={isLocked}
                        maxLength={FIELD_LIMITS.washDate}
                        value={sheet.trailerWashInternalDate}
                        placeholder="DD/MM"
                        onChange={(e) =>
                          updateField(
                            'trailerWashInternalDate',
                            applyDayMonthInputEdit(sheet.trailerWashInternalDate, e.target.value)
                          )
                        }
                        onBlur={() => {
                          const norm = normalizeDayMonthInput(sheet.trailerWashInternalDate);
                          if (norm !== sheet.trailerWashInternalDate) {
                            updateField('trailerWashInternalDate', norm);
                          }
                        }}
                        className="paper-input w-full min-w-0 bg-transparent text-[#1e3a5f] font-mono lining-nums tabular-nums text-[12px] focus:outline-none focus:bg-sky-50/80 px-1"
                      />
                      {!isLocked && !sheet.trailerWashInternalDate && (
                        <button
                          type="button"
                          onClick={() => updateField('trailerWashInternalDate', getTodayDDMM(), true)}
                          className="no-print text-[10px] font-sans font-medium text-emerald-700 hover:underline shrink-0 cursor-pointer"
                        >
                          Today
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="col-span-7 border border-black p-2.5 text-[10.5px] font-bold space-y-2 leading-snug">
            <p>
              All fuel receipts and parking receipts to be secure to this timesheet and any other
              expenses.
            </p>
            <p>
              All trucks and trailers are to be washed at least once a week also the internals of
              the trailer to brush out and clean all the times.
            </p>
            <p>All columns and boxes are to be completed</p>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-bold">
          <span>Document Number: 5.2.a</span>
          <span>Revision Number: 7</span>
          <span>Date: 25/05/26</span>
        </div>
      </div>
    </article>
  );

  return (
    <div
      ref={rootRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[60] bg-slate-200 dark:bg-slate-950 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]'
          : 'h-full flex flex-col gap-2 overflow-hidden'
      }
    >
      {/* Locked Week Banner */}
      {!isFullscreen && isLocked && (
        <div className="no-print shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/80 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-950 dark:text-amber-200">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>This week is locked. Duplicate as a draft to edit paper cells.</span>
          </div>
          <button
            type="button"
            onClick={onDuplicate}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-900 text-white hover:bg-amber-800 dark:bg-amber-700 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            <span>Duplicate</span>
          </button>
        </div>
      )}

      {/* Floating One-Handed Full-Screen HUD at Bottom */}
      {isFullscreen && (
        <div className="no-print fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 opacity-95 hover:opacity-100 transition-opacity max-w-[calc(100vw-1rem)]">
          {onUndo && (
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo last edit"
              className="h-10 inline-flex items-center gap-1 px-3 text-xs font-semibold rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-300/80 dark:border-slate-700 text-slate-800 dark:text-slate-100 shadow-lg backdrop-blur-sm disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span className="hidden sm:inline">Undo</span>
            </button>
          )}
          <div className="inline-flex items-center p-1 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-300/80 dark:border-slate-700 shadow-lg backdrop-blur-sm gap-0.5">
            <button
              type="button"
              onClick={() => onZoomStep(-0.25)}
              disabled={zoomMode === 'fit' && pinchZoom <= 1.01}
              aria-label="Zoom out"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleSelectZoomMode('fit')}
              className={`inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium rounded-lg cursor-pointer ${
                zoomMode === 'fit' && pinchZoom <= 1.05
                  ? 'bg-slate-900 text-white dark:bg-emerald-700'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectZoomMode('actual')}
              className={`inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium rounded-lg cursor-pointer ${
                zoomMode === 'actual' && Math.abs(pinchZoom - 1) <= 0.05
                  ? 'bg-slate-900 text-white dark:bg-emerald-700'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>100%</span>
            </button>
            <button
              type="button"
              onClick={() => onZoomStep(0.3)}
              disabled={activeScale >= 1.99}
              aria-label="Zoom in"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={exitFullscreen}
            aria-label="Exit full screen"
            className="h-10 inline-flex items-center gap-1 px-3 text-xs font-semibold rounded-xl bg-slate-900/95 dark:bg-slate-800/95 text-white shadow-lg backdrop-blur-sm hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Exit</span>
          </button>
        </div>
      )}

      {dragFill && (
        <div className="no-print pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-[70] px-3.5 py-1.5 rounded-full bg-emerald-700 text-white text-xs font-semibold shadow-lg flex items-center gap-1.5 whitespace-nowrap">
          <ArrowDown className="w-3.5 h-3.5 shrink-0" />
          <span>
            {dragFill.targetIdx > dragFill.sourceIdx
              ? `Fill down ${dragFill.targetIdx - dragFill.sourceIdx} ${
                  dragFill.targetIdx - dragFill.sourceIdx === 1 ? 'day' : 'days'
                }: "${dragFill.value}"`
              : 'Drag straight down to fill days below'}
          </span>
        </div>
      )}

      {/* Scaled & Scrollable Paper Desk Canvas */}
      <div
        ref={stageRef}
        data-pinch-surface="true"
        onTouchStart={handleStageTouchStart}
        onTouchMove={handleStageTouchMove}
        onTouchEnd={handleStageTouchEnd}
        onTouchCancel={handleStageTouchEnd}
        onDoubleClick={handleStageDoubleClick}
        className={`paper-stage ${
          isFullscreen
            ? 'flex-1 min-h-0 overflow-y-auto bg-slate-200 dark:bg-slate-950 p-2 sm:p-4'
            : 'flex-1 min-h-0 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-200/80 dark:bg-slate-950/90 p-3'
        } ${zoomMode === 'fit' && pinchZoom <= 1.01 ? 'overflow-x-hidden' : 'overflow-x-auto'} sheet-scroll`}
      >
        <div
          style={{
            width: `${Math.ceil(SHEET_W * activeScale) + 2}px`,
            height: `${Math.ceil(contentHeight * activeScale) + 2}px`,
          }}
          className="paper-scale-box mx-auto shrink-0 overflow-hidden"
        >
          <div
            ref={contentRef}
            onKeyDownCapture={handleContentKeyDownCapture}
            style={{
              width: `${SHEET_W}px`,
              transform: `scale(${activeScale})`,
              transformOrigin: 'top left',
            }}
            className="paper-scale-inner flex flex-col gap-5 pb-2"
          >
            {(formView === 'ace' || formView === 'both') && acePaperSheet}
            {(formView === 'baarda' || formView === 'both') && baardaPaperSheet}
          </div>
        </div>
      </div>

      {signOpen && !isLocked && (
        <SignatureModal
          title="Driver Handwritten Signature"
          initialValue={sheet.signatureDataUrl || ''}
          savedDefault={profile.signatureDataUrl}
          allowSaveAsDefault={true}
          onSave={(dataUrl, opts) => {
            updateField('signatureDataUrl', dataUrl, true);
            if (opts?.saveAsDefault && dataUrl) {
              onSaveDefaultSignature(dataUrl);
            }
          }}
          onClose={closeSignatureModal}
        />
      )}
    </div>
  );
};
