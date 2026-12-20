import React from 'react';
import {AlertTriangle, BookOpen, Database, X} from 'lucide-react';
import {ViewportModalOverlay} from './ViewportModal';

const UiKey: React.FC<{children: React.ReactNode}> = ({children}) => (
  <span className="inline-block px-1.5 py-0.5 mx-0.5 text-[11px] font-semibold font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 leading-none align-baseline">
    {children}
  </span>
);

interface PaperHowToModalProps {
  cloudConnected?: boolean;
  cloudUserEmail?: string | null;
  onClose: () => void;
}

export const PaperHowToModal: React.FC<PaperHowToModalProps> = ({
  cloudConnected = false,
  cloudUserEmail = null,
  onClose,
}) => {
  return (
    <ViewportModalOverlay
      onClose={onClose}
      ariaLabelledBy="paper-how-to-title"
      className="bg-black/60 backdrop-blur-[2px] p-2.5 sm:p-5"
    >
      <div
        className="w-full max-w-2xl max-h-full flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="paper-how-to-title"
              className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>How to Use · Paper Edition</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Quick guide to filling out, syncing, and exporting your timesheets
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto sheet-scroll p-4 sm:p-5 space-y-4 text-xs sm:text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
          {cloudConnected && cloudUserEmail ? (
            <div className="rounded-xl border border-emerald-300/90 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 flex items-start gap-2.5">
              <Database className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-emerald-950 dark:text-emerald-100">
                <p className="text-xs font-semibold">Cloud Sync Active ({cloudUserEmail})</p>
                <p className="text-[11px] sm:text-xs text-emerald-900/90 dark:text-emerald-200/90">
                  All your weekly timesheets and driver defaults are saved automatically on this
                  device and synced across your phone and computer.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-300/90 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 p-3.5 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-amber-950 dark:text-amber-100">
                <p className="text-xs font-semibold">Saved on This Device (Offline-Ready)</p>
                <p className="text-[11px] sm:text-xs text-amber-900/90 dark:text-amber-200/90">
                  Your work is saved automatically as you type. To sync across your phone and
                  computer, tap <UiKey>Sign In</UiKey> in the top bar.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              1. Day Card &amp; Paper Modes
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Use the switch above the sheet to choose <UiKey>Day Card</UiKey> (large,
                phone-friendly inputs for one day at a time, swipe left/right between days, quick{' '}
                <UiKey>-15m</UiKey>/<UiKey>+15m</UiKey> time nudges,{' '}
                <UiKey>Break</UiKey>/<UiKey>POA</UiKey>/fridge presets, recent routes, HGV break
                reminders, and inline signature) or <UiKey>Paper</UiKey> (the exact printable A4
                sheets).
              </li>
              <li>
                Use the <UiKey>&lt;</UiKey> <UiKey>&gt;</UiKey> arrows next to the date in the top
                bar to step between weeks instantly. On phones, press and hold the installed app icon
                for quick shortcuts (<UiKey>Clock In Now</UiKey>, <UiKey>Day Card</UiKey>,{' '}
                <UiKey>Export PDF</UiKey>).
              </li>
              <li>
                The live summary bar shows worked days, net hours, weekly miles, and a smart{' '}
                <UiKey>Start Now</UiKey> / <UiKey>Finish Now</UiKey> / <UiKey>Done</UiKey> button.
                In <UiKey>Paper</UiKey> mode, tap the expand icon for <UiKey>Full Screen</UiKey>.
              </li>
              <li>
                Tap <UiKey>Week</UiKey> at the bottom to switch between <UiKey>Ace</UiKey>,{' '}
                <UiKey>Baarda</UiKey>, or <UiKey>Both</UiKey>, step between weeks, or start a blank
                sheet with <UiKey>+ New Week</UiKey>.
              </li>
              <li>
                Shared details (driver name, dates, Start/Finish times, Night Out, Expenses) sync
                automatically between both forms.
              </li>
              <li>
                In <strong>Start / Finish</strong>, <strong>Break / POA</strong>, and{' '}
                <strong>DD/MM Date</strong> fields, type digits only — symbols (<UiKey>:</UiKey>,{' '}
                <UiKey>h</UiKey>, <UiKey>min</UiKey>, <UiKey>/</UiKey>) are added automatically. In{' '}
                <UiKey>Day Card</UiKey>, typing 4 digits jumps to the next time field automatically.
              </li>
              <li>
                In <UiKey>Paper</UiKey> mode, drag the green <UiKey>↓</UiKey> dot in a cell&apos;s
                bottom-right corner straight <strong>down</strong> to copy it into days below.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              2. One-Tap Zoom
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Tap <UiKey>Zoom</UiKey> on the bottom bar for instant <UiKey>100%</UiKey> zoom.
                Tap <UiKey>Zoom</UiKey> again to return to <UiKey>Fit</UiKey> view.
              </li>
              <li>
                Press and hold <UiKey>Zoom</UiKey> for <UiKey>1 second</UiKey> to zoom straight to{' '}
                <UiKey>200%</UiKey>. You can also double-tap or pinch anywhere on the sheet.
              </li>
              <li>
                Zoom stays active while moving between cells, and resets automatically if you open a
                drawer or switch weeks.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              3. Undo, Tools &amp; 1-Second Quick Menus
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <UiKey>Undo</UiKey> — tap to undo your last edit (<UiKey>Undo Last Change</UiKey>, or{' '}
                <UiKey>Ctrl+Z</UiKey> on desktop) or reset days, notes, and mileage with{' '}
                <UiKey>Clear Sheet</UiKey> while keeping your driver defaults.
              </li>
              <li>
                <UiKey>Tools</UiKey> — contains 4 cards: <UiKey>Driver Details</UiKey> (sign
                directly inside the signature box with your finger or mouse),{' '}
                <UiKey>Agency Details</UiKey>, <UiKey>Saved Weeks</UiKey>, and{' '}
                <UiKey>How to Use</UiKey>.
              </li>
              <li>
                <strong>Quick Menu (Hold 1 Second):</strong> Press and hold <UiKey>Week</UiKey>,{' '}
                <UiKey>Undo</UiKey>, <UiKey>Tools</UiKey>, or <UiKey>PDF</UiKey> for{' '}
                <UiKey>1 second</UiKey> to open one-tap shortcuts (Clock In/Out Now, Repeat Yesterday,
                multi-step Undo, Clear Today, Truck/Trailer Wash Today, Apply Driver Defaults, or
                instant PDF sharing). Tap the same button again to close it.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              4. Pre-Submit Check, PDF Export &amp; Print
            </h3>
            <p>
              Tap <UiKey>PDF</UiKey> at the bottom, pick <UiKey>Ace PDF</UiKey>,{' '}
              <UiKey>Baarda PDF</UiKey>, or <UiKey>Both PDF</UiKey>, then choose{' '}
              <UiKey>Share PDF</UiKey>, <UiKey>WhatsApp</UiKey>, <UiKey>Save to Files</UiKey>, or{' '}
              <UiKey>Print PDF</UiKey>. Before sharing, a quick Pre-Submit Check flags any missing
              name, reg, signature, mileage, or incomplete shift — tap <UiKey>Fix</UiKey> to jump
              right there, or <UiKey>Share anyway</UiKey>. Swipe down on any bottom drawer header to
              dismiss it.
            </p>
          </div>
        </div>

        <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-emerald-700 text-white hover:opacity-90 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </ViewportModalOverlay>
  );
};
