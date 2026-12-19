import {
  DAY_KEYS,
  DayEntry,
  DayKey,
  DaysMap,
  DEFAULT_AGENCY,
  DriverProfile,
  TIME_REGEX,
  WeeklyTimesheet,
  createEmptyDay,
} from '../types/timesheet';

/**
 * Parse a clock string like "5:30", "05:30", or "17:30" into minutes.
 * Returns null when empty or invalid.
 */
export function parseTimeToMinutes(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const direct = trimmed.match(/^(\d{1,2}):([0-5]\d)$/);
  if (direct) {
    const hours = Number(direct[1]);
    const minutes = Number(direct[2]);
    if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
    return hours * 60 + minutes;
  }
  return null;
}

/**
 * Parse a duration string like "0h 45min", "1h 15min", "11h 15min", "45m", "1h" (or legacy "0:45") into minutes.
 * Returns null when empty or invalid.
 */
export function parseDurationToMinutes(value: string): number | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;

  const hmMatch = trimmed.match(/^(\d{1,3})\s*h(?:\s*(\d{1,2})\s*(?:min|m)?)?$/);
  if (hmMatch) {
    const hours = Number(hmMatch[1]);
    const mins = hmMatch[2] ? Number(hmMatch[2]) : 0;
    if (Number.isNaN(hours) || Number.isNaN(mins) || mins > 59) return null;
    return hours * 60 + mins;
  }

  const mOnlyMatch = trimmed.match(/^(\d{1,4})\s*(?:min|m)$/);
  if (mOnlyMatch) {
    const mins = Number(mOnlyMatch[1]);
    return Number.isNaN(mins) ? null : mins;
  }

  const colonMatch = trimmed.match(/^(\d{1,2}):([0-5]\d)$/);
  if (colonMatch) {
    return Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
  }

  if (/^\d{1,3}$/.test(trimmed)) {
    return Number(trimmed);
  }

  return null;
}

/**
 * Restricts live typing in time inputs strictly to digits and ":" (or "." converted to ":").
 */
export function sanitizeTimeInput(raw: string): string {
  const filtered = raw.replace(/[^0-9:.]/g, '');

  let out = '';
  let hasSep = false;
  let digitsBefore = 0;
  let digitsAfter = 0;

  for (const ch of filtered) {
    if (ch >= '0' && ch <= '9') {
      if (!hasSep && digitsBefore < 4) {
        out += ch;
        digitsBefore += 1;
      } else if (hasSep && digitsAfter < 2) {
        out += ch;
        digitsAfter += 1;
      }
    } else if ((ch === ':' || ch === '.') && !hasSep && digitsBefore > 0 && digitsBefore <= 2) {
      out += ':';
      hasSep = true;
    }
  }

  return out.slice(0, 5);
}

/**
 * Normalizes flexible numeric user input ("530", "05.30", "5:30", "1730") into "H:MM" format.
 */
export function normalizeTimeInput(raw: string): string {
  const working = raw.replace(/[^0-9:.,;\s]/g, '').trim();
  if (!working) return '';

  const cleaned = working.replace(/[.,;\s]/g, ':');
  if (!cleaned) return '';

  let h: number | null = null;
  let m: number | null = null;

  if (/^\d{1,2}:\d{1,2}$/.test(cleaned)) {
    const [hStr, mStr] = cleaned.split(':');
    h = Number(hStr);
    m = mStr.length === 1 ? Number(mStr) * 10 : Number(mStr);
  } else if (/^\d{1,4}$/.test(cleaned)) {
    if (cleaned.length <= 2) {
      const val = Number(cleaned);
      if (val <= 23) {
        h = val;
        m = 0;
      } else if (val <= 59) {
        h = 0;
        m = val;
      }
    } else {
      const mPart = Number(cleaned.slice(-2));
      const hPart = Number(cleaned.slice(0, -2));
      if (mPart <= 59 && hPart <= 23) {
        h = hPart;
        m = mPart;
      }
    }
  }

  if (h === null || m === null || Number.isNaN(h) || Number.isNaN(m)) {
    return TIME_REGEX.test(cleaned) ? cleaned : '';
  }

  h = Math.min(23, Math.max(0, h));
  m = Math.min(59, Math.max(0, m));
  return `${h}:${String(m).padStart(2, '0')}`;
}

function formatLiveClockFromDigits(digits: string): string {
  const capped = digits.slice(0, 4);
  if (!capped) return '';
  if (capped.length === 1) return capped;
  if (capped.length === 2) {
    if (Number(capped) > 23) {
      return `${capped[0]}:${capped[1]}`;
    }
    return capped;
  }
  if (capped.length === 3) {
    const firstTwo = Number(capped.slice(0, 2));
    const lastTwo = Number(capped.slice(1));
    if (capped[0] === '0') {
      return `${capped.slice(0, 2)}:${capped.slice(2)}`;
    }
    if (firstTwo <= 23 && lastTwo > 59) {
      return `${capped.slice(0, 2)}:${capped.slice(2)}`;
    }
    return `${capped[0]}:${capped.slice(1)}`;
  }
  return `${capped.slice(0, 2)}:${capped.slice(2, 4)}`;
}

/**
 * Enforces digits-only clock entry with automatic ":" formatting and digit-first deletion.
 */
export function applyTimeInputEdit(prevValue: string, nextRaw: string): string {
  if (!nextRaw) return '';

  const prevDigits = prevValue.replace(/\D/g, '');
  const nextDigits = nextRaw.replace(/\D/g, '');

  if (nextRaw.length < prevValue.length && nextDigits === prevDigits) {
    if (!prevDigits) return '';
    if (nextRaw.endsWith(':')) {
      return nextRaw.slice(0, -1);
    }
    return formatLiveClockFromDigits(prevDigits.slice(0, -1));
  }

  if (nextDigits === prevDigits) {
    if (/^\d{1,2}:$/.test(nextRaw) && !prevValue.includes(':')) {
      return nextRaw;
    }
    return prevValue;
  }

  return formatLiveClockFromDigits(nextDigits);
}

/**
 * Format total minutes into duration text without colons (e.g. 45 -> "45min", 675 -> "11h 15min", 660 -> "11h").
 */
export function formatDuration(totalMinutes: number | null, emptyValue = ''): string {
  if (totalMinutes === null || Number.isNaN(totalMinutes) || totalMinutes < 0) {
    return emptyValue;
  }
  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}min`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${String(mins).padStart(2, '0')}min`;
}

function formatLiveDurationFromDigits(digits: string): string {
  if (!digits) return '';
  if (digits.length === 1) {
    const n = Number(digits);
    return n === 0 ? '0min' : `${n}h`;
  }
  if (digits.length === 2) {
    const num = Number(digits);
    if (digits[0] === '0') {
      const m = Number(digits[1]);
      return `${m}min`;
    }
    if (num <= 59) {
      return `${num}min`;
    }
    const h = Number(digits[0]);
    const m = Number(digits[1]);
    return m === 0 ? `${h}h` : `${h}h ${m}min`;
  }
  const capped = digits.slice(-4);
  const mPart = Number(capped.slice(-2));
  const hPart = Number(capped.slice(0, -2));
  if (hPart === 0) {
    return `${mPart}min`;
  }
  if (mPart === 0) return `${hPart}h`;
  return `${hPart}h ${mPart < 10 ? `0${mPart}` : mPart}min`;
}

/**
 * Enforces digits-only duration entry: auto-adds "h"/"min", rejects letters,
 * deletes digits on Backspace (keeping letters until all digits are removed).
 */
export function applyDurationInputEdit(prevValue: string, nextRaw: string): string {
  if (!nextRaw) return '';

  const prevDigits = prevValue.replace(/\D/g, '');
  const nextDigits = nextRaw.replace(/\D/g, '');

  if (nextRaw.length < prevValue.length && nextDigits === prevDigits) {
    if (!prevDigits) return '';
    let diffIdx = 0;
    while (diffIdx < nextRaw.length && prevValue[diffIdx] === nextRaw[diffIdx]) {
      diffIdx += 1;
    }
    let digitIdxToRemove = -1;
    let digitCursor = -1;
    for (let i = 0; i < prevValue.length; i += 1) {
      if (prevValue[i] >= '0' && prevValue[i] <= '9') {
        digitCursor += 1;
        if (i <= diffIdx) {
          digitIdxToRemove = digitCursor;
        }
      }
    }
    const targetIdx = digitIdxToRemove >= 0 ? digitIdxToRemove : prevDigits.length - 1;
    const reduced = prevDigits.slice(0, targetIdx) + prevDigits.slice(targetIdx + 1);
    return formatLiveDurationFromDigits(reduced);
  }

  if (nextDigits === prevDigits) {
    return prevValue;
  }

  return formatLiveDurationFromDigits(nextDigits);
}

/**
 * Normalizes flexible duration input ("45", "45m", "115", "1h 15m", "0:45") into "0h 45min" / "1h 15min" / "2h" (no colons).
 */
export function normalizeDurationInput(raw: string): string {
  const working = raw
    .toLowerCase()
    .replace(/[^0-9hmin:.,;\s]/g, '')
    .trim();
  if (!working) return '';

  const hmMatch = working.match(/^(\d{1,3})\s*h(?:\s*(\d{1,2})\s*(?:min|m)?)?$/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    const m = hmMatch[2] ? Number(hmMatch[2]) : 0;
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      return formatDuration(h * 60 + m);
    }
  }

  const mOnlyMatch = working.match(/^(\d{1,4})\s*(?:min|m)$/);
  if (mOnlyMatch) {
    const mins = Number(mOnlyMatch[1]);
    if (!Number.isNaN(mins)) return formatDuration(mins);
  }

  const sepCleaned = working.replace(/[.,;\s]+/g, ':');
  if (/^\d{1,2}:\d{1,2}$/.test(sepCleaned)) {
    const [hStr, mStr] = sepCleaned.split(':');
    const h = Number(hStr);
    const m = Number(mStr);
    if (!Number.isNaN(h) && !Number.isNaN(m) && m <= 59) {
      return formatDuration(h * 60 + m);
    }
  }

  const digits = working.replace(/\D/g, '');
  if (!digits) return '';
  if (digits === '0') return '0min';
  if (digits.length === 1) {
    return formatDuration(Number(digits) * 60);
  }
  if (digits.length === 2) {
    return formatDuration(Number(digits));
  }
  if (digits.length === 3 || digits.length === 4) {
    const mPart = Number(digits.slice(-2));
    const hPart = Number(digits.slice(0, -2));
    if (mPart <= 59) {
      return formatDuration(hPart * 60 + mPart);
    }
  }
  return '';
}

/**
 * Format total minutes into "H:MM" (kept only if needed for legacy callers).
 */
export function formatMinutes(totalMinutes: number | null, emptyValue = ''): string {
  return formatDuration(totalMinutes, emptyValue);
}

/**
 * Current local clock time formatted as "H:MM" for 1-tap "Now" entry.
 */
export function getCurrentTimeHHMM(refDate = new Date()): string {
  return `${String(refDate.getHours()).padStart(2, '0')}:${String(refDate.getMinutes()).padStart(2, '0')}`;
}

/**
 * Current local date formatted as "DD/MM" for 1-tap wash log entry.
 */
export function getTodayDDMM(refDate = new Date()): string {
  return `${String(refDate.getDate()).padStart(2, '0')}/${String(refDate.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Returns the DayKey ('sun'..'sat') matching today's local day of week.
 */
export function getTodayDayKey(refDate = new Date()): DayKey {
  return DAY_KEYS[refDate.getDay()] ?? 'mon';
}

/**
 * Returns the previous DayKey within the Sun..Sat week, or null for Sunday.
 */
export function getPreviousDayKey(dayKey: DayKey): DayKey | null {
  const idx = DAY_KEYS.indexOf(dayKey);
  if (idx <= 0) return null;
  return DAY_KEYS[idx - 1];
}

/**
 * Gross duty time spent between startTime and finishTime (handles overnight shifts).
 */
export function calculateDutyMinutes(day: DayEntry): number | null {
  const start = parseTimeToMinutes(day.startTime);
  const finish = parseTimeToMinutes(day.finishTime);
  if (start === null || finish === null) return null;
  let diff = finish - start;
  if (diff < 0) {
    diff += 24 * 60;
  }
  return diff;
}

/**
 * Net hours less break for Ace Recruitment timesheet.
 */
export function calculateNetMinutes(day: DayEntry): number | null {
  const duty = calculateDutyMinutes(day);
  if (duty === null) return null;
  const brk = parseDurationToMinutes(day.breakTaken) ?? 0;
  return Math.max(0, duty - brk);
}

export function isDayWorked(day: Pick<DayEntry, 'startTime' | 'finishTime' | 'route'>): boolean {
  return Boolean(day.startTime.trim() || day.finishTime.trim() || day.route.trim());
}

export function applyDayDefaultsOnEdit(
  current: DayEntry,
  patch: Partial<DayEntry>,
  profile: Pick<DriverProfile, 'defaultCustomer' | 'defaultBreak'>
): Partial<DayEntry> {
  const next = {...current, ...patch};
  const wasWorked = isDayWorked(current);
  const willBeWorked = isDayWorked(next);
  if (wasWorked || !willBeWorked) {
    return patch;
  }
  const enriched: Partial<DayEntry> = {...patch};
  if (
    patch.customerName === undefined &&
    !current.customerName.trim() &&
    profile.defaultCustomer.trim()
  ) {
    enriched.customerName = profile.defaultCustomer;
  }
  if (
    patch.breakTaken === undefined &&
    !current.breakTaken.trim() &&
    profile.defaultBreak.trim()
  ) {
    enriched.breakTaken = profile.defaultBreak;
  }
  return enriched;
}

export interface WeeklyTotals {
  totalNetMinutes: number;
  totalDutyMinutes: number;
  totalBreakMinutes: number;
  totalPoaOnlyMinutes: number;
  totalPoaMinutes: number;
  workedDays: number;
  nightOutsAce: number;
  nightOutsBaarda: number;
  mileageDelta: number | null;
}

export function calculateWeeklyTotals(
  days: DaysMap,
  includeBreaksInTotalPoa: boolean,
  mileageStart = '',
  mileageEnd = ''
): WeeklyTotals {
  let totalNetMinutes = 0;
  let totalDutyMinutes = 0;
  let totalBreakMinutes = 0;
  let totalPoaOnlyMinutes = 0;
  let workedDays = 0;
  let nightOutsAce = 0;
  let nightOutsBaarda = 0;

  for (const key of DAY_KEYS) {
    const day = days[key];
    const duty = calculateDutyMinutes(day);
    const net = calculateNetMinutes(day);
    const brk = parseDurationToMinutes(day.breakTaken) ?? 0;
    const poa = parseDurationToMinutes(day.poa) ?? 0;

    if (duty !== null) {
      totalDutyMinutes += duty;
      workedDays += 1;
    }
    if (net !== null) {
      totalNetMinutes += net;
    }
    totalBreakMinutes += brk;
    totalPoaOnlyMinutes += poa;

    if (day.nightOutAce === 'YES') nightOutsAce += 1;
    if (day.nightOutBaarda === 'Y') nightOutsBaarda += 1;
  }

  const totalPoaMinutes = totalPoaOnlyMinutes + totalBreakMinutes;
  void includeBreaksInTotalPoa;

  const startNum = Number(mileageStart.replace(/[^\d.]/g, ''));
  const endNum = Number(mileageEnd.replace(/[^\d.]/g, ''));
  const hasStart = mileageStart.trim() !== '' && !Number.isNaN(startNum);
  const hasEnd = mileageEnd.trim() !== '' && !Number.isNaN(endNum);
  const mileageDelta = hasStart && hasEnd && endNum >= startNum ? endNum - startNum : null;

  return {
    totalNetMinutes: Math.min(10080, totalNetMinutes),
    totalDutyMinutes: Math.min(10080, totalDutyMinutes),
    totalBreakMinutes: Math.min(10080, totalBreakMinutes),
    totalPoaOnlyMinutes: Math.min(10080, totalPoaOnlyMinutes),
    totalPoaMinutes: Math.min(10080, totalPoaMinutes),
    workedDays,
    nightOutsAce,
    nightOutsBaarda,
    mileageDelta,
  };
}

/**
 * Returns the most recent Sunday in YYYY-MM-DD format (since Ace/Baarda weeks start on Sun).
 */
export function getCurrentWeekSundayISO(refDate = new Date()): string {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const dayOfWeek = d.getDay(); // 0 = Sun
  d.setDate(d.getDate() - dayOfWeek);
  return toISODate(d);
}

export function toISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function snapToSundayISO(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return getCurrentWeekSundayISO();
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - dt.getDay());
  return toISODate(dt);
}

export function addDaysToISO(iso: string, days: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : getCurrentWeekSundayISO();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toISODate(dt);
}

export function formatIsoToUKDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function getDayDateDDMM(weekCommencingISO: string, dayKey: DayKey): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekCommencingISO)) return '';
  const [y, m, d] = weekCommencingISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const sundayOffset = dt.getDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
  const offset = DAY_KEYS.indexOf(dayKey);
  dt.setDate(dt.getDate() - sundayOffset + offset);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function buildEmptyDaysMap(weekCommencingISO: string): DaysMap {
  return {
    sun: createEmptyDay(getDayDateDDMM(weekCommencingISO, 'sun')),
    mon: createEmptyDay(getDayDateDDMM(weekCommencingISO, 'mon')),
    tue: createEmptyDay(getDayDateDDMM(weekCommencingISO, 'tue')),
    wed: createEmptyDay(getDayDateDDMM(weekCommencingISO, 'wed')),
    thu: createEmptyDay(getDayDateDDMM(weekCommencingISO, 'thu')),
    fri: createEmptyDay(getDayDateDDMM(weekCommencingISO, 'fri')),
    sat: createEmptyDay(getDayDateDDMM(weekCommencingISO, 'sat')),
  };
}

export function createNewTimesheetId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `ts_${Date.now()}_${rand}`;
}

export function createBlankTimesheet(
  ownerId: string,
  profile: DriverProfile | null,
  weekCommencing = getCurrentWeekSundayISO()
): WeeklyTimesheet {
  return {
    id: createNewTimesheetId(),
    ownerId,
    weekCommencing,
    status: 'draft',
    employeeName: profile?.employeeName ?? '',
    signatureName: profile?.signatureName ?? (profile?.employeeName?.toUpperCase() ?? ''),
    signatureDataUrl: profile?.signatureDataUrl ?? '',
    agencyName: profile?.agencyName || DEFAULT_AGENCY.agencyName,
    agencyAddress: profile?.agencyAddress || DEFAULT_AGENCY.agencyAddress,
    agencyTel: profile?.agencyTel || DEFAULT_AGENCY.agencyTel,
    agencyFax: profile?.agencyFax || DEFAULT_AGENCY.agencyFax,
    agencyEmail: profile?.agencyEmail || DEFAULT_AGENCY.agencyEmail,
    vehicleReg: profile?.defaultVehicleReg ?? '',
    mileageStart: '',
    mileageEnd: '',
    additionalNotes: '',
    truckWashDate: '',
    trailerWashDate: '',
    trailerWashInternalDate: '',
    includeBreaksInTotalPoa: true,
    totalNetMinutes: 0,
    totalDutyMinutes: 0,
    totalPoaMinutes: 0,
    days: buildEmptyDaysMap(weekCommencing),
  };
}

/**
 * Sample timesheet matching the exact Rimantas Stankevicius data from the user's attached photos.
 * Triggered strictly via an explicit button click by the user.
 */
export function createSampleTimesheet(ownerId: string): WeeklyTimesheet {
  const weekCommencing = '2026-11-29';
  const days = buildEmptyDaysMap(weekCommencing);

  days.thu = {
    date: '03/12',
    startTime: '5:30',
    breakTaken: '45min',
    finishTime: '17:30',
    nightOutAce: 'YES',
    nightOutBaarda: 'Y',
    customerExpenses: '',
    customerName: 'BAARDA',
    customerSignature: '',
    otherComments: '',
    poa: '2h',
    route: 'YARD - RB - AYLSFORD - TEYNHAM',
    fridgeFront: '+1',
    fridgeRear: '+1',
    loadSecure: 'Y',
    fuelAdblue: '',
    baardaExpenses: '',
  };

  days.fri = {
    date: '04/12',
    startTime: '3:30',
    breakTaken: '45min',
    finishTime: '18:00',
    nightOutAce: 'YES',
    nightOutBaarda: 'N',
    customerExpenses: '',
    customerName: 'BAARDA',
    customerSignature: '',
    otherComments: '',
    poa: '2h 30min',
    route: 'TEYNHAM - SHERBURN - DARLINGTON - YARD',
    fridgeFront: '+10',
    fridgeRear: '+3',
    loadSecure: 'Y',
    fuelAdblue: '',
    baardaExpenses: '',
  };

  const totals = calculateWeeklyTotals(days, true, '105571', '106752');

  return {
    id: createNewTimesheetId(),
    ownerId,
    weekCommencing,
    status: 'draft',
    employeeName: 'Sample Driver',
    signatureName: '',
    ...DEFAULT_AGENCY,
    vehicleReg: 'AB24 CDE',
    mileageStart: '105571',
    mileageEnd: '106752',
    additionalNotes: '',
    truckWashDate: '',
    trailerWashDate: '',
    trailerWashInternalDate: '',
    includeBreaksInTotalPoa: true,
    totalNetMinutes: totals.totalNetMinutes,
    totalDutyMinutes: totals.totalDutyMinutes,
    totalPoaMinutes: totals.totalPoaMinutes,
    days,
  };
}

export function calculateSheetProgress(sheet: WeeklyTimesheet): {
  percent: number;
  workedDays: number;
  signed: boolean;
} {
  let score = 0;
  if (sheet.employeeName.trim()) score += 15;
  if (sheet.vehicleReg.trim()) score += 10;
  if (sheet.mileageStart.trim()) score += 5;
  if (sheet.mileageEnd.trim()) score += 5;

  let workedDays = 0;
  for (const key of DAY_KEYS) {
    const d = sheet.days[key];
    if (d.startTime.trim() && d.finishTime.trim()) workedDays += 1;
  }
  score += Math.min(5, workedDays) * 10;

  const signed = Boolean(sheet.signatureDataUrl?.startsWith('data:image/png;base64,'));
  if (signed) score += 15;

  return {
    percent: Math.min(100, Math.round(score)),
    workedDays,
    signed,
  };
}

function formatLiveDayMonthFromDigits(digits: string): string {
  const capped = digits.slice(0, 4);
  if (!capped) return '';
  if (capped.length <= 2) return capped;
  return `${capped.slice(0, 2)}/${capped.slice(2)}`;
}

/**
 * Enforces digits-only DD/MM entry with automatic "/" formatting and digit-first deletion.
 */
export function applyDayMonthInputEdit(prevValue: string, nextRaw: string): string {
  if (!nextRaw) return '';

  const prevDigits = prevValue.replace(/\D/g, '');
  const nextDigits = nextRaw.replace(/\D/g, '');

  if (nextRaw.length < prevValue.length && nextDigits === prevDigits) {
    if (!prevDigits) return '';
    if (nextRaw.endsWith('/')) {
      return nextRaw.slice(0, -1);
    }
    return formatLiveDayMonthFromDigits(prevDigits.slice(0, -1));
  }

  if (nextDigits === prevDigits) {
    if (/^\d{1,2}\/$/.test(nextRaw) && !prevValue.includes('/')) {
      return nextRaw;
    }
    return prevValue;
  }

  return formatLiveDayMonthFromDigits(nextDigits);
}

/**
 * Normalizes flexible DD/MM input ("612", "0612", "6/12", "06.12") into "DD/MM".
 */
export function normalizeDayMonthInput(raw: string): string {
  const cleaned = raw.trim().replace(/[.\-\s]/g, '/');
  if (!cleaned) return '';

  let d: number | null = null;
  let m: number | null = null;

  if (/^\d{1,2}\/\d{1,2}$/.test(cleaned)) {
    const [dStr, mStr] = cleaned.split('/');
    d = Number(dStr);
    m = Number(mStr);
  } else {
    const digits = cleaned.replace(/\D/g, '').slice(0, 4);
    if (digits.length === 4) {
      d = Number(digits.slice(0, 2));
      m = Number(digits.slice(2, 4));
    } else if (digits.length === 3) {
      d = Number(digits.slice(0, 1));
      m = Number(digits.slice(1, 3));
    } else {
      return cleaned;
    }
  }

  if (d === null || m === null || Number.isNaN(d) || Number.isNaN(m)) {
    return '';
  }

  const day = Math.min(31, Math.max(1, d));
  const month = Math.min(12, Math.max(1, m));
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

/**
 * Finds the most recent saved timesheet before the active sheet that has a Mileage End value.
 */
export function getPreviousWeekEndMileage(
  timesheets: WeeklyTimesheet[],
  activeSheet: WeeklyTimesheet
): {mileageEnd: string; weekCommencing: string} | null {
  const candidates = timesheets
    .filter(
      (s) =>
        s.id !== activeSheet.id &&
        s.mileageEnd.trim().length > 0 &&
        s.weekCommencing <= activeSheet.weekCommencing
    )
    .sort((a, b) => b.weekCommencing.localeCompare(a.weekCommencing));

  const fallback =
    candidates.length > 0
      ? candidates[0]
      : timesheets
          .filter((s) => s.id !== activeSheet.id && s.mileageEnd.trim().length > 0)
          .sort((a, b) => b.weekCommencing.localeCompare(a.weekCommencing))[0];

  if (!fallback) return null;
  return {
    mileageEnd: fallback.mileageEnd.trim(),
    weekCommencing: fallback.weekCommencing,
  };
}

