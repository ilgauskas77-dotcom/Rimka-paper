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
              <span>How to use · Paper Edition</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Trumpa ir aiški naudojimosi instrukcija lietuvių kalba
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
                <p className="text-xs font-semibold">
                  Debesų sinchronizavimas aktyvus ({cloudUserEmail})
                </p>
                <p className="text-[11px] sm:text-xs text-emerald-900/90 dark:text-emerald-200/90">
                  Visos jūsų savaitės ir pagrindiniai nustatymai automatiškai saugomi šiame įrenginyje
                  ir sinchronizuojami tarp telefono ir kompiuterio.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-300/90 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 p-3.5 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-amber-950 dark:text-amber-100">
                <p className="text-xs font-semibold">Saugoma šiame įrenginyje (Offline-ready)</p>
                <p className="text-[11px] sm:text-xs text-amber-900/90 dark:text-amber-200/90">
                  Duomenys iš karto išsisaugo automatiškai. Norėdami sinchronizuoti tarp kompiuterio
                  ir telefono, eikite į <UiKey>Tools</UiKey> → <UiKey>Driver Details</UiKey>.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              1. Tiesioginis pildymas ant PDF lapų (kaip ant popieriaus)
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Apačioje spauskite <UiKey>Week</UiKey> ir pasirinkite <UiKey>Ace</UiKey>,{' '}
                <UiKey>Baarda</UiKey>, <UiKey>Both</UiKey> arba pradėkite naują savaitę per{' '}
                <UiKey>+ New Week</UiKey>.
              </li>
              <li>
                Pagrindiniai laukai (vairuotojo vardas, data, start/finish laikai, Night Out, Expenses)
                sinchronizuojami tarp abiejų formų automatiškai.
              </li>
              <li>
                Į Start/Finish ir Break / POA langelius veskite tik skaičius — ženklai (<UiKey>:</UiKey>,{' '}
                <UiKey>h</UiKey>, <UiKey>min</UiKey>) prisideda ir trinasi automatiškai (pvz.{' '}
                <UiKey>0530</UiKey> → <UiKey>5:30</UiKey>, <UiKey>45</UiKey> →{' '}
                <UiKey>45min</UiKey>, <UiKey>115</UiKey> → <UiKey>1h 15min</UiKey>). Paspaudus{' '}
                <UiKey>Enter</UiKey> / <UiKey>Next</UiKey> reikšmė sutvarkoma ir žymeklis peršoka į
                kitą langelį. Teksto langeliuose galite diktuoti balsu per telefono klaviatūros
                mikrofoną.
              </li>
              <li>
                Įvedę reikšmę į langelį (pvz. pirmadienio valandas), jo dešiniajame apatiniame kampe
                matysite žalią <UiKey>↓</UiKey> tašką — nutempkite jį <strong>tik žemyn</strong>,
                kad tas pats įrašas užsipildytų ir žemiau esančioms dienoms.
              </li>
              <li>
                Visos valandos (<UiKey>Total Hours</UiKey>, <UiKey>Total time on duty</UiKey> ir{' '}
                <UiKey>TOTAL POA</UiKey>) suskaičiuojamos automatiškai.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              2. Priartinimas (Zoom) vienu paspaudimu
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Apačioje spauskite <UiKey>Zoom</UiKey> — vaizdas iškart priartinamas iki{' '}
                <UiKey>100%</UiKey>, palaikius 1 sek. — iki <UiKey>200%</UiKey>, o paspaudus dar
                kartą grąžinamas į pradinį dydį (<UiKey>Fit</UiKey>). Taip pat galite dukart
                bakstelėti ant lapo.
              </li>
              <li>
                Peršokant tarp langelių priartinimas išlieka, o perėjus į kitą langą ar atidarius
                kortelę — vaizdas grįžta į įprastą dydį.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              3. Undo / Clear ir Tools nustatymai
            </h3>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <UiKey>Undo</UiKey> — atidaro meniu su abiem funkcijomis: <UiKey>Undo Last Change</UiKey>{' '}
                atšaukia paskutinį pakeitimą (arba <UiKey>Ctrl+Z</UiKey> kompiuteryje), o{' '}
                <UiKey>Clear Sheet</UiKey> išvalo dienas, pastabas ir ridą su patvirtinimu.
              </li>
              <li>
                <UiKey>Tools</UiKey> — atsidaro kaip kortelė virš apatinės juostos (4 kortelės):{' '}
                <UiKey>Driver Details</UiKey>, <UiKey>Agency Details</UiKey>,{' '}
                <UiKey>Saved Weeks</UiKey> ir <UiKey>How to Use</UiKey>.
              </li>
              <li>
                <strong>Greitasis meniu (1 sek. palaikymas)</strong> — paspaudus ir palaikius 1
                sekundę apatinės juostos mygtukus (<UiKey>Week</UiKey>, <UiKey>Undo</UiKey>,{' '}
                <UiKey>Tools</UiKey>, <UiKey>PDF</UiKey>), atsidaro greitosios funkcijos (pvz.,
                dabartinis starto/pabaigos laikas, vakarykštės pamainos kopijavimas, vienos dienos
                valymas, plovyklų datos ir 1 paspaudimo PDF dalinimasis), o palaikius{' '}
                <UiKey>Zoom</UiKey> — priartinama iki <UiKey>200%</UiKey>.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
              4. PDF dalinimasis, Save to Files ir Print
            </h3>
            <p>
              Apačioje spauskite <UiKey>PDF</UiKey>, pasirinkite <UiKey>Ace</UiKey>,{' '}
              <UiKey>Baarda</UiKey> arba <UiKey>Both</UiKey> ir vienu pirštu rinkitės:{' '}
              <UiKey>Share PDF</UiKey> (iPhone/Android dalinimosi langas su Gmail, Mail ir kt.),{' '}
              <UiKey>WhatsApp</UiKey>, <UiKey>Save to Files</UiKey> arba <UiKey>Print PDF</UiKey>.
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
