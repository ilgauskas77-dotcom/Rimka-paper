import {
  DAY_KEYS,
  DEFAULT_AGENCY,
  DriverProfile,
  FIELD_LIMITS,
  ShiftTemplate,
  WeeklyTimesheet,
} from '../types/timesheet';
import {calculateWeeklyTotals, normalizeDurationInput} from '../utils/time';
import {idbWriteProfile, idbWriteTimesheets} from './idbStore';

const SHEETS_KEY = 'rs_timesheet_sheets_v1';
const PROFILE_KEY = 'rs_timesheet_profile_v1';
const TEMPLATES_KEY = 'rs_timesheet_templates_v1';
export const LOCAL_OWNER_ID = 'local_driver';

const DURATION_STD_REGEX = /^(?:[1-9]\d{0,2}h(?: (?:0[1-9]|[1-5]\d)min)?|(?:0|[1-5]?\d)min)$/;

export function getDefaultProfile(): DriverProfile {
  return {
    ownerId: LOCAL_OWNER_ID,
    employeeName: '',
    signatureName: '',
    signatureDataUrl: '',
    defaultVehicleReg: '',
    defaultCustomer: 'BAARDA',
    defaultBreak: '45min',
    ...DEFAULT_AGENCY,
    language: 'en',
  };
}

export function loadLocalProfile(): DriverProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return getDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<DriverProfile>;
    const rawBreak = typeof parsed.defaultBreak === 'string' ? parsed.defaultBreak.trim() : '45min';
    const cleanBreak = !rawBreak
      ? '45min'
      : DURATION_STD_REGEX.test(rawBreak)
        ? rawBreak
        : normalizeDurationInput(rawBreak) || '45min';
    return {
      ...getDefaultProfile(),
      ...parsed,
      defaultBreak: cleanBreak,
      ownerId: LOCAL_OWNER_ID,
      language: 'en',
    };
  } catch {
    return getDefaultProfile();
  }
}

export function saveLocalProfile(profile: DriverProfile): DriverProfile {
  const clean: DriverProfile = {
    ownerId: LOCAL_OWNER_ID,
    employeeName: (profile.employeeName || '').slice(0, FIELD_LIMITS.employeeName),
    signatureName: (profile.signatureName || '').slice(0, FIELD_LIMITS.signatureName),
    signatureDataUrl:
      typeof profile.signatureDataUrl === 'string' &&
      profile.signatureDataUrl.startsWith('data:image/png;base64,') &&
      profile.signatureDataUrl.length <= 200_000
        ? profile.signatureDataUrl
        : '',
    defaultVehicleReg: (profile.defaultVehicleReg || '').slice(0, FIELD_LIMITS.vehicleReg),
    defaultCustomer: (profile.defaultCustomer || '').slice(0, FIELD_LIMITS.defaultCustomer),
    defaultBreak: (profile.defaultBreak || '').slice(0, FIELD_LIMITS.timeStr),
    agencyName: (profile.agencyName ?? DEFAULT_AGENCY.agencyName).slice(0, FIELD_LIMITS.agencyName),
    agencyAddress: (profile.agencyAddress ?? DEFAULT_AGENCY.agencyAddress).slice(
      0,
      FIELD_LIMITS.agencyAddress
    ),
    agencyTel: (profile.agencyTel || '').slice(0, FIELD_LIMITS.agencyTel),
    agencyFax: (profile.agencyFax || '').slice(0, FIELD_LIMITS.agencyFax),
    agencyEmail: (profile.agencyEmail || '').slice(0, FIELD_LIMITS.agencyEmail),
    language: 'en',
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(clean));
  } catch {
    // Fallback mirror in IndexedDB below still saves profile safely
  }
  void idbWriteProfile(clean);
  return clean;
}

export function loadLocalTimesheets(): WeeklyTimesheet[] {
  try {
    const raw = localStorage.getItem(SHEETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WeeklyTimesheet[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => s && typeof s.id === 'string' && s.days)
      .map((s) => {
        let changed = false;
        const nextDays = {...s.days};
        for (const k of DAY_KEYS) {
          const d = nextDays[k];
          if (!d) continue;
          const rawBreak = d.breakTaken?.trim() || '';
          const nextBreak =
            rawBreak && !DURATION_STD_REGEX.test(rawBreak)
              ? normalizeDurationInput(rawBreak) || d.breakTaken
              : d.breakTaken;
          const rawPoa = d.poa?.trim() || '';
          const nextPoa =
            rawPoa && !DURATION_STD_REGEX.test(rawPoa)
              ? normalizeDurationInput(rawPoa) || d.poa
              : d.poa;
          if (nextBreak !== d.breakTaken || nextPoa !== d.poa) {
            changed = true;
            nextDays[k] = {...d, breakTaken: nextBreak, poa: nextPoa};
          }
        }
        return changed ? {...s, days: nextDays} : s;
      })
      .sort((a, b) => b.weekCommencing.localeCompare(a.weekCommencing));
  } catch {
    return [];
  }
}

export function persistLocalTimesheets(sheets: WeeklyTimesheet[]): WeeklyTimesheet[] {
  const normalized = sheets
    .map((s) => {
      const totals = calculateWeeklyTotals(
        s.days,
        s.includeBreaksInTotalPoa,
        s.mileageStart,
        s.mileageEnd
      );
      return {
        ...s,
        ownerId: LOCAL_OWNER_ID,
        totalNetMinutes: totals.totalNetMinutes,
        totalDutyMinutes: totals.totalDutyMinutes,
        totalPoaMinutes: totals.totalPoaMinutes,
      };
    })
    .sort((a, b) => b.weekCommencing.localeCompare(a.weekCommencing));
  try {
    localStorage.setItem(SHEETS_KEY, JSON.stringify(normalized));
  } catch {
    // Mirror in IndexedDB handles large archives past the 5MB localStorage cap
  }
  void idbWriteTimesheets(normalized);
  return normalized;
}

/**
 * Fast debounced persistence that avoids recalculating totals for every historical week.
 * Returns false if localStorage hit its quota (data is still safely mirrored to IndexedDB).
 */
export function saveTimesheetsSnapshot(sheets: WeeklyTimesheet[]): boolean {
  let ok = true;
  try {
    localStorage.setItem(SHEETS_KEY, JSON.stringify(sheets));
  } catch {
    ok = false;
  }
  void idbWriteTimesheets(sheets);
  return ok;
}

export function loadLocalTemplates(): ShiftTemplate[] {
  try {
    const raw = localStorage.getItem(TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ShiftTemplate[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string' && t.days);
  } catch {
    return [];
  }
}

export function persistLocalTemplates(templates: ShiftTemplate[]): ShiftTemplate[] {
  const clean = templates.slice(0, 30);
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(clean));
  return clean;
}

export function createTemplateFromSheet(name: string, sheet: WeeklyTimesheet): ShiftTemplate {
  const cleanDays = structuredClone(sheet.days);
  // Strip specific week dates so loading into any future week preserves target week's dates
  for (const key of Object.keys(cleanDays) as (keyof typeof cleanDays)[]) {
    cleanDays[key].date = '';
    cleanDays[key].customerSignature = '';
  }
  return {
    id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim().slice(0, 60) || 'Shift Template',
    createdAt: new Date().toISOString(),
    vehicleReg: sheet.vehicleReg || '',
    includeBreaksInTotalPoa: sheet.includeBreaksInTotalPoa,
    days: cleanDays,
  };
}

export function exportBackupJson(
  profile: DriverProfile,
  sheets: WeeklyTimesheet[],
  templates: ShiftTemplate[] = []
): void {
  const payload = {
    app: 'RS Timesheet & Daily Vehicle Log',
    version: 2,
    exportedAt: new Date().toISOString(),
    profile,
    timesheets: sheets,
    templates,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `RS_Timesheet_Backup_${datePart}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseBackupJson(rawText: string): {
  profile?: DriverProfile;
  timesheets: WeeklyTimesheet[];
  templates: ShiftTemplate[];
} {
  const data = JSON.parse(rawText) as {
    profile?: DriverProfile;
    timesheets?: WeeklyTimesheet[];
    templates?: ShiftTemplate[];
  };
  if (!data || !Array.isArray(data.timesheets)) {
    throw new Error('Invalid backup file format.');
  }
  const validSheets = data.timesheets.filter(
    (s) => s && typeof s.id === 'string' && typeof s.weekCommencing === 'string' && s.days
  );
  const validTemplates = Array.isArray(data.templates)
    ? data.templates.filter(
        (t) => t && typeof t.id === 'string' && typeof t.name === 'string' && t.days
      )
    : [];
  return {
    profile: data.profile,
    timesheets: validSheets,
    templates: validTemplates,
  };
}
