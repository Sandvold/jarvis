import type { StegTilstand } from '../types';

export interface OrdnetSvar {
  /** Sist oppdaterte steg med svar */
  siste?: StegTilstand;
  /** Resten, nyeste først (steg som venter på svar kommer også her) */
  eldre: StegTilstand[];
}

function tidspunkt(steg: StegTilstand): string | undefined {
  return steg.svar ? steg.tidspunktSvar : (steg.tidspunktKopiert ?? steg.tidspunktSvar);
}

/**
 * Ordner stegene nyeste først. Sorterer på tidspunkt når alle har det,
 * ellers (eldre lagrede kjøringer) på stegnummer.
 */
export function ordneSvarSteg(steg: StegTilstand[]): OrdnetSvar {
  const synlige = steg.filter((s) => s.svar || s.status === 'kopiert');
  const alleHarTid = synlige.every((s) => Boolean(tidspunkt(s)));
  const sortert = [...synlige].sort((a, b) => {
    if (alleHarTid) {
      const ta = tidspunkt(a) as string;
      const tb = tidspunkt(b) as string;
      if (ta !== tb) return ta < tb ? 1 : -1;
    }
    return b.nummer - a.nummer;
  });
  const siste = sortert.find((s) => s.svar);
  return { siste, eldre: sortert.filter((s) => s !== siste) };
}
