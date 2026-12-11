import type { StorrelseMaling } from '../types';

/**
 * Måler tegn, ord og estimerte tokens (tegn / 4) mot tjenestens størrelsesgrense.
 */
export function malStorrelse(
  tekst: string,
  grenseTokens: number,
): StorrelseMaling {
  const tegn = tekst.length;
  const trimmet = tekst.trim();
  const ord = trimmet ? trimmet.split(/\s+/).length : 0;
  const estimerteTokens = Math.ceil(tegn / 4);
  const overskredet = grenseTokens > 0 && estimerteTokens > grenseTokens;
  const prosent =
    grenseTokens > 0 ? Math.round((estimerteTokens / grenseTokens) * 100) : 0;

  return {
    tegn,
    ord,
    estimerteTokens,
    grense: grenseTokens,
    overskredet,
    prosent,
  };
}
