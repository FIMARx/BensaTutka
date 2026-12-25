import { useEffect, useRef, type RefObject } from 'react';
import { placeStore } from './useAppPlace';

/**
 * A modal <dialog> that follows `open`. `onClose` runs after every way of closing it, the Back
 * button included.
 */
export function useModalDialog(open: boolean, onClose: () => void): RefObject<HTMLDialogElement | null> {
  const ref = useRef<HTMLDialogElement | null>(null);
  const latestOnClose = useRef(onClose);
  useEffect(() => {
    latestOnClose.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleClose = () => latestOnClose.current();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    if (!dialog.open) dialog.showModal();
    const forgetStep = placeStore.openLayer(() => dialog.close());
    return () => {
      forgetStep();
      if (dialog.open) dialog.close();
    };
  }, [open]);

  // The keyboard covers the lower part of the page on iPhones and on Android: say what is left
  useEffect(() => {
    const dialog = ref.current;
    const seen = window.visualViewport;
    if (!dialog || !open || !seen) return;
    const fit = () => {
      // Zoomed in with two fingers: then the window is small for another reason
      const isZoomed = seen.scale > 1.01;
      dialog.style.setProperty('--seen-height', isZoomed ? '100%' : `${seen.height}px`);
      dialog.style.setProperty('--seen-top', isZoomed ? '0px' : `${seen.offsetTop}px`);
    };
    fit();
    seen.addEventListener('resize', fit);
    seen.addEventListener('scroll', fit);
    return () => {
      seen.removeEventListener('resize', fit);
      seen.removeEventListener('scroll', fit);
    };
  }, [open]);

  // For browsers without closedby="any": a press that starts and ends outside closes the dialog
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let startedOutside = false;
    const onDown = (e: PointerEvent) => {
      startedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (startedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  return ref;
}
