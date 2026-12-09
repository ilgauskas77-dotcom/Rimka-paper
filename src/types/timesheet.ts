export type DayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export const DAY_KEYS: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const DAY_LABELS_ACE: Record<DayKey, string> = {
  sun: 'Sun',
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
};

export const DAY_LABELS_BAARDA: Record<DayKey, string> = {
  sun: 'Sun',
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thurs',
  fri: 'Fri',
  sat: 'Sat',
};

export const DAY_LABELS_LT: Record<DayKey, string> = {
  sun: 'Sek',
  mon: 'Pir',
  tue: 'Ant',
  wed: 'Tre',
  thu: 'Ket',
  fri: 'Pen',
  sat: 'Šeš',
};

export type NightOutAce = '' | 'YES' | 'NO';
export type YesNoShort = '' | 'Y' | 'N';
export type TimesheetStatus = 'draft' | 'submitted';
export type UILanguage = 'lt' | 'en';

export interface DayEntry {
  date: string; // DD/MM
  startTime: string; // H:MM or HH:MM
  breakTaken: string; // Duration e.g. 0h 45min, 1h 15min
  finishTime: string; // H:MM or HH:MM
  nightOutAce: NightOutAce;
  nightOutBaarda: YesNoShort;
  customerExpenses: string;
  customerName: string;
  customerSignature: string;
  otherComments: string;
  poa: string; // Duration e.g. 2h 00min, 2h 30min
  route: string;
  fridgeFront: string;
  fridgeRear: string;
  loadSecure: YesNoShort;
  fuelAdblue: string;
  baardaExpenses: string;
}

export type DaysMap = Record<DayKey, DayEntry>;

export interface DriverProfile {
  ownerId: string;
  employeeName: string;
  signatureName: string;
  signatureDataUrl?: string;
  defaultVehicleReg: string;
  defaultCustomer: string;
  defaultBreak: string;
  agencyName: string;
  agencyAddress: string;
  agencyTel: string;
  agencyFax: string;
  agencyEmail: string;
  language: UILanguage;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WeeklyTimesheet {
  id: string;
  ownerId: string;
  weekCommencing: string; // YYYY-MM-DD (Sunday)
  status: TimesheetStatus;
  employeeName: string;
  signatureName: string;
  signatureDataUrl?: string;
  agencyName: string;
  agencyAddress: string;
  agencyTel: string;
  agencyFax: string;
  agencyEmail: string;
  vehicleReg: string;
  mileageStart: string;
  mileageEnd: string;
  additionalNotes: string;
  truckWashDate: string;
  trailerWashDate: string;
  trailerWashInternalDate: string;
  includeBreaksInTotalPoa: boolean;
  totalNetMinutes: number;
  totalDutyMinutes: number;
  totalPoaMinutes: number;
  days: DaysMap;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShiftTemplate {
  id: string;
  name: string;
  createdAt: string;
  vehicleReg: string;
  includeBreaksInTotalPoa: boolean;
  days: DaysMap;
}

export const FIELD_LIMITS = {
  ownerId: 128,
  employeeName: 100,
  signatureName: 100,
  vehicleReg: 20,
  defaultCustomer: 80,
  timeStr: 12,
  agencyName: 100,
  agencyAddress: 200,
  agencyTel: 40,
  agencyFax: 40,
  agencyEmail: 120,
  mileage: 16,
  additionalNotes: 1000,
  washDate: 20,
  dayDate: 12,
  expenses: 40,
  customerName: 80,
  customerSignature: 80,
  otherComments: 240,
  route: 300,
  fridge: 16,
  fuelAdblue: 60,
} as const;

export const TIME_REGEX = /^([0-9]{1,2}:[0-5][0-9])?$/;

export const DEFAULT_AGENCY = {
  agencyName: 'ACE RECRUITMENT LTD',
  agencyAddress: '88 Station Lane\nFeatherstone\nWF7 5BB',
  agencyTel: '01977794082',
  agencyFax: '01977792452',
  agencyEmail: 'payroll@ace-recruitment.com',
};

export function createEmptyDay(date = ''): DayEntry {
  return {
    date,
    startTime: '',
    breakTaken: '',
    finishTime: '',
    nightOutAce: '',
    nightOutBaarda: '',
    customerExpenses: '',
    customerName: '',
    customerSignature: '',
    otherComments: '',
    poa: '',
    route: '',
    fridgeFront: '',
    fridgeRear: '',
    loadSecure: '',
    fuelAdblue: '',
    baardaExpenses: '',
  };
}
