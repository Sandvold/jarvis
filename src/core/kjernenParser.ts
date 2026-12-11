export interface KjernenResultat {
  kjernen: string | null;
  manglerKjernen: boolean;
}

/**
 * Parser ut `Kjernen`-blokken fra et modellsvar.
 * Støtter overskrifter (`## Kjernen`, `### Kjernen`, `# Kjernen`),
 * fet tekst (`**Kjernen**`, `**Kjernen:**`) eller `Kjernen:` på egen linje.
 */
export function parseKjernen(tekst: string): KjernenResultat {
  if (!tekst || !tekst.trim()) {
    return { kjernen: null, manglerKjernen: true };
  }

  const linjer = tekst.replace(/\r\n/g, '\n').split('\n');
  const startRegex =
    /^(?:#{1,4}\s*kjernen\b.*|\*\*kjernen\*\*[:\s]*|kjernen\s*:\s*)$/i;

  let startIndeks = -1;
  let inlineRest = '';

  for (let i = 0; i < linjer.length; i++) {
    const trimmet = linjer[i].trim();
    if (startRegex.test(trimmet)) {
      startIndeks = i + 1;
      break;
    }
    const inlineMatch = trimmet.match(
      /^(?:#{1,4}\s*)?(?:\*\*kjernen\*\*|kjernen)\s*:\s*(.+)$/i,
    );
    if (inlineMatch) {
      startIndeks = i + 1;
      inlineRest = inlineMatch[1].trim();
      break;
    }
  }

  if (startIndeks === -1) {
    return { kjernen: null, manglerKjernen: true };
  }

  const innholdLinjer: string[] = [];
  if (inlineRest) {
    innholdLinjer.push(inlineRest);
  }

  for (let i = startIndeks; i < linjer.length; i++) {
    const linje = linjer[i];
    // Stopp hvis neste hovedoverskrift begynner
    if (/^#{1,3}\s+\S/.test(linje.trim())) {
      break;
    }
    innholdLinjer.push(linje);
  }

  const kjernen = innholdLinjer.join('\n').trim();
  if (!kjernen) {
    return { kjernen: null, manglerKjernen: true };
  }

  return { kjernen, manglerKjernen: false };
}

/**
 * Trekker ut eventuelle punkter for enighet og uenighet fra syntesesvar
 * for å vise dem på en kompakt stripe i modellkortet.
 */
export function parseEnighetOgUenighet(tekst: string): {
  enighet: string[];
  uenighet: string[];
} {
  if (!tekst.trim()) return { enighet: [], uenighet: [] };

  const linjer = tekst.replace(/\r\n/g, '\n').split('\n');
  const enighet: string[] = [];
  const uenighet: string[] = [];
  let modus: 'none' | 'enighet' | 'uenighet' = 'none';

  for (const raw of linjer) {
    const t = raw.trim();
    if (/^(?:#{1,4}\s*|\*\*)?enighet\b/i.test(t)) {
      modus = 'enighet';
      continue;
    }
    if (/^(?:#{1,4}\s*|\*\*)?uenighet\b/i.test(t)) {
      modus = 'uenighet';
      continue;
    }
    if (/^#{1,4}\s+/.test(t)) {
      modus = 'none';
      continue;
    }
    const punkt = t.replace(/^[-*•]\s+/, '').trim();
    if (!punkt) continue;
    if (modus === 'enighet' && t.startsWith('-')) {
      enighet.push(punkt);
    } else if (modus === 'uenighet' && t.startsWith('-')) {
      uenighet.push(punkt);
    }
  }

  return { enighet, uenighet };
}
