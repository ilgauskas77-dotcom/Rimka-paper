import React, {useEffect, useRef, useState} from 'react';
import {Check, Eraser, PenLine, RotateCcw, X} from 'lucide-react';
import {ViewportModalOverlay} from './ViewportModal';

const CANVAS_WIDTH = 640;
const CANVAS_HEIGHT = 200;

type InkColor = '#1e3a5f' | '#0f172a';

export interface SignatureModalProps {
  title?: string;
  initialValue?: string;
  savedDefault?: string;
  typedName?: string;
  onSave: (dataUrl: string, options?: {saveAsDefault?: boolean; typedName?: string}) => void;
  onClose: () => void;
  allowSaveAsDefault?: boolean;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  title = 'Handwritten Signature',
  initialValue = '',
  savedDefault,
  typedName,
  onSave,
  onClose,
  allowSaveAsDefault = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{x: number; y: number} | null>(null);
  const midPtRef = useRef<{x: number; y: number} | null>(null);

  const [hasInk, setHasInk] = useState<boolean>(Boolean(initialValue));
  const [inkColor, setInkColor] = useState<InkColor>('#1e3a5f');
  const [saveDefault, setSaveDefault] = useState(false);
  const [nameDraft, setNameDraft] = useState(typedName ?? '');

  // Handled by ViewportModalOverlay on mount & unmount

  // Paint initial signature onto the large canvas on open
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (!initialValue) {
      setHasInk(false);
      return;
    }
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.drawImage(img, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      setHasInk(true);
    };
    img.src = initialValue;
  }, [initialValue]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return {x: 0, y: 0};
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / (rect.width || 1);
    const scaleY = CANVAS_HEIGHT / (rect.height || 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const applyStrokeStyle = (ctx: CanvasRenderingContext2D, pressure?: number) => {
    const p = pressure && pressure > 0 ? Math.min(1.4, Math.max(0.65, pressure * 1.4)) : 1;
    ctx.strokeStyle = inkColor;
    ctx.fillStyle = inkColor;
    ctx.lineWidth = 3.0 * p;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    lastPtRef.current = pt;
    midPtRef.current = pt;

    applyStrokeStyle(ctx, e.pointerType === 'pen' ? e.pressure : undefined);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
    ctx.fill();
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    e.preventDefault();
    const pt = getPoint(e);
    const last = lastPtRef.current ?? pt;
    const prevMid = midPtRef.current ?? last;
    const nextMid = {x: (last.x + pt.x) / 2, y: (last.y + pt.y) / 2};

    applyStrokeStyle(ctx, e.pointerType === 'pen' ? e.pressure : undefined);
    ctx.beginPath();
    ctx.moveTo(prevMid.x, prevMid.y);
    ctx.quadraticCurveTo(last.x, last.y, nextMid.x, nextMid.y);
    ctx.stroke();

    lastPtRef.current = pt;
    midPtRef.current = nextMid;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx && lastPtRef.current && midPtRef.current) {
      applyStrokeStyle(ctx);
      ctx.beginPath();
      ctx.moveTo(midPtRef.current.x, midPtRef.current.y);
      ctx.lineTo(lastPtRef.current.x, lastPtRef.current.y);
      ctx.stroke();
    }
    drawingRef.current = false;
    lastPtRef.current = null;
    midPtRef.current = null;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    ctx?.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    setHasInk(false);
  };

  const handleLoadSaved = () => {
    if (!savedDefault) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.drawImage(img, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      setHasInk(true);
    };
    img.src = savedDefault;
  };

  const handleConfirm = () => {
    const canvas = canvasRef.current;
    const dataUrl = hasInk && canvas ? canvas.toDataURL('image/png') : '';
    onSave(dataUrl, {
      saveAsDefault: allowSaveAsDefault ? saveDefault : undefined,
      typedName: typedName !== undefined ? nameDraft : undefined,
    });
    onClose();
  };

  return (
    <ViewportModalOverlay
      onClose={onClose}
      ariaLabelledBy="signature-modal-title"
      className="bg-black/60 backdrop-blur-[2px] p-2.5 sm:p-5"
    >
      <div
        className="w-full max-w-3xl max-h-full flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="signature-modal-title"
              className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white flex items-center gap-1.5"
            >
              <PenLine className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{title}</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Sign with your finger, mouse, or stylus. Printed directly onto the Ace Recruitment PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature window"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Drawing Area */}
        <div className="p-4 space-y-3 overflow-y-auto sheet-scroll">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex items-center gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Ink:</span>
              <button
                type="button"
                onClick={() => setInkColor('#1e3a5f')}
                className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                  inkColor === '#1e3a5f'
                    ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Blue pen
              </button>
              <button
                type="button"
                onClick={() => setInkColor('#0f172a')}
                className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                  inkColor === '#0f172a'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Black pen
              </button>
            </div>

            <div className="inline-flex items-center gap-2">
              {savedDefault && (
                <button
                  type="button"
                  onClick={handleLoadSaved}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Use saved</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleClear}
                disabled={!hasInk}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-600 hover:border-red-300 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="relative w-full h-[clamp(130px,34dvh,275px)] rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white overflow-hidden select-none cursor-crosshair shadow-inner">
            {/* Baseline & X mark (not included in saved PNG) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-slate-300 flex items-end"
            >
              <span className="text-slate-300 font-serif text-lg leading-none pb-1 pr-2">×</span>
            </div>

            {!hasInk && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400"
              >
                Sign inside this box
              </div>
            )}

            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative z-10 w-full h-full touch-none block"
            />
          </div>

          {typedName !== undefined && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Printed Name (shown beside signature on Ace sheet)
              </label>
              <input
                type="text"
                maxLength={100}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Enter your name"
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm uppercase text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
              />
            </div>
          )}

          {allowSaveAsDefault && hasInk && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveDefault}
                onChange={(e) => setSaveDefault(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>Also save as my default signature for future weeks</span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-600 whitespace-nowrap cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save Signature</span>
          </button>
        </div>
      </div>
    </ViewportModalOverlay>
  );
};

interface SignaturePadProps {
  label?: string;
  value?: string;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  fillHeight?: boolean;
  onChange: (dataUrl: string) => void;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  label = 'Handwritten Signature',
  value = '',
  disabled = false,
  size = 'md',
  fillHeight = false,
  onChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{x: number; y: number} | null>(null);
  const midPtRef = useRef<{x: number; y: number} | null>(null);
  const lastEmittedRef = useRef<string>(value);

  const [hasInk, setHasInk] = useState<boolean>(Boolean(value));
  const [inkColor, setInkColor] = useState<InkColor>('#1e3a5f');

  useEffect(() => {
    if (value === lastEmittedRef.current) {
      setHasInk(Boolean(value));
      return;
    }
    lastEmittedRef.current = value;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (!value) {
      setHasInk(false);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.drawImage(img, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      setHasInk(true);
    };
    img.src = value;
    return () => {
      cancelled = true;
    };
  }, [value]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return {x: 0, y: 0};
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / (rect.width || 1);
    const scaleY = CANVAS_HEIGHT / (rect.height || 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const applyStrokeStyle = (ctx: CanvasRenderingContext2D, pressure?: number) => {
    const p = pressure && pressure > 0 ? Math.min(1.4, Math.max(0.65, pressure * 1.4)) : 1;
    ctx.strokeStyle = inkColor;
    ctx.fillStyle = inkColor;
    ctx.lineWidth = 3.0 * p;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const commitCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    lastEmittedRef.current = dataUrl;
    onChange(dataUrl);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    lastPtRef.current = pt;
    midPtRef.current = pt;

    applyStrokeStyle(ctx, e.pointerType === 'pen' ? e.pressure : undefined);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
    ctx.fill();
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || !drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    e.preventDefault();
    const pt = getPoint(e);
    const last = lastPtRef.current ?? pt;
    const prevMid = midPtRef.current ?? last;
    const nextMid = {x: (last.x + pt.x) / 2, y: (last.y + pt.y) / 2};

    applyStrokeStyle(ctx, e.pointerType === 'pen' ? e.pressure : undefined);
    ctx.beginPath();
    ctx.moveTo(prevMid.x, prevMid.y);
    ctx.quadraticCurveTo(last.x, last.y, nextMid.x, nextMid.y);
    ctx.stroke();

    lastPtRef.current = pt;
    midPtRef.current = nextMid;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx && lastPtRef.current && midPtRef.current) {
      applyStrokeStyle(ctx);
      ctx.beginPath();
      ctx.moveTo(midPtRef.current.x, midPtRef.current.y);
      ctx.lineTo(lastPtRef.current.x, lastPtRef.current.y);
      ctx.stroke();
    }
    drawingRef.current = false;
    lastPtRef.current = null;
    midPtRef.current = null;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    commitCanvas();
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    ctx?.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    setHasInk(false);
    lastEmittedRef.current = '';
    onChange('');
  };

  return (
    <div className={fillHeight ? 'flex-1 flex flex-col gap-1.5 min-h-0' : 'space-y-1.5'}>
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
          <PenLine className="w-3.5 h-3.5" />
          <span>{label}</span>
        </span>
        {!disabled && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInkColor('#1e3a5f')}
              className={`px-2 py-0.5 text-[10.5px] font-medium rounded border cursor-pointer ${
                inkColor === '#1e3a5f'
                  ? 'border-[#1e3a5f] bg-[#1e3a5f] text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              Blue
            </button>
            <button
              type="button"
              onClick={() => setInkColor('#0f172a')}
              className={`px-2 py-0.5 text-[10.5px] font-medium rounded border cursor-pointer ${
                inkColor === '#0f172a'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              Black
            </button>
            {hasInk && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:border-red-300 dark:text-slate-400 dark:hover:text-red-400 whitespace-nowrap cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div
        className={`relative w-full rounded-xl border bg-white dark:brightness-90 dark:contrast-95 dark:sepia-[0.06] overflow-hidden select-none shadow-inner ${
          fillHeight
            ? 'flex-1 min-h-[156px] sm:min-h-[176px]'
            : size === 'sm'
              ? 'h-[116px]'
              : size === 'lg'
                ? 'h-[164px] sm:h-[188px]'
                : 'h-[144px]'
        } ${
          disabled
            ? 'border-slate-200 dark:border-slate-800 opacity-85 cursor-not-allowed'
            : 'border-slate-300 dark:border-slate-700 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/30 cursor-crosshair'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 bottom-4 border-b border-dashed border-slate-200 flex items-end"
        >
          <span className="text-slate-300 font-serif text-base leading-none pb-0.5 pr-1.5">×</span>
        </div>

        {!hasInk && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 text-xs text-slate-400"
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>{disabled ? 'No handwritten signature' : 'Sign directly here'}</span>
          </div>
        )}

        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative z-10 w-full h-full touch-none block ${
            disabled ? 'pointer-events-none' : ''
          }`}
        />
      </div>
    </div>
  );
};
