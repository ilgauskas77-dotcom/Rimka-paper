import React, {useEffect, useState} from 'react';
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
  Save,
  User,
} from 'lucide-react';
import {DriverProfile, FIELD_LIMITS, WeeklyTimesheet} from '../types/timesheet';
import {COPY} from '../utils/i18n';
import {applyDurationInputEdit, formatIsoToUKDate, normalizeDurationInput} from '../utils/time';
import {resetViewportView} from '../utils/viewport';
import {ArchiveView} from './ArchiveView';
import {SignaturePad} from './SignaturePad';

export type PaperToolsSubTab = 'driver' | 'agency' | 'archive';
type OpenCard = 'driver' | 'agency' | 'weeks' | null;

interface PaperToolsViewProps {
  initialTab?: PaperToolsSubTab;
  profile: DriverProfile;
  onSaveProfile: (next: DriverProfile) => void;
  isInstallable: boolean;
  isInstalled: boolean;
  onInstallPWA: () => Promise<boolean>;
  timesheets: WeeklyTimesheet[];
  activeSheetId: string | null;
  onSelectSheet: (sheet: WeeklyTimesheet) => void;
  onCreateNewWeek: () => void;
  onLoadSample: () => void;
  onDuplicateSheet: (sheet: WeeklyTimesheet) => void;
  onDeleteSheet: (id: string) => void;
  onOpenHowTo: () => void;
}

export const PaperToolsView: React.FC<PaperToolsViewProps> = ({
  initialTab = 'driver',
  profile,
  onSaveProfile,
  isInstallable,
  isInstalled,
  onInstallPWA,
  timesheets,
  activeSheetId,
  onSelectSheet,
  onCreateNewWeek,
  onLoadSample,
  onDuplicateSheet,
  onDeleteSheet,
  onOpenHowTo,
}) => {
  const t = COPY;
  const [openCard, setOpenCard] = useState<OpenCard>(null);
  const [archiveOpen, setArchiveOpen] = useState<boolean>(initialTab === 'archive');
  const [draft, setDraft] = useState<DriverProfile>(profile);
  const [savedNotice, setSavedNotice] = useState(false);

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
  }, [openCard, archiveOpen]);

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
        {/* Card 1: Driver Details */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenCard((c) => (c === 'driver' ? null : 'driver'))}
            aria-expanded={openCard === 'driver'}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900 flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                  Driver Details
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {driverSummary || 'Name, vehicle reg, customer, break & signature'}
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
                      placeholder="45min"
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

        {/* Card 2: Agency Details */}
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

        {/* Card 3: Saved Weeks */}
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
                  <span>Saved Weeks</span>
                  <span className="px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {timesheets.length}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {latestWeek
                    ? `Latest: ${formatIsoToUKDate(latestWeek.weekCommencing)} · Open saved weeks or start new`
                    : 'Open saved weeks or start a new week'}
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

              {!isInstalled && isInstallable && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onInstallPWA()}
                    className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl bg-emerald-700 text-white hover:bg-emerald-600 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.installApp}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Card 4: How to Use */}
        <section
          aria-label="How to Use"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
        >
          <button
            type="button"
            onClick={onOpenHowTo}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl border bg-sky-50 dark:bg-sky-950/50 border-sky-200/70 dark:border-sky-900 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4 text-sky-700 dark:text-sky-400" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                  How to Use
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  User guide, Zoom, Quick Menus &amp; PDF export tips
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </section>
    </div>
  );
};
