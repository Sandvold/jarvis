export interface UtklippValidering {
  gyldig: boolean;
  advarsler: string[];
}

/**
 * Validerer tekst fra utklippstavlen før lagring.
 * Gir advarsel hvis teksten er tom, ser ut som en URL, eller er under 20 tegn.
 */
export function validerUtklippstavle(tekst: string): UtklippValidering {
  const advarsler: string[] = [];
  const trimmet = tekst.trim();

  if (!trimmet) {
    advarsler.push('Utklippstavlen er tom.');
    return { gyldig: false, advarsler };
  }

  if (/^(?:https?:\/\/|www\.)\S+$/i.test(trimmet)) {
    advarsler.push('Teksten ser ut som en URL og ikke et modellsvar.');
  }

  if (trimmet.length < 20) {
    advarsler.push(`Teksten er svært kort (${trimmet.length} tegn, under 20 tegn).`);
  }

  return {
    gyldig: advarsler.length === 0,
    advarsler,
  };
}
