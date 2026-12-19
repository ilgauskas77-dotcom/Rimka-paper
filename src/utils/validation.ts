import {DAY_KEYS, DAY_LABELS_ACE, DayKey, WeeklyTimesheet} from '../types/timesheet';

export type CheckTarget =
  | {kind: 'header'; field: 'employeeName' | 'vehicleReg' | 'mileageStart' | 'mileageEnd'}
  | {kind: 'signature'}
  | {kind: 'day'; dayKey: DayKey; field: 'startTime' | 'finishTime'};

export interface PreSubmitCheckItem {
  id: string;
  label: string;
  detail: string;
  passed: boolean;
  target: CheckTarget;
}

export interface PreSubmitCheckResult {
  items: PreSubmitCheckItem[];
  missingCount: number;
  allReady: boolean;
}

export function runPreSubmitCheck(sheet: WeeklyTimesheet): PreSubmitCheckResult {
  const items: PreSubmitCheckItem[] = [];

  const hasName = sheet.employeeName.trim().length > 0;
  items.push({
    id: 'driver-name',
    label: 'Driver Name',
    detail: hasName ? sheet.employeeName.trim() : 'Enter driver name for Ace & Baarda headers',
    passed: hasName,
    target: {kind: 'header', field: 'employeeName'},
  });

  const hasReg = sheet.vehicleReg.trim().length > 0;
  items.push({
    id: 'vehicle-reg',
    label: 'Vehicle Reg',
    detail: hasReg ? sheet.vehicleReg.trim().toUpperCase() : 'Required on Baarda daily vehicle log',
    passed: hasReg,
    target: {kind: 'header', field: 'vehicleReg'},
  });

  const hasSignature = Boolean(sheet.signatureDataUrl?.startsWith('data:image/png;base64,'));
  items.push({
    id: 'driver-signature',
    label: 'Driver Signature',
    detail: hasSignature ? 'Handwritten signature added' : 'Sign the timesheet before sending',
    passed: hasSignature,
    target: {kind: 'signature'},
  });

  const hasMileageStart = sheet.mileageStart.trim().length > 0;
  const hasMileageEnd = sheet.mileageEnd.trim().length > 0;
  const startNum = Number(sheet.mileageStart.replace(/[^\d.]/g, ''));
  const endNum = Number(sheet.mileageEnd.replace(/[^\d.]/g, ''));
  const mileageOrderInvalid =
    hasMileageStart && hasMileageEnd && !Number.isNaN(startNum) && !Number.isNaN(endNum) && endNum < startNum;

  items.push({
    id: 'mileage-start',
    label: 'Mileage Start',
    detail: hasMileageStart ? sheet.mileageStart.trim() : 'Missing start odometer reading',
    passed: hasMileageStart,
    target: {kind: 'header', field: 'mileageStart'},
  });

  items.push({
    id: 'mileage-end',
    label: 'Mileage End',
    detail: !hasMileageEnd
      ? 'Missing end odometer reading'
      : mileageOrderInvalid
        ? `End (${sheet.mileageEnd.trim()}) is lower than Start (${sheet.mileageStart.trim()})`
        : sheet.mileageEnd.trim(),
    passed: hasMileageEnd && !mileageOrderInvalid,
    target: {kind: 'header', field: 'mileageEnd'},
  });

  let completeDays = 0;
  for (const dayKey of DAY_KEYS) {
    const day = sheet.days[dayKey];
    const hasStart = day.startTime.trim().length > 0;
    const hasFinish = day.finishTime.trim().length > 0;
    if (hasStart && hasFinish) {
      completeDays += 1;
    } else if (hasStart && !hasFinish) {
      items.push({
        id: `day-${dayKey}-finish`,
        label: `${DAY_LABELS_ACE[dayKey]} Finish Time`,
        detail: `Started at ${day.startTime.trim()}, finish time missing`,
        passed: false,
        target: {kind: 'day', dayKey, field: 'finishTime'},
      });
    } else if (!hasStart && hasFinish) {
      items.push({
        id: `day-${dayKey}-start`,
        label: `${DAY_LABELS_ACE[dayKey]} Start Time`,
        detail: `Finished at ${day.finishTime.trim()}, start time missing`,
        passed: false,
        target: {kind: 'day', dayKey, field: 'startTime'},
      });
    }
  }

  items.push({
    id: 'worked-days',
    label: 'Logged Shifts',
    detail:
      completeDays > 0
        ? `${completeDays} completed day${completeDays === 1 ? '' : 's'}`
        : 'No completed shift entered yet',
    passed: completeDays > 0,
    target: {kind: 'day', dayKey: DAY_KEYS[0], field: 'startTime'},
  });

  const missingCount = items.filter((item) => !item.passed).length;
  return {
    items,
    missingCount,
    allReady: missingCount === 0,
  };
}
