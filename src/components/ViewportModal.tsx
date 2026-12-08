import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {resetViewportView} from '../utils/viewport';

interface ViewportMetrics {
  scale: number;
  width: number;
  height: number;
  offsetLeft: number;
  offsetTop: number;
}

function readViewportMetrics(): ViewportMetrics {
  if (typeof window === 'undefined') {
    return {scale: 1, width: 0, height: 0, offsetLeft: 0, offsetTop: 0};
  }
  const vv = window.visualViewport;
  if (!vv) {
    return {
      scale: 1,
      width: window.innerWidth,
      height: window.innerHeight,
      offsetLeft: 0,
      offsetTop: 0,
    };
  }
  return {
    scale: vv.scale || 1,
    width: vv.width,
    height: vv.height,
    offsetLeft: vv.offsetLeft,
    offsetTop: vv.offsetTop,
  };
}

interface ViewportModalOverlayProps {
  children: React.ReactNode;
  onClose?: () => void;
  ariaLabelledBy?: string;
  className?: string;
}

/**
 * Renders a modal overlay inside a portal (respecting native fullscreen if active)
 * and keeps the modal at standard 100% un-zoomed size fitted inside the visible
 * screen even if an enclosing browser/iframe viewport was zoomed.
 */
export const ViewportModalOverlay: React.FC<ViewportModalOverlayProps> = ({
  children,
  onClose,
  ariaLabelledBy,
  className = 'bg-black/60 backdrop-blur-[2px] p-2.5 sm:p-5',
}) => {
  const [metrics, setMetrics] = useState<ViewportMetrics>(() => readViewportMetrics());

  useEffect(() => {
    resetViewportView({blur: true});

    const update = () => {
      const next = readViewportMetrics();
      setMetrics((prev) => {
        if (
          Math.abs(prev.scale - next.scale) < 0.01 &&
          Math.abs(prev.width - next.width) < 2 &&
          Math.abs(prev.height - next.height) < 2 &&
          Math.abs(prev.offsetLeft - next.offsetLeft) < 2 &&
          Math.abs(prev.offsetTop - next.offsetTop) < 2
        ) {
          return prev;
        }
        return next;
      });
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);

    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      resetViewportView({blur: true});
    };
  }, []);

  const isZoomed = metrics.scale > 1.02 && metrics.width > 0 && metrics.height > 0;

  const overlayStyle: React.CSSProperties | undefined = isZoomed
    ? {
        position: 'fixed',
        left: `${metrics.offsetLeft}px`,
        top: `${metrics.offsetTop}px`,
        right: 'auto',
        bottom: 'auto',
        width: `${Math.round(metrics.width * metrics.scale)}px`,
        height: `${Math.round(metrics.height * metrics.scale)}px`,
        transform: `scale(${1 / metrics.scale})`,
        transformOrigin: 'top left',
      }
    : undefined;

  const node = (
    <div
      style={overlayStyle}
      className={`fixed inset-0 z-[80] flex items-center justify-center overflow-hidden ${className}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      onClick={onClose}
    >
      {children}
    </div>
  );

  if (typeof document === 'undefined') return node;
  const target = document.fullscreenElement || document.body;
  return createPortal(node, target);
};
