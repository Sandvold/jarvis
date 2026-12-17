import { useEffect, useRef } from 'react';

export const LS_LYD = 'jarvis:lydVedFerdig';

export function lesLydPa(): boolean {
  try {
    return localStorage.getItem(LS_LYD) !== 'av';
  } catch {
    return true;
  }
}

/** Kort, lav «ding-ding» via Web Audio. Feiler stille hvis nettleseren ikke tillater lyd. */
export function spillLyd(ok: boolean): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const toner = ok ? [660, 880] : [330, 247];
    toner.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz;
      osc.type = 'sine';
      const t0 = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
    setTimeout(() => void ctx.close(), 900);
  } catch {
    /* lyd er bare en bonus */
  }
}

export function lagTittel(opts: {
  kjedeAktiv: boolean;
  harFeil: boolean;
  ferdige: number;
  totalt: number;
  ferdig: boolean;
}): string {
  if (opts.kjedeAktiv) return `⏳ ${opts.ferdige}/${opts.totalt} · Jarvis`;
  if (opts.harFeil) return '⚠ Stoppet · Jarvis';
  if (opts.ferdig) return '✓ Ferdig · Jarvis';
  return 'Jarvis';
}

/** Setter fanetittelen etter kjedens tilstand, og spiller lyd når kjeden slutter av seg selv. */
export function useKjedeVarsel(opts: {
  kjedeAktiv: boolean;
  harFeil: boolean;
  ferdige: number;
  totalt: number;
  ferdig: boolean;
  lydPa: boolean;
}) {
  const forrigeAktiv = useRef(false);
  const { kjedeAktiv, harFeil, ferdige, totalt, ferdig, lydPa } = opts;

  useEffect(() => {
    document.title = lagTittel({ kjedeAktiv, harFeil, ferdige, totalt, ferdig });
  }, [kjedeAktiv, harFeil, ferdige, totalt, ferdig]);

  useEffect(() => {
    if (forrigeAktiv.current && !kjedeAktiv && (harFeil || ferdig) && lydPa) spillLyd(!harFeil);
    forrigeAktiv.current = kjedeAktiv;
  }, [kjedeAktiv, harFeil, ferdig, lydPa]);

  // Tilbake til vanlig tittel når du kommer tilbake til fanen etter at kjeden er slutt
  useEffect(() => {
    const tilbake = () => {
      if (!kjedeAktiv && document.visibilityState === 'visible') document.title = 'Jarvis';
    };
    document.addEventListener('visibilitychange', tilbake);
    return () => document.removeEventListener('visibilitychange', tilbake);
  }, [kjedeAktiv]);
}
