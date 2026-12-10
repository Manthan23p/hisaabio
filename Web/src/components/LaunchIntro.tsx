import { useEffect, useState, type CSSProperties } from 'react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { AUTHOR } from '../lib/about';
import { isNativeApp } from '../lib/platform';
import '../styles/intro.css';

/*
 * Launch animation for the Android app (cold start only).
 * Story of the app in ~3 s: a ₹ coin drops in and splits in two, coins fly out to a ring
 * of friends, everything folds back into the Hisaabio logo, then the name and author appear.
 * Tap anywhere to skip. The background matches the native splash so the hand-off is seamless.
 */

const PLAY_MS = 3000;
const REDUCED_MS = 1100;
const EXIT_MS = 480;

/** Friends on the ring, at the four diagonals. */
const RING_R = 92;
const PEOPLE = [
  { angle: -135, color: '#f472b6' },
  { angle: -45, color: '#34d399' },
  { angle: 45, color: '#60a5fa' },
  { angle: 135, color: '#fb923c' },
].map((p) => {
  const rad = (p.angle * Math.PI) / 180;
  return { ...p, x: Math.round(Math.cos(rad) * RING_R), y: Math.round(Math.sin(rad) * RING_R) };
});

const WORD = 'Hisaabio';
const SPLIT_AT = 6; // "Hisaab" | "io"

type Vars = CSSProperties & Record<`--${string}`, string | number>;

export function LaunchIntro() {
  const [phase, setPhase] = useState<'play' | 'exit' | 'done'>('play');

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(() => setPhase((p) => (p === 'play' ? 'exit' : p)), reduce ? REDUCED_MS : PLAY_MS);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (phase !== 'exit') return;
    const t = window.setTimeout(() => setPhase('done'), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  // Light status-bar icons over the dark intro, then back to the app's normal style.
  useEffect(() => {
    if (!isNativeApp()) return;
    const style = phase === 'done' ? SystemBarsStyle.Default : SystemBarsStyle.Dark;
    SystemBars.setStyle({ style }).catch(() => {});
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div className={`intro ${phase === 'exit' ? 'leaving' : ''}`} aria-hidden onClick={() => setPhase('exit')}>
      <div className="intro-particles">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} style={{ '--i': i, '--s': `${3 + ((i * 7) % 4)}px`, '--t': `${2600 + ((i * 13) % 5) * 280}ms`, '--w': `${200 + ((i * 11) % 7) * 140}ms` } as Vars} />
        ))}
      </div>

      <div className="intro-center">
        <div className="intro-hero">
          <svg className="intro-stage" viewBox="-140 -140 280 280">
            <defs>
              <linearGradient id="ic-coin" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fde68a" />
                <stop offset="0.55" stopColor="#fbbf24" />
                <stop offset="1" stopColor="#f59e0b" />
              </linearGradient>
              <clipPath id="ic-l">
                <polygon points="-140,-140 6,-140 -6,140 -140,140" />
              </clipPath>
              <clipPath id="ic-r">
                <polygon points="6,-140 140,-140 140,140 -6,140" />
              </clipPath>
              <g id="ic-coin-shape">
                <circle r="40" fill="url(#ic-coin)" />
                <circle r="31" fill="none" stroke="#b45309" strokeOpacity="0.35" strokeWidth="3.5" />
                {/* The ₹ from the app logo, scaled to this coin. */}
                <path
                  transform="scale(0.4) translate(-256 -196)"
                  d="M222 146 H292 M222 172 H292 M222 146 H244 C286 146 286 200 244 200 H226 L284 250"
                  fill="none"
                  stroke="#92400e"
                  strokeWidth="15"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            </defs>

            <circle className="ic-burst" r="46" />

            <g className="ic-ring">
              {PEOPLE.map((p, i) => (
                <line key={`l${i}`} className="ic-line" x1="0" y1="0" x2={p.x} y2={p.y} pathLength={1} style={{ '--d': i } as Vars} />
              ))}
              {PEOPLE.map((p, i) => (
                <circle key={`c${i}`} className="ic-mini" r="7" style={{ '--d': i, '--x': `${p.x}px`, '--y': `${p.y}px` } as Vars} />
              ))}
              {PEOPLE.map((p, i) => (
                <g key={`p${i}`} transform={`translate(${p.x} ${p.y})`}>
                  <g className="ic-person" style={{ '--d': i } as Vars}>
                    <g className="ic-recv" style={{ '--d': i } as Vars}>
                      <circle r="17" fill={p.color} />
                      <circle cy="-4" r="5.5" fill="#fff" />
                      <path d="M-9.5 10.5 a9.5 8.5 0 0 1 19 0" fill="#fff" />
                    </g>
                  </g>
                </g>
              ))}
            </g>

            <g className="ic-coin-out">
              <g className="ic-coin">
                <g className="ic-half l" clipPath="url(#ic-l)">
                  <use href="#ic-coin-shape" />
                </g>
                <g className="ic-half r" clipPath="url(#ic-r)">
                  <use href="#ic-coin-shape" />
                </g>
              </g>
            </g>
          </svg>

          <div className="intro-halo" />
          <div className="intro-logo">
            <img src="logo.svg" alt="" width={108} height={108} />
          </div>
        </div>

        <div className="intro-word">
          {WORD.split('').map((ch, i) => (
            <span key={i} className={i >= SPLIT_AT ? 'gold' : undefined} style={{ '--i': i } as Vars}>
              {ch}
            </span>
          ))}
        </div>
        <div className="intro-tag">Share costs. Stay fair.</div>
      </div>

      <div className="intro-by">
        <i />
        <span>crafted by</span>
        <b>{AUTHOR}</b>
      </div>
    </div>
  );
}
