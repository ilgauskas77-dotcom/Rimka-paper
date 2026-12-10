import {useEffect} from 'react';
import {X} from 'lucide-react';

interface AppIconPreviewModalProps {
  onClose: () => void;
}

export function AppIconPreviewModal({onClose}: AppIconPreviewModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-icon-preview-title"
      data-modal-overlay="true"
      onClick={onClose}
      className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 sm:p-5 space-y-4 max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="app-icon-preview-title"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight"
            >
              Dabartinė programėlės ikonėlė
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              RS Timesheet Paper · iPhone / PWA / Naršyklės versija
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Uždaryti"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 p-3 flex flex-col items-center justify-center gap-2">
            <img
              src="/apple-touch-icon.png"
              alt="iPhone pagrindinio ekrano ikonėlė"
              className="w-24 h-24 rounded-[22px] shadow-xl ring-1 ring-white/15 object-cover"
            />
            <div className="text-center">
              <div className="text-[11px] font-semibold text-white">RS Paper</div>
              <div className="text-[10px] text-slate-400">iPhone / Home Screen</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-col items-center justify-center gap-2">
            <img
              src="/pwa-512x512.png"
              alt="PWA 512x512 ikonėlė"
              className="w-24 h-24 rounded-xl shadow-md border border-slate-200 dark:border-slate-700 object-cover"
            />
            <div className="text-center">
              <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                PWA 512×512
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Antraštė ir diegimas
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 flex flex-col items-center justify-center gap-2">
            <img
              src="/icon.svg"
              alt="Naršyklės SVG ikonėlė"
              className="w-24 h-24 rounded-xl shadow-md border border-slate-200 dark:border-slate-700 object-cover"
            />
            <div className="text-center">
              <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                Naršyklės SVG
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Skirtuko ikonėlė
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
          <div className="font-semibold text-slate-900 dark:text-white">Ikonėlės elementai:</div>
          <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
            <li>Tamsiai mėlynas fonas (#0E192B) su žaliu švytėjimu viršuje dešinėje.</li>
            <li>Baltas popieriaus lapas su raidėmis „RS“, užlenktu kampu ir 4 eilutėmis.</li>
            <li>Žalia varnelė dešinėje ir žalias su auksu rašiklis su parašu apačioje.</li>
          </ul>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Norėdami atidaryti vėliau, paspauskite ant ikonėlės viršuje kairėje.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs sm:text-sm font-semibold text-white cursor-pointer shrink-0"
          >
            Uždaryti
          </button>
        </div>
      </div>
    </div>
  );
}
