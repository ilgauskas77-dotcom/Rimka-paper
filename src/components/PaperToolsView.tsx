import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  Plus,
  RefreshCw,
  Save,
  Upload,
  User,
  UserCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import type {UpdateCheckResult} from '../hooks/usePWAInstall';
import {CloudSyncStatus, CloudUser} from '../lib/cloudflareDb';
import {DriverProfile, FIELD_LIMITS, WeeklyTimesheet} from '../types/timesheet';
import {COPY} from '../utils/i18n';
import {applyDurationInputEdit, formatIsoToUKDate, normalizeDurationInput} from '../utils/time';
import {resetViewportView} from '../utils/viewport';
import {APP_VERSION} from '../version';
import {AccountModal} from './AccountModal';
import {ArchiveView} from './ArchiveView';
import {SignaturePad} from './SignaturePad';
import {ViewportModalOverlay} from './ViewportModal';

export type PaperToolsSubTab = 'driver' | 'agency' | 'archive';
type OpenCard = 'driver' | 'weeks' | 'agency' | 'help' | null;

interface PaperToolsViewProps {
  initialTab?: PaperToolsSubTab;
  profile: DriverProfile;
  onSaveProfile: (next: DriverProfile) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<number>;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstallPWA: () => Promise<boolean>;
  needRefresh: boolean;
  checkingUpdate: boolean;
  applyingUpdate?: boolean;
  lastCheckResult: UpdateCheckResult;
  onCheckUpdates: () => Promise<void>;
  onApplyUpdate: (subTab?: PaperToolsSubTab) => Promise<void>;
  timesheets: WeeklyTimesheet[];
  activeSheetId: string | null;
  onSelectSheet: (sheet: WeeklyTimesheet) => void;
  onCreateNewWeek: () => void;
  onLoadSample: () => void;
  onDuplicateSheet: (sheet: WeeklyTimesheet) => void;
  onDeleteSheet: (id: string) => void;
  cloudStatus: CloudSyncStatus;
  cloudConnected: boolean;
  lastSyncedAt: string | null;
  cloudUser: CloudUser | null;
  onPushCloud: () => Promise<void>;
  onPullCloud: () => Promise<boolean>;
  onLoginCloud: (email: string, password: string) => Promise<{ok: true} | {ok: false; error: string}>;
  onRegisterCloud: (
    email: string,
    password: string
  ) => Promise<{ok: true; recoveryCode?: string} | {ok: false; error: string}>;
  onResetPasswordCloud: (
    email: string,
    recoveryCode: string,
    newPassword: string
  ) => Promise<{ok: true; recoveryCode?: string} | {ok: false; error: string}>;
  onRegenerateRecoveryCode: () => Promise<
    {ok: true; recoveryCode: string} | {ok: false; error: string}
  >;
  onLogoutCloud: () => Promise<void>;
  onOpenHowTo: () => void;
}

export const PaperToolsView: React.FC<PaperToolsViewProps> = ({
  initialTab = 'driver',
  profile,
  onSaveProfile,
  onExportBackup,
  onImportBackup,
  isInstallable,
  isInstalled,
  isIOS,
  onInstallPWA,
  needRefresh,
  checkingUpdate,
  applyingUpdate = false,
  lastCheckResult,
  onCheckUpdates,
  onApplyUpdate,
  timesheets,
  activeSheetId,
  onSelectSheet,
  onCreateNewWeek,
  onLoadSample,
  onDuplicateSheet,
  onDeleteSheet,
  cloudStatus,
  cloudConnected,
  lastSyncedAt,
  cloudUser,
  onPushCloud,
  onPullCloud,
  onLoginCloud,
  onRegisterCloud,
  onResetPasswordCloud,
  onRegenerateRecoveryCode,
  onLogoutCloud,
  onOpenHowTo,
}) => {
  const t = COPY;
  const [openCard, setOpenCard] = useState<OpenCard>(null);
  const [archiveOpen, setArchiveOpen] = useState<boolean>(initialTab === 'archive');
  const [draft, setDraft] = useState<DriverProfile>(profile);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialTab === 'archive') {
      setArchiveOpen(true);
    }
  }, [initialTab]);

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  useEffect(() => {
    resetViewportView({force: true});
  }, [openCard, archiveOpen, showAccount, showIOSModal]);

  const updateDraft = (next: DriverProfile) => {
    setDraft(next);
    onSaveProfile(next);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await onImportBackup(file);
      setImportMsg(`Imported ${count} week${count === 1 ? '' : 's'}.`);
    } catch {
      setImportMsg('Invalid backup JSON file.');
    } finally {
      e.target.value = '';
      setTimeout(() => setImportMsg(null), 3500);
    }
  };

  const inputCls =
    'w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600';

  const driverSummary = [
    draft.employeeName.trim(),
    draft.defaultVehicleReg.trim(),
    draft.defaultCustomer.trim(),
    draft.defaultBreak.trim(),
  ]
    .filter(Boolean)
    .join(' · ');

  const latestWeek = timesheets[0];

  if (archiveOpen) {
    return (
      <div className="h-[min(64dvh,calc(100dvh-13rem))] max-w-5xl mx-auto w-full flex flex-col gap-2.5 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3 py-2">
          <button
            type="button"
            onClick={() => setArchiveOpen(false)}
            className="h-9 inline-flex items-center gap-1.5 px-3 text-xs sm:text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Tools</span>
          </button>
          <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white pr-1">
            Saved Weeks ({timesheets.length})
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">
          <ArchiveView
            timesheets={timesheets}
            activeId={activeSheetId}
            onSelect={onSelectSheet}
            onCreateNew={onCreateNewWeek}
            onLoadSample={onLoadSample}
            onDuplicate={onDuplicateSheet}
            onDelete={onDeleteSheet}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto w-full space-y-2.5">
        {/* Card 1: Driver Details & Account */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenCard((c) => (c === 'driver' ? null : 'driver'))}
            aria-expanded={openCard === 'driver'}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900 flex items-center justify-center shrink-0">
                {cloudUser ? (
                  <UserCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <User className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-1.5">
                  <span>Driver Details &amp; Account</span>
                  {cloudUser && <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {driverSummary || 'Name, vehicle reg, customer, break & signature'}
                  {cloudUser ? ` · ${cloudUser.email}` : ''}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                openCard === 'driver' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openCard === 'driver' && (
            <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
              {/* Driver Account & Cloud Sync Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                      cloudUser
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-900'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {cloudUser ? (
                      <UserCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <UserCircle2 className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-1.5">
                      <span>Driver Account</span>
                      {cloudUser && (
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {cloudUser
                        ? `${cloudUser.email} · ${
                            cloudStatus === 'syncing' ? 'Syncing…' : 'Cloud sync active'
                          }`
                        : cloudConnected
                          ? 'Local mode · Sign in to sync across devices'
                          : 'Local device mode'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAccount(true)}
                  className="shrink-0 h-8 inline-flex items-center gap-1 px-2.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span>{cloudUser ? 'Account' : 'Sign In'}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>

              <form onSubmit={handleSave} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t.employeeName}
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.employeeName}
                      value={draft.employeeName}
                      placeholder="Enter driver's name"
                      onChange={(e) => {
                        const nextName = e.target.value;
                        updateDraft({
                          ...draft,
                          employeeName: nextName,
                          signatureName: nextName.toUpperCase(),
                        });
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Default {t.vehicleReg}
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.vehicleReg}
                      value={draft.defaultVehicleReg}
                      placeholder="Enter REG number"
                      onChange={(e) =>
                        updateDraft({...draft, defaultVehicleReg: e.target.value.toUpperCase()})
                      }
                      className={`${inputCls} font-mono uppercase placeholder:normal-case placeholder:font-sans`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Default Customer
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.defaultCustomer}
                      value={draft.defaultCustomer}
                      placeholder="Enter customer"
                      onChange={(e) => updateDraft({...draft, defaultCustomer: e.target.value})}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Default Break
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={FIELD_LIMITS.timeStr}
                      value={draft.defaultBreak}
                      placeholder="0h 45min"
                      onChange={(e) =>
                        updateDraft({
                          ...draft,
                          defaultBreak: applyDurationInputEdit(draft.defaultBreak, e.target.value),
                        })
                      }
                      onBlur={() => {
                        const norm = normalizeDurationInput(draft.defaultBreak);
                        if (norm !== draft.defaultBreak) {
                          updateDraft({...draft, defaultBreak: norm});
                        }
                      }}
                      className={`${inputCls} font-mono tabular-nums [word-spacing:-0.28em]`}
                    />
                  </div>
                </div>

                <SignaturePad
                  label="Default Signature"
                  size="md"
                  value={draft.signatureDataUrl || ''}
                  onChange={(dataUrl) => updateDraft({...draft, signatureDataUrl: dataUrl})}
                />

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-emerald-700 text-white hover:opacity-90 cursor-pointer"
                  >
                    {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{savedNotice ? t.profileSaved : t.saveProfile}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>

        {/* Card 2: Saved Weeks, Backup & Install App */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenCard((c) => (c === 'weeks' ? null : 'weeks'))}
            aria-expanded={openCard === 'weeks'}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center shrink-0">
                <FolderOpen className="w-4 h-4 text-slate-700 dark:text-slate-200" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-2">
                  <span>Saved Weeks, Backup &amp; Install</span>
                  <span className="px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {timesheets.length}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {importMsg ||
                    (latestWeek
                      ? `Latest: ${formatIsoToUKDate(latestWeek.weekCommencing)} · Weeks, JSON backup & install`
                      : 'Open saved weeks, JSON backup or install app')}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                openCard === 'weeks' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openCard === 'weeks' && (
            <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setArchiveOpen(true)}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-emerald-700 text-white hover:opacity-90 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Open Saved Weeks ({timesheets.length})</span>
                </button>
                <button
                  type="button"
                  onClick={onCreateNewWeek}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.newWeek}</span>
                </button>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Backup (JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Backup (JSON)</span>
                </button>
                {!isInstalled && isInstallable && (
                  <button
                    type="button"
                    onClick={() => void onInstallPWA()}
                    className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl bg-emerald-700 text-white hover:bg-emerald-600 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.installApp}</span>
                  </button>
                )}
                {!isInstalled && !isInstallable && isIOS && (
                  <button
                    type="button"
                    onClick={() => setShowIOSModal(true)}
                    className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>iPhone Guide</span>
                  </button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => void handleImportFile(e)}
                />
              </div>
              {importMsg && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {importMsg}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Card 3: Agency Details */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenCard((c) => (c === 'agency' ? null : 'agency'))}
            aria-expanded={openCard === 'agency'}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4 text-slate-700 dark:text-slate-200" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                  Agency Details
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {draft.agencyName || 'ACE RECRUITMENT LTD'}
                  {draft.agencyEmail ? ` · ${draft.agencyEmail}` : ''}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                openCard === 'agency' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openCard === 'agency' && (
            <form
              onSubmit={handleSave}
              className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Agency Name
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.agencyName}
                    value={draft.agencyName}
                    onChange={(e) => updateDraft({...draft, agencyName: e.target.value})}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Payroll Email
                  </label>
                  <input
                    type="email"
                    maxLength={FIELD_LIMITS.agencyEmail}
                    value={draft.agencyEmail}
                    onChange={(e) => updateDraft({...draft, agencyEmail: e.target.value})}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Postal Address
                  </label>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.agencyAddress}
                    value={draft.agencyAddress}
                    onChange={(e) => updateDraft({...draft, agencyAddress: e.target.value})}
                    className={`${inputCls} resize-none`}
                  />
                </div>
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Telephone
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.agencyTel}
                      value={draft.agencyTel}
                      onChange={(e) => updateDraft({...draft, agencyTel: e.target.value})}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Fax
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.agencyFax}
                      value={draft.agencyFax}
                      onChange={(e) => updateDraft({...draft, agencyFax: e.target.value})}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-xl bg-slate-900 dark:bg-emerald-700 text-white hover:opacity-90 cursor-pointer"
                >
                  {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savedNotice ? t.profileSaved : t.saveProfile}</span>
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Card 4: How to Use & App Update */}
        <section
          aria-label="How to Use and App Update"
          className={`rounded-2xl overflow-hidden border transition-colors ${
            needRefresh
              ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
              : lastCheckResult === 'updated'
                ? 'bg-emerald-50/40 dark:bg-emerald-950/15 border-emerald-200 dark:border-emerald-900/70'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <button
            type="button"
            onClick={() => setOpenCard((c) => (c === 'help' ? null : 'help'))}
            aria-expanded={openCard === 'help'}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  needRefresh || lastCheckResult === 'updated'
                    ? 'bg-emerald-100/80 dark:bg-emerald-950/60 border-emerald-300/80 dark:border-emerald-800'
                    : 'bg-sky-50 dark:bg-sky-950/50 border-sky-200/70 dark:border-sky-900'
                }`}
              >
                <BookOpen
                  className={`w-4 h-4 ${
                    needRefresh || lastCheckResult === 'updated'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-sky-700 dark:text-sky-400'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight flex items-center gap-1.5">
                  <span>How to Use &amp; App Update</span>
                  {needRefresh && !applyingUpdate && (
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {applyingUpdate
                    ? 'Installing latest version…'
                    : needRefresh
                      ? 'Update ready · Guide & app update'
                      : lastCheckResult === 'updated'
                        ? `Updated to v${APP_VERSION} · User guide & updates`
                        : `v${APP_VERSION} · User guide & check for updates`}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                openCard === 'help' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openCard === 'help' && (
            <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <button
                type="button"
                onClick={onOpenHowTo}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BookOpen className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      How to Use Guide
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Bottom bar, voice dictation, Undo/Clear &amp; PDF share tips
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                disabled={checkingUpdate || applyingUpdate}
                onClick={() => void (needRefresh ? onApplyUpdate('driver') : onCheckUpdates())}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 disabled:opacity-70 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {lastCheckResult === 'updated' && !needRefresh && !checkingUpdate ? (
                    <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <RefreshCw
                      className={`w-4 h-4 shrink-0 ${checkingUpdate || applyingUpdate ? 'animate-spin' : ''} ${
                        needRefresh
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {applyingUpdate
                        ? 'Updating…'
                        : needRefresh
                          ? 'Update Ready'
                          : lastCheckResult === 'updated'
                            ? 'App Updated'
                            : 'App Update'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {applyingUpdate
                        ? 'Installing latest version…'
                        : needRefresh
                          ? 'New version ready · Tap Update'
                          : checkingUpdate
                            ? 'Checking for updates…'
                            : lastCheckResult === 'updated'
                              ? `Updated to v${APP_VERSION} · Up to date`
                              : lastCheckResult === 'latest'
                                ? `v${APP_VERSION} · Up to date`
                                : `v${APP_VERSION} · Check for latest updates`}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl ${
                    needRefresh
                      ? 'bg-emerald-700 text-white'
                      : lastCheckResult === 'updated'
                        ? 'border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900'
                  }`}
                >
                  {applyingUpdate
                    ? 'Updating…'
                    : needRefresh
                      ? t.updateAction
                      : checkingUpdate
                        ? 'Checking…'
                        : lastCheckResult === 'latest' || lastCheckResult === 'updated'
                          ? t.upToDate
                          : 'Check'}
                </span>
              </button>
            </div>
          )}
        </section>

      {showAccount && (
        <AccountModal
          user={cloudUser}
          cloudConnected={cloudConnected}
          cloudStatus={cloudStatus}
          lastSyncedAt={lastSyncedAt}
          onLogin={onLoginCloud}
          onRegister={onRegisterCloud}
          onResetPassword={onResetPasswordCloud}
          onRegenerateRecovery={onRegenerateRecoveryCode}
          onLogout={onLogoutCloud}
          onPushCloud={onPushCloud}
          onPullCloud={onPullCloud}
          onClose={() => setShowAccount(false)}
        />
      )}

      {showIOSModal && (
        <ViewportModalOverlay
          onClose={() => setShowIOSModal(false)}
          ariaLabelledBy="ios-guide-title"
          className="bg-black/50 p-4"
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 id="ios-guide-title" className="text-base font-semibold text-slate-900 dark:text-white">
                {t.iosGuideTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t.iosGuideStep1}</p>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t.iosGuideStep2}</p>
          </div>
        </ViewportModalOverlay>
      )}
    </div>
  );
};
