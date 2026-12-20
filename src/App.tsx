import {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  FileSpreadsheet,
  FileText,
  FolderDown,
  LayoutGrid,
  Maximize2,
  MessageCircle,
  Moon,
  Plus,
  Printer,
  Share2,
  Sun,
  Undo2,
  UserCheck,
  UserCircle2,
  WifiOff,
  Wrench,
  X,
  ZoomIn,
} from 'lucide-react';
import {MobileDayCardView} from './components/MobileDayCardView';
import type {PaperFormView, ZoomMode} from './components/PaperSheetView';
import type {PaperToolsSubTab} from './components/PaperToolsView';
import {QuickDockTab, QuickMenuDrawer} from './components/QuickMenuDrawer';
import {useAppAutoUpdate, useOnlineStatus, usePWAInstall} from './hooks/usePWAInstall';
import {
  CloudSyncStatus,
  CloudUser,
  MAX_CLOUD_ACCOUNTS,
  checkCloudflareDbHealth,
  getCloudSession,
  getLastSyncTimestamp,
  getOrCreateSyncKey,
  loginCloudAccount,
  logoutCloudAccount,
  pullFromCloudflareDb,
  pushToCloudflareDb,
  regenerateCloudRecoveryCode,
  registerCloudAccount,
  resetCloudPassword,
} from './lib/cloudflareDb';
import {idbReadProfile, idbReadTimesheets} from './lib/idbStore';
import {
  LOCAL_OWNER_ID,
  loadLocalProfile,
  loadLocalTimesheets,
  persistLocalTimesheets,
  saveLocalProfile,
  saveTimesheetsSnapshot,
} from './lib/localStore';
import {
  DAY_KEYS,
  DAY_LABELS_ACE,
  DayKey,
  DriverProfile,
  WeeklyTimesheet,
  createEmptyDay,
} from './types/timesheet';
import {tapHaptic} from './utils/haptics';
import {COPY} from './utils/i18n';
import {
  addDaysToISO,
  applyDayDefaultsOnEdit,
  calculateWeeklyTotals,
  createBlankTimesheet,
  createNewTimesheetId,
  createSampleTimesheet,
  formatDuration,
  formatIsoToUKDate,
  getCurrentTimeHHMM,
  getCurrentWeekSundayISO,
  getDayDateDDMM,
  getPreviousDayKey,
  getPreviousWeekEndMileage,
  getTodayDDMM,
  getTodayDayKey,
  isDayWorked,
  normalizeTimeInput,
  snapToSundayISO,
} from './utils/time';
import {CheckTarget, PreSubmitCheckResult, runPreSubmitCheck} from './utils/validation';
import {resetViewportView} from './utils/viewport';

const PaperSheetView = lazy(() =>
  import('./components/PaperSheetView').then((m) => ({default: m.PaperSheetView}))
);
const PreSubmitCheckModal = lazy(() =>
  import('./components/PreSubmitCheckModal').then((m) => ({default: m.PreSubmitCheckModal}))
);
const PaperToolsView = lazy(() =>
  import('./components/PaperToolsView').then((m) => ({default: m.PaperToolsView}))
);
const PaperHowToModal = lazy(() =>
  import('./components/PaperHowToModal').then((m) => ({default: m.PaperHowToModal}))
);
const AccountModal = lazy(() =>
  import('./components/AccountModal').then((m) => ({default: m.AccountModal}))
);

type DockPanel = 'week' | 'undo' | 'tools' | 'pdf' | null;
type HoldDockTab = QuickDockTab | 'zoom';

const MAX_UNDO_STEPS = 35;

function applyProfileDefaultsToDraft(
  sheet: WeeklyTimesheet,
  prev: DriverProfile | null,
  next: DriverProfile
): WeeklyTimesheet {
  if (sheet.status !== 'draft') return sheet;
  const shouldUpdate = (current: string | undefined, prevDefault: string | undefined) => {
    const cur = (current ?? '').trim();
    const oldDef = (prevDefault ?? '').trim();
    return cur === '' || (prev !== null && cur === oldDef);
  };

  const prevSig = prev ? prev.signatureName || prev.employeeName.toUpperCase() : '';
  const nextSigDefault = next.signatureName || next.employeeName.toUpperCase();

  const nextEmployeeName = shouldUpdate(sheet.employeeName, prev?.employeeName)
    ? next.employeeName
    : sheet.employeeName;
  const nextSignatureName = shouldUpdate(sheet.signatureName, prevSig)
    ? nextSigDefault
    : sheet.signatureName;
  const nextSignatureDataUrl =
    !sheet.signatureDataUrl || (prev !== null && sheet.signatureDataUrl === prev.signatureDataUrl)
      ? next.signatureDataUrl ?? ''
      : sheet.signatureDataUrl;
  const nextVehicleReg = shouldUpdate(sheet.vehicleReg, prev?.defaultVehicleReg)
    ? next.defaultVehicleReg
    : sheet.vehicleReg;
  const nextAgencyName = shouldUpdate(sheet.agencyName, prev?.agencyName)
    ? next.agencyName
    : sheet.agencyName;
  const nextAgencyAddress = shouldUpdate(sheet.agencyAddress, prev?.agencyAddress)
    ? next.agencyAddress
    : sheet.agencyAddress;
  const nextAgencyTel = shouldUpdate(sheet.agencyTel, prev?.agencyTel)
    ? next.agencyTel
    : sheet.agencyTel;
  const nextAgencyFax = shouldUpdate(sheet.agencyFax, prev?.agencyFax)
    ? next.agencyFax
    : sheet.agencyFax;
  const nextAgencyEmail = shouldUpdate(sheet.agencyEmail, prev?.agencyEmail)
    ? next.agencyEmail
    : sheet.agencyEmail;

  let daysChanged = false;
  const nextDays = {...sheet.days};
  for (const key of DAY_KEYS) {
    const day = sheet.days[key];
    if (!isDayWorked(day)) continue;
    const nextCustomer = shouldUpdate(day.customerName, prev?.defaultCustomer)
      ? next.defaultCustomer
      : day.customerName;
    const nextBreak = shouldUpdate(day.breakTaken, prev?.defaultBreak)
      ? next.defaultBreak
      : day.breakTaken;
    if (nextCustomer !== day.customerName || nextBreak !== day.breakTaken) {
      daysChanged = true;
      nextDays[key] = {
        ...day,
        customerName: nextCustomer,
        breakTaken: nextBreak,
      };
    }
  }

  const headerChanged =
    nextEmployeeName !== sheet.employeeName ||
    nextSignatureName !== sheet.signatureName ||
    nextSignatureDataUrl !== sheet.signatureDataUrl ||
    nextVehicleReg !== sheet.vehicleReg ||
    nextAgencyName !== sheet.agencyName ||
    nextAgencyAddress !== sheet.agencyAddress ||
    nextAgencyTel !== sheet.agencyTel ||
    nextAgencyFax !== sheet.agencyFax ||
    nextAgencyEmail !== sheet.agencyEmail;

  if (!headerChanged && !daysChanged) return sheet;

  const updated: WeeklyTimesheet = {
    ...sheet,
    employeeName: nextEmployeeName,
    signatureName: nextSignatureName,
    signatureDataUrl: nextSignatureDataUrl,
    vehicleReg: nextVehicleReg,
    agencyName: nextAgencyName,
    agencyAddress: nextAgencyAddress,
    agencyTel: nextAgencyTel,
    agencyFax: nextAgencyFax,
    agencyEmail: nextAgencyEmail,
    days: daysChanged ? nextDays : sheet.days,
  };

  if (!daysChanged) return updated;

  const totals = calculateWeeklyTotals(
    updated.days,
    updated.includeBreaksInTotalPoa,
    updated.mileageStart,
    updated.mileageEnd
  );
  return {
    ...updated,
    totalNetMinutes: totals.totalNetMinutes,
    totalDutyMinutes: totals.totalDutyMinutes,
    totalPoaMinutes: totals.totalPoaMinutes,
  };
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('rs_timesheet_theme') === 'dark';
  });

  const [toolsSubTab, setToolsSubTab] = useState<PaperToolsSubTab>(() => {
    if (typeof window !== 'undefined') {
      const sub = new URLSearchParams(window.location.search).get('_subtab');
      if (sub === 'driver' || sub === 'agency' || sub === 'archive') return sub;
    }
    return 'driver';
  });

  const [viewMode, setViewMode] = useState<'paper' | 'card'>(() => {
    try {
      const saved = localStorage.getItem('rs_timesheet_view_mode');
      if (saved === 'card' || saved === 'paper') return saved;
      if (typeof window !== 'undefined' && window.innerWidth < 640) return 'card';
      return 'paper';
    } catch {
      return 'paper';
    }
  });
  const [selectedDayKey, setSelectedDayKey] = useState<DayKey>(() => getTodayDayKey());
  const [focusRequest, setFocusRequest] = useState<{target: CheckTarget; nonce: number} | null>(
    null
  );
  const [pendingShare, setPendingShare] = useState<{
    action: 'share' | 'whatsapp';
    scope: PaperFormView;
    result: PreSubmitCheckResult;
  } | null>(null);
  const [showHoldTip, setShowHoldTip] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rs_timesheet_hold_tip_seen') !== '1';
    } catch {
      return false;
    }
  });
  const drawerDragStartYRef = useRef<number | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [newWeekOpen, setNewWeekOpen] = useState(false);
  const [newWeekDate, setNewWeekDate] = useState<string>(() => getCurrentWeekSundayISO());
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastCanUndo, setToastCanUndo] = useState<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  // One-handed bottom dock controls
  const [formView, setFormView] = useState<PaperFormView>('both');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [pinchZoom, setPinchZoom] = useState<number>(1);
  const [fitScale, setFitScale] = useState<number>(1);
  const [dockPanel, setDockPanel] = useState<DockPanel>(() => {
    if (typeof window !== 'undefined') {
      const returnTab = new URLSearchParams(window.location.search).get('_tab');
      if (returnTab === 'tools') return 'tools';
    }
    return null;
  });
  const [quickPanel, setQuickPanel] = useState<QuickDockTab | null>(null);
  const [holdingTab, setHoldingTab] = useState<HoldDockTab | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{x: number; y: number} | null>(null);
  const suppressClickTabRef = useRef<HoldDockTab | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pdfExportScope, setPdfExportScope] = useState<PaperFormView>('both');
  const dockRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('rs_timesheet_view_mode', viewMode);
    } catch {
      // Ignore storage errors
    }
  }, [viewMode]);

  const dismissHoldTip = useCallback(() => {
    setShowHoldTip(false);
    try {
      localStorage.setItem('rs_timesheet_hold_tip_seen', '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleDrawerDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    drawerDragStartYRef.current = e.clientY;
  };
  const handleDrawerDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawerDragStartYRef.current !== null && e.clientY - drawerDragStartYRef.current > 48) {
      setDockPanel(null);
    }
    drawerDragStartYRef.current = null;
  };

  const [profile, setProfile] = useState<DriverProfile>(() => loadLocalProfile());
  const [timesheets, setTimesheets] = useState<WeeklyTimesheet[]>(() => loadLocalTimesheets());
  const [activeSheet, setActiveSheet] = useState<WeeklyTimesheet>(() => {
    const loadedProfile = loadLocalProfile();
    const existing = loadLocalTimesheets();
    if (existing.length > 0) {
      return applyProfileDefaultsToDraft(existing[0], null, loadedProfile);
    }
    return createBlankTimesheet(LOCAL_OWNER_ID, loadedProfile);
  });

  // Undo history stack scoped to current sheet
  const [undoStack, setUndoStack] = useState<WeeklyTimesheet[]>([]);
  const lastUndoBurstRef = useRef<{sheetId: string; fieldKey: string; at: number} | null>(null);
  const activeSheetRef = useRef(activeSheet);
  activeSheetRef.current = activeSheet;

  // Optional Cloudflare D1 cloud sync + driver account session
  const [syncKey] = useState<string>(() => getOrCreateSyncKey());
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [cloudConnected, setCloudConnected] = useState<boolean>(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('unconfigured');
  const [registrationOpen, setRegistrationOpen] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => getLastSyncTimestamp());
  const syncTimerRef = useRef<number | null>(null);
  const skipNextAutoPushRef = useRef(true);

  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();
  useAppAutoUpdate();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('rs_timesheet_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    setZoomMode('fit');
    setPinchZoom(1);
    resetViewportView({force: true});
  }, [showHowTo, showAccount, newWeekOpen, isFullscreen, activeSheet.id]);

  // Preload PDF exporter chunk in background so Share / WhatsApp / Download stays inside iOS user gesture
  useEffect(() => {
    const id = window.setTimeout(() => {
      void import('./utils/pdfExport');
    }, 600);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (dockPanel !== 'undo') {
      setConfirmClear(false);
    }
  }, [dockPanel]);

  // Close open bottom dock panel or quick menu on outside tap or Escape (ignore nested dialog overlays)
  useEffect(() => {
    if (!dockPanel && !quickPanel) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[role="dialog"], [data-modal-overlay="true"]')) return;
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setDockPanel(null);
        setQuickPanel(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showHowTo && !showAccount && !newWeekOpen) {
        setDockPanel(null);
        setQuickPanel(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dockPanel, quickPanel, showHowTo, showAccount, newWeekOpen]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleNavReset = () => resetViewportView({blur: true, force: true});
    window.addEventListener('popstate', handleNavReset);
    window.addEventListener('hashchange', handleNavReset);
    window.addEventListener('pageshow', handleNavReset);
    return () => {
      window.removeEventListener('popstate', handleNavReset);
      window.removeEventListener('hashchange', handleNavReset);
      window.removeEventListener('pageshow', handleNavReset);
    };
  }, []);

  const pendingSheetsRef = useRef<WeeklyTimesheet[] | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const hasEditedRef = useRef(false);
  const quotaWarnedRef = useRef(false);
  const shortcutHandledRef = useRef(false);
  const timesheetsRef = useRef(timesheets);
  timesheetsRef.current = timesheets;
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSheetsRef.current;
    if (!pending) return;
    pendingSheetsRef.current = null;
    const ok = saveTimesheetsSnapshot(pending);
    if (!ok && !quotaWarnedRef.current) {
      quotaWarnedRef.current = true;
      setToastMsg('Local storage full — safely saved in extended archive');
      setToastCanUndo(false);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToastMsg(null);
      }, 4200);
    }
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPendingSave();
    };
    window.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushPendingSave);
    window.addEventListener('beforeunload', flushPendingSave);
    return () => {
      window.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushPendingSave);
      window.removeEventListener('beforeunload', flushPendingSave);
      flushPendingSave();
    };
  }, [flushPendingSave]);

  // Recover from IndexedDB mirror on boot if localStorage was empty or evicted
  useEffect(() => {
    let cancelled = false;
    const needsSheets = timesheetsRef.current.length === 0;
    const needsProfile =
      !profileRef.current.employeeName.trim() && !profileRef.current.signatureDataUrl;
    if (!needsSheets && !needsProfile) return;

    void (async () => {
      if (needsProfile) {
        const idbProf = await idbReadProfile();
        if (!cancelled && idbProf && !hasEditedRef.current) {
          setProfile(idbProf);
          saveLocalProfile(idbProf);
        }
      }
      if (needsSheets) {
        const idbSheets = await idbReadTimesheets();
        if (!cancelled && idbSheets && idbSheets.length > 0 && !hasEditedRef.current) {
          const sorted = [...idbSheets].sort((a, b) =>
            b.weekCommencing.localeCompare(a.weekCommencing)
          );
          setTimesheets(sorted);
          setActiveSheet(applyProfileDefaultsToDraft(sorted[0], null, profileRef.current));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistSheet = useCallback(
    (next: WeeklyTimesheet, immediate = false) => {
      hasEditedRef.current = true;
      setActiveSheet(next);
      setTimesheets((prev) => {
        const idx = prev.findIndex((item) => item.id === next.id);
        const normalized: WeeklyTimesheet = {
          ...next,
          ownerId: LOCAL_OWNER_ID,
        };
        const updated =
          idx >= 0
            ? prev.map((item) => (item.id === next.id ? normalized : item))
            : [normalized, ...prev];
        const needsSort =
          idx < 0 || prev[idx].weekCommencing !== normalized.weekCommencing;
        const ordered = needsSort
          ? [...updated].sort((a, b) => b.weekCommencing.localeCompare(a.weekCommencing))
          : updated;
        pendingSheetsRef.current = ordered;
        if (immediate) {
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
          }
          const ok = saveTimesheetsSnapshot(ordered);
          pendingSheetsRef.current = null;
          if (!ok && !quotaWarnedRef.current) {
            quotaWarnedRef.current = true;
          }
        } else {
          if (saveTimerRef.current !== null) {
            window.clearTimeout(saveTimerRef.current);
          }
          saveTimerRef.current = window.setTimeout(() => {
            saveTimerRef.current = null;
            flushPendingSave();
          }, 250);
        }
        return ordered;
      });
    },
    [flushPendingSave]
  );

  const handleSheetChange = useCallback(
    (next: WeeklyTimesheet, fieldKey = 'edit') => {
      const current = activeSheetRef.current;
      const now = Date.now();
      const isDiscrete = fieldKey.startsWith('discrete:');
      const last = lastUndoBurstRef.current;
      const sameFieldBurst =
        !isDiscrete &&
        last &&
        last.sheetId === current.id &&
        last.fieldKey === fieldKey &&
        now - last.at < 850;

      if (!sameFieldBurst) {
        const snapshot: WeeklyTimesheet = {
          ...current,
          days: {...current.days},
        };
        setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), snapshot]);
      }

      lastUndoBurstRef.current = {
        sheetId: next.id,
        fieldKey,
        at: isDiscrete ? 0 : now,
      };
      persistSheet(next, isDiscrete);
    },
    [persistSheet]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      lastUndoBurstRef.current = null;
      persistSheet(previous);
      return prev.slice(0, -1);
    });
  }, [persistSheet]);

  // Desktop Ctrl+Z / Cmd+Z shortcut when focus isn't inside an inline text field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== 'z') return;
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
        return;
      }
      if (undoStack.length > 0) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoStack.length, handleUndo]);

  const applyRemoteSnapshot = useCallback(
    (remote: {
      updatedAt: string | null;
      profile?: DriverProfile;
      timesheets?: WeeklyTimesheet[];
    }) => {
      skipNextAutoPushRef.current = true;
      if (remote.profile) {
        const saved = saveLocalProfile(remote.profile);
        setProfile(saved);
      }
      if (Array.isArray(remote.timesheets)) {
        const persisted = persistLocalTimesheets(
          remote.timesheets.map((s) => ({...s, ownerId: LOCAL_OWNER_ID}))
        );
        setTimesheets(persisted);
        if (persisted.length > 0) {
          setUndoStack([]);
          lastUndoBurstRef.current = null;
          setActiveSheet(persisted[0]);
        }
      }
      if (remote.updatedAt) setLastSyncedAt(remote.updatedAt);
    },
    []
  );

  // Detect Cloudflare D1 Pages Function & restore active driver session on startup
  useEffect(() => {
    let alive = true;
    void (async () => {
      const ok = await checkCloudflareDbHealth();
      if (!alive) return;
      setCloudConnected(ok);
      if (!ok) {
        setCloudStatus('unconfigured');
        return;
      }
      setCloudStatus('idle');
      const session = await getCloudSession();
      if (!alive) return;
      setRegistrationOpen(session.registrationOpen);
      if (session.user) {
        setCloudUser(session.user);
        setCloudStatus('syncing');
        try {
          const remote = await pullFromCloudflareDb('', true);
          if (!alive) return;
          if (remote?.found) {
            applyRemoteSnapshot(remote);
            setCloudStatus('synced');
          } else {
            setCloudStatus('idle');
          }
        } catch {
          if (alive) setCloudStatus('error');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [applyRemoteSnapshot]);

  const handlePushCloud = useCallback(async () => {
    if (!cloudConnected || !isOnline || !cloudUser) return;
    setCloudStatus('syncing');
    try {
      const ts = await pushToCloudflareDb(syncKey, {profile, timesheets, templates: []}, true);
      if (ts) {
        setLastSyncedAt(ts);
        setCloudStatus('synced');
      } else {
        setCloudStatus('idle');
      }
    } catch {
      setCloudStatus('error');
    }
  }, [cloudConnected, isOnline, syncKey, cloudUser, profile, timesheets]);

  const handlePullCloud = useCallback(async (): Promise<boolean> => {
    if (!cloudConnected || !isOnline || !cloudUser) return false;
    setCloudStatus('syncing');
    try {
      const remote = await pullFromCloudflareDb(syncKey, true);
      if (!remote || !remote.found) {
        setCloudStatus('idle');
        return false;
      }
      applyRemoteSnapshot(remote);
      setCloudStatus('synced');
      return true;
    } catch {
      setCloudStatus('error');
      return false;
    }
  }, [cloudConnected, isOnline, syncKey, cloudUser, applyRemoteSnapshot]);

  const handleLoginCloud = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ok: true} | {ok: false; error: string}> => {
      const res = await loginCloudAccount(email, password);
      if (!res.ok) return res;
      setCloudUser(res.user);
      setCloudStatus('syncing');
      try {
        const remote = await pullFromCloudflareDb('', true);
        if (remote?.found) {
          applyRemoteSnapshot(remote);
        } else {
          await pushToCloudflareDb('', {profile, timesheets, templates: []}, true);
        }
        setCloudStatus('synced');
      } catch {
        setCloudStatus('error');
      }
      return {ok: true};
    },
    [applyRemoteSnapshot, profile, timesheets]
  );

  const handleRegisterCloud = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ok: true; recoveryCode?: string} | {ok: false; error: string}> => {
      if (!registrationOpen) {
        return {
          ok: false,
          error: `Account limit reached (maximum ${MAX_CLOUD_ACCOUNTS} accounts allowed). Please sign in.`,
        };
      }
      const res = await registerCloudAccount(email, password);
      if (!res.ok) {
        if (res.limitReached) setRegistrationOpen(false);
        return res;
      }
      if (typeof res.registrationOpen === 'boolean') {
        setRegistrationOpen(res.registrationOpen);
      }
      setCloudUser(res.user);
      setCloudStatus('syncing');
      try {
        await pushToCloudflareDb('', {profile, timesheets, templates: []}, true);
        setCloudStatus('synced');
      } catch {
        setCloudStatus('error');
      }
      return {ok: true, recoveryCode: res.recoveryCode};
    },
    [profile, timesheets, registrationOpen]
  );

  const handleResetPasswordCloud = useCallback(
    async (
      email: string,
      recoveryCode: string,
      newPassword: string
    ): Promise<{ok: true; recoveryCode?: string} | {ok: false; error: string}> => {
      const res = await resetCloudPassword(email, recoveryCode, newPassword);
      if (!res.ok) return res;
      setCloudUser(res.user);
      setCloudStatus('syncing');
      try {
        const remote = await pullFromCloudflareDb('', true);
        if (remote?.found) applyRemoteSnapshot(remote);
        setCloudStatus('synced');
      } catch {
        setCloudStatus('error');
      }
      return {ok: true, recoveryCode: res.recoveryCode};
    },
    [applyRemoteSnapshot]
  );

  const handleLogoutCloud = useCallback(async () => {
    await logoutCloudAccount();
    setCloudUser(null);
    setCloudStatus(cloudConnected ? 'idle' : 'unconfigured');
  }, [cloudConnected]);

  // Debounced auto-push to Cloudflare D1 when signed in
  useEffect(() => {
    if (!cloudConnected || !isOnline || !cloudUser) return;
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      void handlePushCloud();
    }, 2200);
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [profile, timesheets, cloudConnected, isOnline, cloudUser, handlePushCloud]);

  const openSheetWithDefaults = (sheet: WeeklyTimesheet) => {
    const synced =
      sheet.status === 'draft' ? applyProfileDefaultsToDraft(sheet, null, profile) : sheet;
    setUndoStack([]);
    lastUndoBurstRef.current = null;
    if (synced !== sheet) {
      persistSheet(synced);
    } else {
      setActiveSheet(synced);
    }
    setDockPanel(null);
  };

  const showToast = useCallback((msg: string, options?: {undo?: boolean}) => {
    setToastMsg(msg);
    setToastCanUndo(Boolean(options?.undo));
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      setToastCanUndo(false);
    }, options?.undo ? 4200 : 2800);
  }, []);

  const handleCreateNewWeek = () => {
    const thisSunday = getCurrentWeekSundayISO();
    const activeSunday = snapToSundayISO(activeSheet.weekCommencing);
    const hasThisWeek = timesheets.some((s) => s.weekCommencing === thisSunday);
    const suggested = hasThisWeek
      ? addDaysToISO(activeSunday >= thisSunday ? activeSunday : thisSunday, 7)
      : thisSunday;
    setNewWeekDate(suggested);
    setDockPanel(null);
    setNewWeekOpen(true);
  };

  const handleStepActiveWeek = (deltaDays: number) => {
    if (activeSheet.status === 'submitted') {
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    const nextSunday = addDaysToISO(snapToSundayISO(activeSheet.weekCommencing), deltaDays);
    const nextDays = {...activeSheet.days};
    for (const dk of DAY_KEYS) {
      nextDays[dk] = {...nextDays[dk], date: getDayDateDDMM(nextSunday, dk)};
    }
    handleSheetChange(
      {...activeSheet, weekCommencing: nextSunday, days: nextDays},
      'discrete:weekCommencing'
    );
  };

  const confirmCreateNewWeek = (chosenIso: string) => {
    const sundayIso = snapToSundayISO(chosenIso);
    const blank = createBlankTimesheet(LOCAL_OWNER_ID, profile, sundayIso);
    setUndoStack([]);
    lastUndoBurstRef.current = null;
    persistSheet(blank);
    setNewWeekOpen(false);
    setDockPanel(null);
    showToast(`Started new week: Sun ${formatIsoToUKDate(sundayIso)}`);
  };

  const handleLoadSample = () => {
    const sample = createSampleTimesheet(LOCAL_OWNER_ID);
    setUndoStack([]);
    lastUndoBurstRef.current = null;
    persistSheet(sample);
    setDockPanel(null);
  };

  const handleDuplicate = (source: WeeklyTimesheet) => {
    const copy: WeeklyTimesheet = {
      ...source,
      id: createNewTimesheetId(),
      ownerId: LOCAL_OWNER_ID,
      status: 'draft',
      days: structuredClone(source.days),
    };
    setUndoStack([]);
    lastUndoBurstRef.current = null;
    persistSheet(copy);
    setDockPanel(null);
  };

  const handleDelete = (id: string) => {
    flushPendingSave();
    setTimesheets((prev) => {
      const remaining = persistLocalTimesheets(prev.filter((item) => item.id !== id));
      if (activeSheet.id === id) {
        setUndoStack([]);
        lastUndoBurstRef.current = null;
        setActiveSheet(remaining[0] ?? createBlankTimesheet(LOCAL_OWNER_ID, profile));
      }
      return remaining;
    });
  };

  const handleSaveProfile = (next: DriverProfile) => {
    const prevProfile = profile;
    const saved = saveLocalProfile(next);
    setProfile(saved);
    const syncedActive =
      activeSheet.status === 'draft'
        ? applyProfileDefaultsToDraft(activeSheet, prevProfile, saved)
        : activeSheet;
    if (syncedActive !== activeSheet) {
      setActiveSheet(syncedActive);
    }
    setTimesheets((prev) => {
      let changed = false;
      const updated = prev.map((item) => {
        if (item.id === syncedActive.id) {
          if (item !== syncedActive) changed = true;
          return syncedActive;
        }
        if (item.status === 'draft') {
          const syncedItem = applyProfileDefaultsToDraft(item, prevProfile, saved);
          if (syncedItem !== item) changed = true;
          return syncedItem;
        }
        return item;
      });
      return changed ? persistLocalTimesheets(updated) : prev;
    });
  };

  const handleSaveDefaultSignature = (dataUrl: string) => {
    const saved = saveLocalProfile({...profile, signatureDataUrl: dataUrl});
    setProfile(saved);
  };

  const isZoomedIn = zoomMode !== 'fit' || pinchZoom > 1.05;

  const handleSelectFormView = (next: PaperFormView) => {
    setFormView(next);
    setZoomMode('fit');
    setPinchZoom(1);
    setDockPanel(null);
    resetViewportView({blur: true});
  };

  const handleZoomStep = (delta: number) => {
    const curScale = Math.min(2, (zoomMode === 'fit' ? fitScale : 1) * pinchZoom);
    const targetScale = Math.max(
      fitScale,
      Math.min(2, Math.round((curScale + delta) * 100) / 100)
    );
    if (targetScale <= fitScale + 0.03) {
      setZoomMode('fit');
      setPinchZoom(1);
      resetViewportView({blur: true});
      return;
    }
    if (targetScale >= 0.96) {
      setZoomMode('actual');
      setPinchZoom(Math.max(1, Math.min(2, Math.round(targetScale * 100) / 100)));
      resetViewportView({blur: true, resetInnerScroll: false});
      return;
    }
    setZoomMode('fit');
    setPinchZoom(Math.max(1, Math.round((targetScale / fitScale) * 100) / 100));
    resetViewportView({blur: true, resetInnerScroll: false});
  };

  const handleClearActiveSheet = () => {
    if (activeSheet.status === 'submitted') {
      setDockPanel(null);
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    const nextDays = {...activeSheet.days};
    for (const dk of DAY_KEYS) {
      nextDays[dk] = createEmptyDay(getDayDateDDMM(activeSheet.weekCommencing, dk));
    }
    const clearedBase: WeeklyTimesheet = {
      ...activeSheet,
      mileageStart: '',
      mileageEnd: '',
      additionalNotes: '',
      truckWashDate: '',
      trailerWashDate: '',
      trailerWashInternalDate: '',
      days: nextDays,
    };
    const nextTotals = calculateWeeklyTotals(
      clearedBase.days,
      clearedBase.includeBreaksInTotalPoa,
      clearedBase.mileageStart,
      clearedBase.mileageEnd
    );
    handleSheetChange(
      {
        ...clearedBase,
        totalNetMinutes: nextTotals.totalNetMinutes,
        totalDutyMinutes: nextTotals.totalDutyMinutes,
        totalPoaMinutes: nextTotals.totalPoaMinutes,
      },
      'discrete:clear'
    );
    setConfirmClear(false);
    setDockPanel(null);
    showToast('Cleared days, notes & mileage');
  };

  const executePdfExport = async (
    action: 'share' | 'whatsapp' | 'files' | 'print',
    scope: PaperFormView
  ) => {
    flushPendingSave();
    resetViewportView({blur: true});
    if (action === 'print') {
      window.print();
      return;
    }
    const m = await import('./utils/pdfExport');
    if (action === 'share') {
      const res = await m.shareTimesheetPdf(activeSheet, scope);
      if (res === 'downloaded') showToast('PDF saved');
    } else if (action === 'whatsapp') {
      m.sendTimesheetWhatsApp(activeSheet, scope);
    } else if (action === 'files') {
      if (scope === 'ace') m.exportAcePdf(activeSheet);
      else if (scope === 'baarda') m.exportBaardaPdf(activeSheet);
      else m.exportCombinedPdf(activeSheet);
      showToast('PDF downloaded to Files');
    }
  };

  const handlePdfAction = async (action: 'share' | 'whatsapp' | 'files' | 'print') => {
    flushPendingSave();
    setDockPanel(null);
    if (action === 'share' || action === 'whatsapp') {
      const result = runPreSubmitCheck(activeSheet);
      if (!result.allReady) {
        setPendingShare({action, scope: pdfExportScope, result});
        return;
      }
    }
    await executePdfExport(action, pdfExportScope);
  };

  // 1-second long-press handlers for Quick Context Menus
  const HOLD_DURATION_MS = 1000;

  const cancelDockHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdOriginRef.current = null;
    setHoldingTab(null);
  }, []);

  const startDockHold = useCallback(
    (tab: HoldDockTab, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      cancelDockHold();
      suppressClickTabRef.current = null;
      holdOriginRef.current = {x: e.clientX, y: e.clientY};
      setHoldingTab(tab);
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        holdOriginRef.current = null;
        setHoldingTab(null);
        suppressClickTabRef.current = tab;
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(18);
          } catch {
            // Ignore unsupported vibrate errors
          }
        }
        setDockPanel(null);
        dismissHoldTip();
        if (tab === 'zoom') {
          setQuickPanel(null);
          setZoomMode('actual');
          setPinchZoom(2);
          resetViewportView({blur: true, resetInnerScroll: false});
        } else {
          setQuickPanel((prev) => (prev === tab ? null : tab));
        }
      }, HOLD_DURATION_MS);
    },
    [cancelDockHold]
  );

  const moveDockHold = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      const origin = holdOriginRef.current;
      if (!origin) return;
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 12) {
        cancelDockHold();
      }
    },
    [cancelDockHold]
  );

  const handleDockButtonClick = (tab: QuickDockTab, onNormalClick: () => void) => {
    if (suppressClickTabRef.current === tab) {
      suppressClickTabRef.current = null;
      return;
    }
    if (quickPanel === tab) {
      setQuickPanel(null);
      return;
    }
    setQuickPanel(null);
    onNormalClick();
  };

  const handleZoomButtonClick = () => {
    if (suppressClickTabRef.current === 'zoom') {
      suppressClickTabRef.current = null;
      return;
    }
    setDockPanel(null);
    setQuickPanel(null);
    if (zoomMode === 'fit' && pinchZoom <= 1.05) {
      setZoomMode('actual');
      setPinchZoom(1);
      resetViewportView({blur: true, resetInnerScroll: false});
    } else {
      setZoomMode('fit');
      setPinchZoom(1);
      resetViewportView({blur: true});
    }
  };

  const todayKey = getTodayDayKey();
  const prevDayKey = getPreviousDayKey(todayKey);

  const handleQuickClockToday = useCallback(
    (field: 'startTime' | 'finishTime') => {
      const sheet = activeSheetRef.current;
      if (sheet.status === 'submitted') {
        setQuickPanel(null);
        showToast('This week is locked. Duplicate it to edit.');
        return;
      }
      tapHaptic();
      const rawNow = getCurrentTimeHHMM();
      const now = normalizeTimeInput(rawNow) || rawNow;
      const curDay = sheet.days[todayKey];
      const patch = applyDayDefaultsOnEdit(curDay, {[field]: now}, profileRef.current);
      handleSheetChange(
        {
          ...sheet,
          days: {
            ...sheet.days,
            [todayKey]: {...curDay, ...patch},
          },
        },
        `discrete:quick_${field}`
      );
      setQuickPanel(null);
      showToast(
        `${field === 'startTime' ? 'Clocked in' : 'Clocked out'} (${DAY_LABELS_ACE[todayKey]}): ${now}`
      );
    },
    [todayKey, handleSheetChange, showToast]
  );

  // Handle PWA home-screen shortcuts (?action=clockin, ?view=card, ?action=pdf)
  useEffect(() => {
    if (shortcutHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const view = params.get('view');
    if (!action && !view) return;
    shortcutHandledRef.current = true;

    if (view === 'card') {
      setViewMode('card');
    } else if (view === 'paper') {
      setViewMode('paper');
    }
    if (action === 'clockin') {
      setViewMode('card');
      setSelectedDayKey(todayKey);
      const cur = activeSheetRef.current;
      if (cur.status !== 'submitted' && !cur.days[todayKey]?.startTime.trim()) {
        handleQuickClockToday('startTime');
      }
    } else if (action === 'pdf') {
      setDockPanel('pdf');
    }

    params.delete('action');
    params.delete('view');
    const qs = params.toString();
    const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', cleanUrl);
  }, [todayKey, handleQuickClockToday]);

  const handleQuickCopyPrevDay = () => {
    if (activeSheet.status === 'submitted') {
      setQuickPanel(null);
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    if (!prevDayKey) return;
    const src = activeSheet.days[prevDayKey];
    const dest = activeSheet.days[todayKey];
    handleSheetChange(
      {
        ...activeSheet,
        days: {
          ...activeSheet.days,
          [todayKey]: {
            ...dest,
            startTime: src.startTime,
            breakTaken: src.breakTaken,
            finishTime: src.finishTime,
            customerName: src.customerName,
            poa: src.poa,
            nightOutAce: src.nightOutAce,
            nightOutBaarda: src.nightOutBaarda,
          },
        },
      },
      'discrete:quickCopyPrevDay'
    );
    setQuickPanel(null);
    showToast(`Copied ${DAY_LABELS_ACE[prevDayKey]} → ${DAY_LABELS_ACE[todayKey]}`);
  };

  const handleQuickToggleLock = () => {
    const nextStatus = activeSheet.status === 'submitted' ? 'draft' : 'submitted';
    handleSheetChange({...activeSheet, status: nextStatus}, 'discrete:status');
    setQuickPanel(null);
    showToast(nextStatus === 'submitted' ? 'Week locked' : 'Week reopened as draft');
  };

  const handleUndoSteps = (steps: number) => {
    if (undoStack.length === 0) return;
    const count = Math.min(steps, undoStack.length);
    const targetIdx = undoStack.length - count;
    const targetSnapshot = undoStack[targetIdx];
    lastUndoBurstRef.current = null;
    persistSheet(targetSnapshot);
    setUndoStack((prev) => prev.slice(0, targetIdx));
    setQuickPanel(null);
    showToast(`Undid ${count} change${count === 1 ? '' : 's'}`);
  };

  const handleQuickClearToday = () => {
    if (activeSheet.status === 'submitted') {
      setQuickPanel(null);
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    const keptDate =
      activeSheet.days[todayKey]?.date || getDayDateDDMM(activeSheet.weekCommencing, todayKey);
    handleSheetChange(
      {
        ...activeSheet,
        days: {
          ...activeSheet.days,
          [todayKey]: createEmptyDay(keptDate),
        },
      },
      'discrete:clearToday'
    );
    setQuickPanel(null);
    showToast(`Cleared ${DAY_LABELS_ACE[todayKey]}`, {undo: true});
  };

  const handleQuickResetBreaks = () => {
    if (activeSheet.status === 'submitted') {
      setQuickPanel(null);
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    const defBreak = profile.defaultBreak.trim() || '45min';
    const nextDays = {...activeSheet.days};
    let updatedCount = 0;
    for (const dk of DAY_KEYS) {
      if (isDayWorked(nextDays[dk])) {
        nextDays[dk] = {...nextDays[dk], breakTaken: defBreak};
        updatedCount += 1;
      }
    }
    if (updatedCount > 0) {
      handleSheetChange({...activeSheet, days: nextDays}, 'discrete:resetBreaks');
    }
    setQuickPanel(null);
    showToast(
      updatedCount > 0
        ? `Reset ${updatedCount} break${updatedCount === 1 ? '' : 's'} to ${defBreak}`
        : 'No worked days to update'
    );
  };

  const handleQuickClearNotesAndWashes = () => {
    if (activeSheet.status === 'submitted') {
      setQuickPanel(null);
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    handleSheetChange(
      {
        ...activeSheet,
        additionalNotes: '',
        truckWashDate: '',
        trailerWashDate: '',
        trailerWashInternalDate: '',
      },
      'discrete:clearNotesWash'
    );
    setQuickPanel(null);
    showToast('Cleared notes & wash dates');
  };

  const handleQuickApplyProfileDefaults = () => {
    if (activeSheet.status === 'submitted') {
      setQuickPanel(null);
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    const synced = applyProfileDefaultsToDraft(activeSheet, null, profile);
    const nextDays = {...synced.days};
    for (const dk of DAY_KEYS) {
      const d = nextDays[dk];
      if (!isDayWorked(d)) continue;
      nextDays[dk] = {
        ...d,
        customerName: d.customerName.trim() ? d.customerName : profile.defaultCustomer,
        breakTaken: d.breakTaken.trim() ? d.breakTaken : profile.defaultBreak || '45min',
      };
    }
    handleSheetChange({...synced, days: nextDays}, 'discrete:applyDefaults');
    setQuickPanel(null);
    showToast('Applied driver defaults to sheet');
  };

  const handleQuickStampWashToday = (field: 'truckWashDate' | 'trailerWashDate') => {
    if (activeSheet.status === 'submitted') {
      setQuickPanel(null);
      showToast('This week is locked. Duplicate it to edit.');
      return;
    }
    const todayDDMM = getTodayDDMM();
    handleSheetChange({...activeSheet, [field]: todayDDMM}, `discrete:${field}`);
    setQuickPanel(null);
    showToast(`${field === 'truckWashDate' ? 'Truck' : 'Trailer'} wash set to ${todayDDMM}`);
  };

  const handleQuickPdfShare = async (scope: PaperFormView) => {
    setQuickPanel(null);
    const result = runPreSubmitCheck(activeSheet);
    if (!result.allReady) {
      setPendingShare({action: 'share', scope, result});
      return;
    }
    await executePdfExport('share', scope);
  };

  const handleQuickPdfDownloadBoth = async () => {
    setQuickPanel(null);
    resetViewportView({blur: true});
    const m = await import('./utils/pdfExport');
    m.exportCombinedPdf(activeSheet);
    showToast('PDF downloaded to Files');
  };

  const handleJumpToCheckTarget = (target: CheckTarget) => {
    setPendingShare(null);
    setViewMode('card');
    setFocusRequest({target, nonce: Date.now()});
  };

  const weeklyTotals = useMemo(
    () =>
      calculateWeeklyTotals(
        activeSheet.days,
        activeSheet.includeBreaksInTotalPoa,
        activeSheet.mileageStart,
        activeSheet.mileageEnd
      ),
    [
      activeSheet.days,
      activeSheet.includeBreaksInTotalPoa,
      activeSheet.mileageStart,
      activeSheet.mileageEnd,
    ]
  );

  const previousMileageEnd = useMemo(
    () => getPreviousWeekEndMileage(timesheets, activeSheet),
    [timesheets, activeSheet]
  );

  const recentRoutes = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const ordered = [activeSheet, ...timesheets];
    for (const sheet of ordered) {
      for (let i = DAY_KEYS.length - 1; i >= 0; i -= 1) {
        const raw = sheet.days[DAY_KEYS[i]]?.route?.trim();
        if (!raw) continue;
        const norm = raw.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        out.push(raw);
        if (out.length >= 8) return out;
      }
    }
    return out;
  }, [activeSheet, timesheets]);

  const todayEntry = activeSheet.days[todayKey];
  const quickClockAction: 'startTime' | 'finishTime' | 'done' = !todayEntry?.startTime.trim()
    ? 'startTime'
    : !todayEntry?.finishTime.trim()
      ? 'finishTime'
      : 'done';

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Compact Slim Top Header */}
      <header className="no-print shrink-0 pt-safe px-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="h-12 px-2.5 sm:px-5 max-w-[1600px] mx-auto flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setDockPanel(null);
                setQuickPanel(null);
              }}
              className="flex items-center gap-2 min-w-0 cursor-pointer"
            >
              <img
                src="/pwa-192x192.png"
                alt="RS Timesheet Paper"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-md object-cover shrink-0"
              />
              <div className="min-w-0 text-left">
                <div className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  RS Timesheet Paper
                </div>
                <div className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                  <span className="shrink-0">
                    Sun {formatIsoToUKDate(snapToSundayISO(activeSheet.weekCommencing))}
                  </span>
                  {activeSheet.employeeName && (
                    <span className="hidden sm:inline truncate">
                      · {activeSheet.employeeName}
                    </span>
                  )}
                  {activeSheet.vehicleReg && (
                    <span className="hidden md:inline shrink-0">· {activeSheet.vehicleReg}</span>
                  )}
                </div>
              </div>
            </button>
            <div className="flex items-center shrink-0">
              <button
                type="button"
                disabled={activeSheet.status === 'submitted'}
                onClick={() => {
                  tapHaptic(8);
                  handleStepActiveWeek(-7);
                }}
                aria-label="Previous week"
                title="Previous week"
                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activeSheet.status === 'submitted'}
                onClick={() => {
                  tapHaptic(8);
                  handleStepActiveWeek(7);
                }}
                aria-label="Next week"
                title="Next week"
                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDockPanel(null);
                setShowAccount(true);
              }}
              aria-label={cloudUser ? `Account (${cloudUser.email})` : 'Sign In'}
              title={cloudUser ? `${cloudUser.email} · Account` : 'Sign In to Driver Account'}
              className={`h-9 inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
                cloudUser
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {cloudUser ? (
                <UserCheck className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <UserCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{cloudUser ? 'Account' : 'Sign In'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? COPY.themeLight : COPY.themeDark}
              title={darkMode ? COPY.themeLight : COPY.themeDark}
              className="h-9 inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5 shrink-0" /> : <Moon className="w-3.5 h-3.5 shrink-0" />}
              <span>{darkMode ? COPY.themeLight : COPY.themeDark}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Stage — Compact Live Summary + Paper / Day Card View */}
      <main className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] py-2 sm:py-2.5 sm:px-4 max-w-[1600px] w-full mx-auto">
        {!isFullscreen && (
          <div className="no-print shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center gap-1.5 min-w-0 font-mono tabular-nums text-[11px] sm:text-xs text-slate-700 dark:text-slate-200">
              <span className="font-bold text-slate-900 dark:text-white whitespace-nowrap">
                {weeklyTotals.workedDays}d
              </span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="font-semibold whitespace-nowrap [word-spacing:-0.25em]">
                {formatDuration(weeklyTotals.totalNetMinutes, '0min')}
              </span>
              {weeklyTotals.mileageDelta !== null && (
                <>
                  <span className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>
                  <span className="hidden sm:inline text-emerald-700 dark:text-emerald-400 font-semibold whitespace-nowrap">
                    {weeklyTotals.mileageDelta.toLocaleString()} mi
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={activeSheet.status === 'submitted' && quickClockAction !== 'done'}
                onClick={() => {
                  if (quickClockAction === 'done') {
                    setViewMode('card');
                    setSelectedDayKey(todayKey);
                    showToast(`${DAY_LABELS_ACE[todayKey]} shift already logged`);
                    return;
                  }
                  handleQuickClockToday(quickClockAction);
                }}
                className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg disabled:opacity-40 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                  quickClockAction === 'done'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                }`}
              >
                {quickClockAction === 'done' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="sm:hidden">
                  {quickClockAction === 'startTime'
                    ? 'Start'
                    : quickClockAction === 'finishTime'
                      ? 'Finish'
                      : 'Done'}
                </span>
                <span className="hidden sm:inline">
                  {quickClockAction === 'startTime'
                    ? 'Start Now'
                    : quickClockAction === 'finishTime'
                      ? 'Finish Now'
                      : 'Today Done'}
                </span>
              </button>

              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setViewMode('card')}
                  aria-pressed={viewMode === 'card'}
                  className={`min-h-[30px] px-1.5 sm:px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    viewMode === 'card'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">Card</span>
                  <span className="hidden sm:inline">Day Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('paper')}
                  aria-pressed={viewMode === 'paper'}
                  className={`min-h-[30px] px-1.5 sm:px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                    viewMode === 'paper'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Paper</span>
                </button>
              </div>

              {viewMode === 'paper' && (
                <button
                  type="button"
                  onClick={() => setIsFullscreen(true)}
                  aria-label="Full screen paper view"
                  title="Full Screen"
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-hidden">
          {viewMode === 'card' && !isFullscreen ? (
            <MobileDayCardView
              sheet={activeSheet}
              profile={profile}
              selectedDay={selectedDayKey}
              onSelectDay={setSelectedDayKey}
              previousMileageEnd={previousMileageEnd}
              recentRoutes={recentRoutes}
              focusRequest={focusRequest}
              onChange={handleSheetChange}
              onDuplicate={() => handleDuplicate(activeSheet)}
              onDayCleared={(dayLabel) => showToast(`Cleared ${dayLabel}`, {undo: true})}
            />
          ) : (
            <Suspense
              fallback={
                <div className="h-full w-full flex items-center justify-center text-xs font-medium text-slate-500 dark:text-slate-400">
                  Loading paper view…
                </div>
              }
            >
              <PaperSheetView
                sheet={activeSheet}
                profile={profile}
                formView={formView}
                zoomMode={zoomMode}
                pinchZoom={pinchZoom}
                onZoomModeChange={setZoomMode}
                onPinchZoomChange={setPinchZoom}
                onFitScaleChange={setFitScale}
                onZoomStep={handleZoomStep}
                onChange={handleSheetChange}
                onDuplicate={() => handleDuplicate(activeSheet)}
                onSaveDefaultSignature={handleSaveDefaultSignature}
                isFullscreen={isFullscreen}
                onFullscreenChange={setIsFullscreen}
                previousMileageEnd={previousMileageEnd}
                canUndo={undoStack.length > 0}
                onUndo={handleUndo}
              />
            </Suspense>
          )}
        </div>
      </main>

      {/* One-Handed Bottom Dock + Upward Action Panels */}
      <div
        ref={dockRef}
        className="no-print relative shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe px-safe z-30"
      >
        {/* Upward Action Drawers */}
        {dockPanel === 'week' && (
          <div className="sheet-panel-enter absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[calc(100%-1rem)] max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5">
            <div
              onPointerDown={handleDrawerDragStart}
              onPointerUp={handleDrawerDragEnd}
              onPointerCancel={() => {
                drawerDragStartYRef.current = null;
              }}
              className="touch-none -mx-1 px-1 pb-0.5 cursor-grab active:cursor-grabbing"
            >
              <div
                aria-hidden="true"
                className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-2"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Week &amp; Paper Form
                </span>
                <button
                  type="button"
                  onClick={() => setDockPanel(null)}
                  aria-label="Close"
                  className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
              <button
                type="button"
                disabled={activeSheet.status === 'submitted'}
                onClick={() => handleStepActiveWeek(-7)}
                aria-label="Previous week"
                title="Previous week"
                className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="text-center min-w-0 px-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Week Commencing (Sunday)
                </div>
                <div className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white truncate">
                  Sun {formatIsoToUKDate(snapToSundayISO(activeSheet.weekCommencing))}
                </div>
              </div>
              <button
                type="button"
                disabled={activeSheet.status === 'submitted'}
                onClick={() => handleStepActiveWeek(7)}
                aria-label="Next week"
                title="Next week"
                className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center cursor-pointer shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleCreateNewWeek}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white flex items-center justify-center gap-2 text-sm font-semibold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{COPY.newWeek}</span>
            </button>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['ace', 'Ace', 'Weekly Timesheet'],
                  ['baarda', 'Baarda', 'Daily Vehicle Log'],
                  ['both', 'Both', 'Ace + Baarda'],
                ] as const
              ).map(([val, title, sub]) => {
                const active = formView === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handleSelectFormView(val)}
                    className={`min-h-[54px] px-2.5 py-2 rounded-xl border text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-sm font-bold leading-tight">{title}</div>
                    <div className="text-[10px] opacity-75 mt-0.5 leading-tight">{sub}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {dockPanel === 'tools' && (
          <div className="sheet-panel-enter absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[calc(100%-1rem)] max-w-2xl max-h-[min(78dvh,calc(100dvh-8.75rem))] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 shadow-2xl flex flex-col overflow-hidden">
            <div
              onPointerDown={handleDrawerDragStart}
              onPointerUp={handleDrawerDragEnd}
              onPointerCancel={() => {
                drawerDragStartYRef.current = null;
              }}
              className="touch-none shrink-0 px-3.5 pt-2 pb-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 cursor-grab active:cursor-grabbing"
            >
              <div
                aria-hidden="true"
                className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-1.5"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Tools &amp; Settings
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDockPanel(null)}
                  aria-label="Close Tools"
                  className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="min-h-0 overflow-y-auto sheet-scroll p-2.5 sm:p-3">
              <Suspense
                fallback={
                  <div className="h-full w-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                    Loading Tools…
                  </div>
                }
              >
                <PaperToolsView
                  initialTab={toolsSubTab}
                  profile={profile}
                  onSaveProfile={handleSaveProfile}
                  isInstallable={pwa.isInstallable}
                  isInstalled={pwa.isInstalled}
                  onInstallPWA={pwa.install}
                  timesheets={timesheets}
                  activeSheetId={activeSheet.id}
                  onSelectSheet={openSheetWithDefaults}
                  onCreateNewWeek={handleCreateNewWeek}
                  onLoadSample={handleLoadSample}
                  onDuplicateSheet={handleDuplicate}
                  onDeleteSheet={handleDelete}
                  onOpenHowTo={() => setShowHowTo(true)}
                />
              </Suspense>
            </div>
          </div>
        )}

        {dockPanel === 'undo' && (
          <div className="sheet-panel-enter absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[calc(100%-1rem)] max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3.5 space-y-3">
            <div
              onPointerDown={handleDrawerDragStart}
              onPointerUp={handleDrawerDragEnd}
              onPointerCancel={() => {
                drawerDragStartYRef.current = null;
              }}
              className="touch-none -mx-1 px-1 pb-0.5 cursor-grab active:cursor-grabbing"
            >
              <div
                aria-hidden="true"
                className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-2"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Undo &amp; Clear
                </span>
                <button
                  type="button"
                  onClick={() => setDockPanel(null)}
                  aria-label="Close"
                  className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-700 text-white hover:opacity-90 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-between gap-3 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-sm font-semibold">
                <Undo2 className="w-4 h-4 shrink-0" />
                <span>Undo Last Change</span>
              </span>
              <span className="text-xs font-mono opacity-85">
                {undoStack.length > 0 ? `${undoStack.length} left` : 'Empty'}
              </span>
            </button>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              {confirmClear ? (
                <>
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                      <Eraser className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-tight">
                        Clear all days, notes &amp; mileage?
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Driver defaults &amp; signature stay saved.
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleClearActiveSheet}
                      className="min-h-[42px] px-3 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer"
                    >
                      Confirm Clear
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-950/50 flex items-center justify-between gap-2 text-sm font-semibold cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Eraser className="w-4 h-4 shrink-0" />
                    <span>Clear Sheet</span>
                  </span>
                  <span className="text-[11px] font-normal opacity-80">Days, notes &amp; mileage</span>
                </button>
              )}
            </div>
          </div>
        )}

        {dockPanel === 'pdf' && (
          <div className="sheet-panel-enter absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[calc(100%-1rem)] max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5">
            <div
              onPointerDown={handleDrawerDragStart}
              onPointerUp={handleDrawerDragEnd}
              onPointerCancel={() => {
                drawerDragStartYRef.current = null;
              }}
              className="touch-none -mx-1 px-1 pb-0.5 cursor-grab active:cursor-grabbing"
            >
              <div
                aria-hidden="true"
                className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-2"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  PDF &amp; Share
                </span>
                <button
                  type="button"
                  onClick={() => setDockPanel(null)}
                  aria-label="Close"
                  className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(
                [
                  ['ace', 'Ace PDF'],
                  ['baarda', 'Baarda PDF'],
                  ['both', 'Both PDF'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setPdfExportScope(val)}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    pdfExportScope === val
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handlePdfAction('share')}
                className="min-h-[52px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center gap-2 text-sm font-semibold shadow-sm cursor-pointer"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>Share PDF</span>
              </button>

              <button
                type="button"
                onClick={() => void handlePdfAction('whatsapp')}
                className="min-h-[52px] px-3 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white flex items-center justify-center gap-2 text-sm font-semibold shadow-sm cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => void handlePdfAction('files')}
                className="min-h-[52px] px-3 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white flex items-center justify-center gap-2 text-sm font-semibold shadow-sm cursor-pointer"
              >
                <FolderDown className="w-4 h-4 shrink-0" />
                <span>Save to Files</span>
              </button>

              <button
                type="button"
                onClick={() => void handlePdfAction('print')}
                className="min-h-[52px] px-3 py-2 rounded-xl bg-slate-900 dark:bg-black hover:bg-slate-800 text-white border border-slate-700/70 flex items-center justify-center gap-2 text-sm font-semibold shadow-sm cursor-pointer"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>Print PDF</span>
              </button>
            </div>
          </div>
        )}

        {quickPanel && (
          <QuickMenuDrawer
            tab={quickPanel}
            sheet={activeSheet}
            profile={profile}
            todayKey={todayKey}
            prevDayKey={prevDayKey}
            undoCount={undoStack.length}
            timesheetsCount={timesheets.length}
            cloudUser={cloudUser}
            cloudConnected={cloudConnected}
            onClose={() => setQuickPanel(null)}
            onClockInToday={() => handleQuickClockToday('startTime')}
            onClockOutToday={() => handleQuickClockToday('finishTime')}
            onCopyPrevDayToToday={handleQuickCopyPrevDay}
            onDuplicateWeek={() => {
              handleDuplicate(activeSheet);
              setQuickPanel(null);
              showToast('Duplicated week as draft');
            }}
            onToggleLockWeek={handleQuickToggleLock}
            onCreateNewWeek={() => {
              setQuickPanel(null);
              handleCreateNewWeek();
            }}
            onUndoSteps={handleUndoSteps}
            onClearTodayOnly={handleQuickClearToday}
            onResetAllBreaks={handleQuickResetBreaks}
            onClearNotesAndWashes={handleQuickClearNotesAndWashes}
            onOpenFullClear={() => {
              setQuickPanel(null);
              setDockPanel('undo');
              setConfirmClear(true);
            }}
            onApplyProfileDefaults={handleQuickApplyProfileDefaults}
            onStampWashToday={handleQuickStampWashToday}
            onOpenSavedWeeks={() => {
              setQuickPanel(null);
              setToolsSubTab('archive');
              setDockPanel('tools');
            }}
            onQuickSyncOrAccount={() => {
              setQuickPanel(null);
              if (cloudUser && cloudConnected) {
                void handlePushCloud().then(() => showToast('Synced to cloud account'));
              } else {
                setShowAccount(true);
              }
            }}
            onOpenHowTo={() => {
              setQuickPanel(null);
              setShowHowTo(true);
            }}
            onQuickPdfShare={(scope) => void handleQuickPdfShare(scope)}
            onQuickPdfWhatsApp={() => {
              setQuickPanel(null);
              void handlePdfAction('whatsapp');
            }}
            onQuickPdfDownloadBoth={() => void handleQuickPdfDownloadBoth()}
            onQuickPdfPrint={() => {
              setQuickPanel(null);
              void handlePdfAction('print');
            }}
          />
        )}

        {showHoldTip && dockPanel === null && quickPanel === null && (
          <button
            type="button"
            onClick={dismissHoldTip}
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-3 py-1 rounded-lg bg-slate-900/90 dark:bg-slate-800/95 text-white text-[10.5px] font-medium shadow-md whitespace-nowrap cursor-pointer"
          >
            Hold any dock button 1s for Quick Menu · Tap to hide
          </button>
        )}

        {/* 5-Button One-Handed Bottom Dock (Tap = Drawer · Hold 1s = Quick Menu) */}
        <nav aria-label="Paper navigation">
          <div className="max-w-2xl mx-auto grid grid-cols-5 h-[58px]">
            <button
              type="button"
              onPointerDown={(e) => startDockHold('week', e)}
              onPointerMove={moveDockHold}
              onPointerUp={cancelDockHold}
              onPointerCancel={cancelDockHold}
              onPointerLeave={cancelDockHold}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() =>
                handleDockButtonClick('week', () =>
                  setDockPanel((p) => (p === 'week' ? null : 'week'))
                )
              }
              aria-expanded={dockPanel === 'week' || quickPanel === 'week'}
              title="Tap for Week · Hold 1s for Quick Week"
              className={`relative overflow-hidden select-none min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                quickPanel === 'week' || dockPanel === 'week' || (dockPanel === null && quickPanel === null)
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {holdingTab === 'week' && (
                <span className="dock-hold-bar pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] bg-emerald-600 dark:bg-emerald-400" />
              )}
              <FileSpreadsheet
                className="w-[19px] h-[19px]"
                strokeWidth={
                  quickPanel === 'week' || dockPanel === 'week' || (dockPanel === null && quickPanel === null)
                    ? 2.4
                    : 1.8
                }
              />
              <span className="text-[10.5px] leading-none font-semibold">Week</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => startDockHold('undo', e)}
              onPointerMove={moveDockHold}
              onPointerUp={cancelDockHold}
              onPointerCancel={cancelDockHold}
              onPointerLeave={cancelDockHold}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() =>
                handleDockButtonClick('undo', () =>
                  setDockPanel((p) => (p === 'undo' ? null : 'undo'))
                )
              }
              aria-expanded={dockPanel === 'undo' || quickPanel === 'undo'}
              title="Tap for Undo/Clear · Hold 1s for Quick Undo"
              className={`relative overflow-hidden select-none min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                quickPanel === 'undo' || dockPanel === 'undo'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : undoStack.length > 0
                    ? 'text-slate-800 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {holdingTab === 'undo' && (
                <span className="dock-hold-bar pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] bg-emerald-600 dark:bg-emerald-400" />
              )}
              <Undo2
                className="w-[19px] h-[19px]"
                strokeWidth={quickPanel === 'undo' || dockPanel === 'undo' ? 2.4 : 2.0}
              />
              <span className="text-[10.5px] leading-none font-medium">
                {undoStack.length > 0 ? `Undo (${undoStack.length})` : 'Undo'}
              </span>
            </button>

            {viewMode === 'card' && !isFullscreen ? (
              <button
                type="button"
                onClick={() => {
                  setDockPanel(null);
                  setQuickPanel(null);
                  if (selectedDayKey !== todayKey) {
                    setSelectedDayKey(todayKey);
                    showToast(`Jumped to ${DAY_LABELS_ACE[todayKey]}`);
                  } else {
                    setViewMode('paper');
                  }
                }}
                title={selectedDayKey !== todayKey ? 'Jump to Today' : 'Switch to Paper View'}
                className="relative overflow-hidden select-none min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                {selectedDayKey !== todayKey ? (
                  <Calendar className="w-[19px] h-[19px]" strokeWidth={1.9} />
                ) : (
                  <FileText className="w-[19px] h-[19px]" strokeWidth={1.9} />
                )}
                <span className="text-[10.5px] leading-none font-medium">
                  {selectedDayKey !== todayKey ? 'Today' : 'Paper'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onPointerDown={(e) => startDockHold('zoom', e)}
                onPointerMove={moveDockHold}
                onPointerUp={cancelDockHold}
                onPointerCancel={cancelDockHold}
                onPointerLeave={cancelDockHold}
                onContextMenu={(e) => e.preventDefault()}
                onClick={handleZoomButtonClick}
                aria-pressed={isZoomedIn}
                title="Tap for 100% / Fit · Hold 1s for 200%"
                className={`relative overflow-hidden select-none min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  isZoomedIn
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {holdingTab === 'zoom' && (
                  <span className="dock-hold-bar pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] bg-emerald-600 dark:bg-emerald-400" />
                )}
                <ZoomIn
                  className="w-[19px] h-[19px] -scale-x-100"
                  strokeWidth={isZoomedIn ? 2.4 : 1.9}
                />
                <span
                  className={`text-[10.5px] leading-none ${isZoomedIn ? 'font-semibold' : 'font-medium'}`}
                >
                  Zoom
                </span>
              </button>
            )}

            <button
              type="button"
              onPointerDown={(e) => startDockHold('tools', e)}
              onPointerMove={moveDockHold}
              onPointerUp={cancelDockHold}
              onPointerCancel={cancelDockHold}
              onPointerLeave={cancelDockHold}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() =>
                handleDockButtonClick('tools', () => {
                  setToolsSubTab('driver');
                  setDockPanel((p) => (p === 'tools' ? null : 'tools'));
                })
              }
              aria-expanded={dockPanel === 'tools' || quickPanel === 'tools'}
              title="Tap for Tools · Hold 1s for Quick Tools"
              className={`relative overflow-hidden select-none min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                quickPanel === 'tools' || dockPanel === 'tools'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {holdingTab === 'tools' && (
                <span className="dock-hold-bar pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] bg-emerald-600 dark:bg-emerald-400" />
              )}
              <Wrench
                className="w-[19px] h-[19px]"
                strokeWidth={quickPanel === 'tools' || dockPanel === 'tools' ? 2.4 : 1.8}
              />
              <span
                className={`text-[10.5px] leading-none ${
                  quickPanel === 'tools' || dockPanel === 'tools' ? 'font-semibold' : 'font-medium'
                }`}
              >
                Tools
              </span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => startDockHold('pdf', e)}
              onPointerMove={moveDockHold}
              onPointerUp={cancelDockHold}
              onPointerCancel={cancelDockHold}
              onPointerLeave={cancelDockHold}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() =>
                handleDockButtonClick('pdf', () => {
                  setPdfExportScope(formView);
                  setDockPanel((p) => (p === 'pdf' ? null : 'pdf'));
                })
              }
              aria-expanded={dockPanel === 'pdf' || quickPanel === 'pdf'}
              title="Tap for PDF · Hold 1s for Quick PDF"
              className={`relative overflow-hidden select-none min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                quickPanel === 'pdf' || dockPanel === 'pdf'
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400'
              }`}
            >
              {holdingTab === 'pdf' && (
                <span className="dock-hold-bar pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] bg-indigo-600 dark:bg-indigo-400" />
              )}
              <Share2
                className="w-[19px] h-[19px]"
                strokeWidth={quickPanel === 'pdf' || dockPanel === 'pdf' ? 2.4 : 2.0}
              />
              <span className="text-[10.5px] leading-none font-semibold">PDF</span>
            </button>
          </div>
        </nav>
      </div>

      {newWeekOpen && (() => {
        const thisSunday = getCurrentWeekSundayISO();
        const nextSunday = addDaysToISO(thisSunday, 7);
        const weekAfterSunday = addDaysToISO(thisSunday, 14);
        const selectedSunday = snapToSundayISO(newWeekDate);
        const existingCount = timesheets.filter((s) => s.weekCommencing === selectedSunday).length;
        const presets = [
          {label: 'This Week', iso: thisSunday},
          {label: 'Next Week', iso: nextSunday},
          {label: '+2 Weeks', iso: weekAfterSunday},
        ];

        return (
          <div
            className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-week-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h2
                      id="new-week-title"
                      className="text-base font-bold text-slate-900 dark:text-white leading-tight"
                    >
                      Start New Week
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Current sheet stays saved in Tools → Saved Weeks
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNewWeekOpen(false)}
                  aria-label="Close"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Quick Select (Sunday Start)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {presets.map((p) => {
                    const active = selectedSunday === p.iso;
                    return (
                      <button
                        key={p.iso}
                        type="button"
                        onClick={() => setNewWeekDate(p.iso)}
                        className={`min-h-[46px] px-2 py-1.5 rounded-xl border text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-[11px] font-bold leading-tight">{p.label}</div>
                        <div className="text-[10.5px] font-mono tabular-nums opacity-80 mt-0.5">
                          {formatIsoToUKDate(p.iso).slice(0, 5)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Week Commencing (Sunday)
                </span>
                <div className="flex items-center justify-between gap-2 p-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setNewWeekDate(addDaysToISO(selectedSunday, -7))}
                    aria-label="Previous week"
                    className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <span className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    Sun {formatIsoToUKDate(selectedSunday)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNewWeekDate(addDaysToISO(selectedSunday, 7))}
                    aria-label="Next week"
                    className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {existingCount > 0 && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  Note: You already have {existingCount} saved sheet
                  {existingCount > 1 ? 's' : ''} for {formatIsoToUKDate(selectedSunday)}. Creating a
                  new one keeps the previous sheet in Saved Weeks.
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setNewWeekOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => confirmCreateNewWeek(selectedSunday)}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-sm font-semibold text-white shadow-sm cursor-pointer"
                >
                  Create Week
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {toastMsg && (
        <div
          role="status"
          className="no-print fixed top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-emerald-700 text-white px-3.5 py-2 text-xs sm:text-sm font-semibold shadow-lg whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
          {toastCanUndo && undoStack.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
                setToastMsg(null);
                setToastCanUndo(false);
                handleUndo();
              }}
              className="ml-1 px-2 py-0.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold underline underline-offset-2 cursor-pointer"
            >
              Undo
            </button>
          )}
        </div>
      )}

      {showHowTo && (
        <Suspense fallback={null}>
          <PaperHowToModal
            cloudConnected={cloudConnected}
            cloudUserEmail={cloudUser?.email ?? null}
            onClose={() => setShowHowTo(false)}
          />
        </Suspense>
      )}

      {pendingShare && (
        <Suspense fallback={null}>
          <PreSubmitCheckModal
            result={pendingShare.result}
            actionLabel={pendingShare.action === 'whatsapp' ? 'WhatsApp' : 'Share PDF'}
            onJumpToFix={handleJumpToCheckTarget}
            onShareAnyway={() => {
              const {action, scope} = pendingShare;
              setPendingShare(null);
              void executePdfExport(action, scope);
            }}
            onClose={() => setPendingShare(null)}
          />
        </Suspense>
      )}

      {showAccount && (
        <Suspense fallback={null}>
          <AccountModal
            user={cloudUser}
            cloudConnected={cloudConnected}
            cloudStatus={cloudStatus}
            lastSyncedAt={lastSyncedAt}
            registrationOpen={registrationOpen}
            maxAccounts={MAX_CLOUD_ACCOUNTS}
            onLogin={handleLoginCloud}
            onRegister={handleRegisterCloud}
            onResetPassword={handleResetPasswordCloud}
            onRegenerateRecovery={regenerateCloudRecoveryCode}
            onLogout={handleLogoutCloud}
            onPushCloud={handlePushCloud}
            onPullCloud={handlePullCloud}
            onClose={() => setShowAccount(false)}
          />
        </Suspense>
      )}

      {!isOnline && (
        <div className="no-print fixed bottom-16 left-3 z-50 flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-medium text-white shadow-md">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{COPY.offlineBanner}</span>
        </div>
      )}
    </div>
  );
}
