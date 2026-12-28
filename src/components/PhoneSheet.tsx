import React, { useEffect, useRef, useState } from 'react';
import { nextStop, sheetHeights, type SheetStop } from '../engine/sheetSnap';
import type { Language } from '../i18n/translations';

const AFTER: Record<SheetStop, SheetStop> = { low: 'half', half: 'full', full: 'low' };
/** Less than this is a tap, not a drag. */
const TAP_PX = 6;
/** As long as the transition of .bt-sheet in index.css */
const SLIDE_MS = 240;
/** Only the last moments before letting go tell the speed. */
const SPEED_WINDOW_MS = 80;

interface PhoneSheetProps {
  /** False: an ordinary panel. The contents stay the same elements, so nothing typed gets lost. */
  isSheet: boolean;
  stop: SheetStop;
  onStop: (stop: SheetStop) => void;
  /** Height above the bottom bar, and what search and fuels take of it */
  frame: number;
  top: number;
  largeText: boolean;
  /** A line in the edge that stays visible at every height */
  title?: React.ReactNode;
  className?: string;
  lang: Language;
  children: React.ReactNode;
}

/** A panel over the map that is pulled up and down by its top edge. */
export const PhoneSheet: React.FC<PhoneSheetProps> = ({
  isSheet,
  stop,
  onStop,
  frame,
  top,
  largeText,
  title,
  className = '',
  lang,
  children,
}) => {
  const heights = sheetHeights(frame, top, largeText);
  const visible = heights[stop];
  const edge = title ? 44 : 28;
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; height: number; at: Array<{ y: number; time: number }> } | null>(null);
  const wasDragged = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  // The contents are as high as what can be seen of them, so their last line can be reached. When
  // the sheet goes down that waits until it has arrived: an empty strip would show meanwhile.
  const [room, setRoom] = useState(visible);
  const wantedRoom = isDragging ? heights.full : visible;
  useEffect(() => {
    if (wantedRoom >= room) {
      setRoom(wantedRoom);
      return;
    }
    const timer = window.setTimeout(() => setRoom(wantedRoom), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [wantedRoom, room]);

  const shift = (height: number) => `translateY(${heights.full - height}px)`;
  /** Only the transform changes while dragging: that is cheap, also on old phones. */
  const moveTo = (height: number, follows: boolean) => {
    if (!sheetRef.current) return;
    sheetRef.current.style.transition = follows ? 'none' : '';
    sheetRef.current.style.transform = shift(height);
  };
  const heightAt = (y: number) => {
    const start = drag.current;
    if (!start) return visible;
    return Math.min(heights.full, Math.max(heights.low, start.height + start.from - y));
  };

  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    wasDragged.current = false;
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { from: e.clientY, height: visible, at: [{ y: e.clientY, time: e.timeStamp }] };
  };
  const handleMove = (e: React.PointerEvent) => {
    const start = drag.current;
    if (!start) return;
    if (!wasDragged.current) {
      if (Math.abs(e.clientY - start.from) < TAP_PX) return;
      wasDragged.current = true;
      setIsDragging(true);
    }
    start.at = [
      ...start.at.filter((p) => e.timeStamp - p.time <= SPEED_WINDOW_MS),
      { y: e.clientY, time: e.timeStamp },
    ];
    moveTo(heightAt(e.clientY), true);
  };
  const handleEnd = (e: React.PointerEvent) => {
    const start = drag.current;
    if (!start) return;
    if (wasDragged.current) {
      const recent = start.at.filter((p) => e.timeStamp - p.time <= SPEED_WINDOW_MS);
      const [first, last] = [recent[0], recent[recent.length - 1]];
      const speed = recent.length > 1 ? (first.y - last.y) / Math.max(1, last.time - first.time) : 0;
      const next = e.type === 'pointercancel' ? stop : nextStop(heights, heightAt(e.clientY), speed);
      moveTo(heights[next], false);
      onStop(next);
      setIsDragging(false);
    }
    drag.current = null;
  };
  const handleClick = () => {
    if (!wasDragged.current) onStop(AFTER[stop]);
    wasDragged.current = false;
  };

  const label =
    stop === 'full'
      ? lang === 'fi'
        ? 'Näytä kartta'
        : 'Show the map'
      : lang === 'fi'
      ? 'Näytä enemmän'
      : 'Show more';

  return (
    <div
      ref={sheetRef}
      className={`${isSheet ? 'bt-sheet absolute inset-x-0 bottom-0 z-20' : ''} flex flex-col bg-[var(--bg-surface)] ${className}`}
      style={isSheet ? { height: heights.full, transform: shift(visible) } : undefined}
    >
      {isSheet && (
        <button
          type="button"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleEnd}
          onPointerCancel={handleEnd}
          onClick={handleClick}
          className="bt-sheet__edge relative shrink-0 w-full px-4 text-left cursor-grab"
          style={{ height: edge }}
        >
          <span aria-hidden="true" className="bt-sheet__grip" />
          {title && <span className="flex h-full items-end justify-between gap-3 pb-1.5">{title}</span>}
          <span className="visually-hidden">{label}</span>
        </button>
      )}
      <div
        className={
          isSheet
            ? 'flex flex-col min-h-0 min-w-0 w-full overflow-hidden'
            : 'flex-1 flex flex-col min-h-0 min-w-0 w-full overflow-hidden'
        }
        style={isSheet ? { height: Math.max(0, room - edge) } : undefined}
      >
        {children}
      </div>
    </div>
  );
};
