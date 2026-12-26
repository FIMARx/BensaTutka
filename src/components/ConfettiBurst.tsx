import React, { useEffect, useRef } from 'react';
import { Crown, MapPin, Sparkle, Trophy } from '@phosphor-icons/react';
import type { XpCelebrationEvent } from '../types/fuel';
import { BADGE_DEFINITIONS } from '../engine/gamification';
import type { Language } from '../i18n/translations';
import { RankCrest } from './RankBadges';

interface ConfettiBurstProps {
  event: XpCelebrationEvent | null;
  lang: Language;
  onDismiss: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vr: number;
  alpha: number;
  shape: 'rect' | 'diamond' | 'ribbon';
}

const CONFETTI_COLORS = [
  '#FF6B1A', // racing amber
  '#10B981', // emerald
  '#FACC15', // legend gold
  '#38BDF8', // crystal sky
  '#F8FAFC', // crisp white
  '#FB7185', // champion rose
];

export const ConfettiBurst: React.FC<ConfettiBurstProps> = ({ event, lang, onDismiss }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fi = lang === 'fi';

  useEffect(() => {
    if (!event) return;

    const isMajor = Boolean(
      event.leveledUp ||
        event.promotedTier ||
        event.claimedMayorStation ||
        event.newTownUnlocked ||
        (event.completedQuests && event.completedQuests.length > 0)
    );
    const timer = window.setTimeout(onDismiss, isMajor ? 4600 : 3100);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      return () => window.clearTimeout(timer);
    }

    const canvas = canvasRef.current;
    if (!canvas) return () => window.clearTimeout(timer);

    const ctx = canvas.getContext('2d');
    if (!ctx) return () => window.clearTimeout(timer);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = isMajor ? 135 : 85;
    const origins = [
      { x: width * 0.28, y: height * 0.24 },
      { x: width * 0.5, y: height * 0.18 },
      { x: width * 0.72, y: height * 0.24 },
    ];

    const particles: Particle[] = Array.from({ length: count }, (_, idx) => {
      const origin = origins[idx % origins.length];
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.05;
      const speed = 5.5 + Math.random() * 11;
      const shapes: Particle['shape'][] = ['rect', 'diamond', 'ribbon'];
      return {
        x: origin.x + (Math.random() - 0.5) * 44,
        y: origin.y + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.6,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.26,
        alpha: 1,
        shape: shapes[idx % shapes.length],
      };
    });

    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, width, height);

      let alive = false;
      for (const p of particles) {
        p.vy += 0.27;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vr;
        if (elapsed > 1700) {
          p.alpha = Math.max(0, p.alpha - 0.022);
        }
        if (p.alpha > 0.02 && p.y < height + 30) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          if (p.shape === 'diamond') {
            ctx.beginPath();
            ctx.moveTo(0, -p.h);
            ctx.lineTo(p.w * 0.65, 0);
            ctx.lineTo(0, p.h);
            ctx.lineTo(-p.w * 0.65, 0);
            ctx.closePath();
            ctx.fill();
          } else if (p.shape === 'ribbon') {
            ctx.fillRect(-p.w * 0.7, -p.h * 0.35, p.w * 1.4, p.h * 0.7);
          } else {
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          }
          ctx.restore();
        }
      }

      if (alive && elapsed < 3900) {
        rafId = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(rafId);
    };
  }, [event, onDismiss]);

  if (!event) return null;

  const badgeNames = event.unlockedBadges
    .map((id) => BADGE_DEFINITIONS.find((b) => b.id === id))
    .filter(Boolean)
    .map((b) => (fi ? b!.nameFi : b!.nameEn));

  return (
    <div className="fixed inset-0 z-[70] pointer-events-none flex flex-col items-center">
      <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none" />

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto mt-16 mx-4 max-w-md w-full rounded-2xl bg-[var(--bg-surface)] wide:bg-[var(--bg-surface)]/98 wide:backdrop-blur-md border border-[var(--accent-primary)]/55 shadow-[var(--shadow-lg)] px-4 py-3.5"
      >
        <div className="flex items-center gap-3">
          {event.promotedTier ? (
            <RankCrest tier={event.promotedTier} size={46} />
          ) : event.claimedMayorStation ? (
            <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/45 text-[var(--signal-gold)] flex items-center justify-center shrink-0">
              <Crown size={24} weight="fill" />
            </div>
          ) : (
            <div className="w-11 h-11 rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/40 text-[var(--accent-text)] flex items-center justify-center shrink-0">
              {event.leveledUp ? (
                <Trophy size={22} weight="duotone" />
              ) : (
                <Sparkle size={22} weight="duotone" />
              )}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              {event.xpGained > 0 && (
                <span className="font-telemetry text-lg font-extrabold text-[var(--accent-text)]">
                  +{event.xpGained}{' '}
                  <span className="text-xs font-bold">
                    {fi ? 'pistettä' : 'points'}
                  </span>
                </span>
              )}
              {event.promotedLabel && (
                <span className="px-1.5 py-0.5 rounded text-[12px] font-bold uppercase tracking-wider bg-amber-400/15 text-[var(--signal-gold)]">
                  {event.promotedLabel}
                </span>
              )}
              {event.isBounty && (
                <span className="px-1.5 py-0.5 rounded text-[12px] font-bold uppercase tracking-wider bg-[var(--accent-primary-soft)] text-[var(--accent-text)]">
                  {fi ? 'Palkkioasema' : 'Bounty station'}
                </span>
              )}
              {event.leveledUp && event.newLevel && (
                <span className="px-1.5 py-0.5 rounded text-[12px] font-bold uppercase tracking-wider bg-[var(--signal-best-bg)] text-[var(--signal-best)]">
                  {fi ? `Taso ${event.newLevel}!` : `Level ${event.newLevel}!`}
                </span>
              )}
            </div>
            <div className="text-sm font-bold text-[var(--text-primary)] leading-snug">
              {event.title}
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate">{event.subtitle}</div>
          </div>
        </div>

        {event.pointLines && event.pointLines.length > 0 && (
          <div className="mt-2.5 pt-2 border-t border-[var(--border-subtle)] space-y-1">
            {event.pointLines.map((line) => (
              <div
                key={line.key}
                className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]"
              >
                <span className="truncate">{line.label}</span>
                <span className="font-telemetry font-bold text-[var(--text-primary)] shrink-0">
                  +{line.points}
                </span>
              </div>
            ))}
          </div>
        )}

        {Boolean(event.waitingPoints && event.waitingPoints > 0) && (
          <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-[var(--signal-best-bg)] text-xs text-[var(--signal-best)] leading-snug">
            {fi
              ? `Saat ${event.waitingPoints} lisää, kun toinen kuski vahvistaa hintasi vuorokauden sisällä.`
              : `${event.waitingPoints} more when another driver confirms your price within 24 hours.`}
          </div>
        )}

        {event.dailyLimitReached && (
          <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] text-xs text-[var(--text-secondary)] leading-snug">
            {fi ? 'Päivän pisteraja tuli täyteen.' : "You have reached today's limit."}
          </div>
        )}

        {(event.reasons.length > 0 ||
          badgeNames.length > 0 ||
          event.newTownUnlocked ||
          (event.completedQuests && event.completedQuests.length > 0)) && (
          <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-[var(--border-subtle)]">
            {event.newTownUnlocked && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--signal-best-bg)] text-[12px] font-bold text-[var(--signal-best)]">
                <MapPin size={11} weight="fill" />
                <span>
                  {fi ? `Uusi kunta: ${event.newTownUnlocked}` : `New Town: ${event.newTownUnlocked}`}
                </span>
              </span>
            )}
            {event.completedQuests?.map((q) => (
              <span
                key={q}
                className="px-2 py-0.5 rounded-md bg-amber-400/15 text-[12px] font-bold text-[var(--signal-gold)]"
              >
                {fi ? `Tehtävä: ${q}` : `Quest: ${q}`}
              </span>
            ))}
            {badgeNames.map((name) => (
              <span
                key={name}
                className="px-2 py-0.5 rounded-md bg-[var(--signal-best-bg)] text-[12px] font-bold text-[var(--signal-best)]"
              >
                ★ {name}
              </span>
            ))}
            {event.reasons.slice(0, 3).map((r) => (
              <span
                key={r}
                className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[12px] font-medium text-[var(--text-secondary)]"
              >
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
