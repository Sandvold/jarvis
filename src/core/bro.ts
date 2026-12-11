/**
 * Samtale mellom Jarvis-appen og Jarvis-bro-skriptet (Tampermonkey) via window.postMessage.
 * Skriptet legger prompten inn i Claude, Gemini, ChatGPT eller Antigravity i dine vanlige faner,
 * og sender svaret tilbake. Appen kan ikke se noe annet enn disse meldingene.
 */

export const BRO_INSTALL_URL =
  'https://raw.githubusercontent.com/Sandvold/jarvis/main/userscript/jarvis-bro.user.js';

export type BroTilstand =
  | 'apner_fane'
  | 'fane_apnet'
  | 'skriver_inn'
  | 'sendt'
  | 'svarer'
  | 'ferdig'
  | 'feil';

export type BroHendelse =
  | { type: 'hello'; versjon: string; tjenester: string[] }
  | {
      type: 'status';
      id: string;
      tilstand: BroTilstand;
      tegn?: number;
      delvis?: string;
      tekst?: string;
      melding?: string;
    };

const TILSTANDER: BroTilstand[] = [
  'apner_fane',
  'fane_apnet',
  'skriver_inn',
  'sendt',
  'svarer',
  'ferdig',
  'feil',
];

export const BRO_TILSTAND_TEKST: Record<BroTilstand, string> = {
  apner_fane: 'Åpner fane …',
  fane_apnet: 'Fanen er åpnet, venter på siden …',
  skriver_inn: 'Skriver inn prompten …',
  sendt: 'Prompten er sendt, venter på svar …',
  svarer: 'Svarer …',
  ferdig: 'Ferdig',
  feil: 'Feilet',
};

export function lagOppdragId(): string {
  const tilfeldig = Math.random().toString(36).slice(2, 10);
  return `j-${Date.now().toString(36)}-${tilfeldig}`;
}

/** Meldingen som sendes til skriptet for å starte ett steg. */
export function lagOppdragMelding(args: {
  id: string;
  tjeneste: string;
  url?: string;
  prompt: string;
}) {
  return { jarvis: true, fra: 'app', type: 'oppdrag', ...args };
}

export function lagPingMelding() {
  return { jarvis: true, fra: 'app', type: 'ping' };
}

export function lagAvbrytMelding(id: string) {
  return { jarvis: true, fra: 'app', type: 'avbryt', id };
}

/** Leser en innkommende melding. Alt som ikke ser helt riktig ut, gir null. */
export function tolkBroMelding(data: unknown): BroHendelse | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.jarvis !== true || d.fra !== 'bro') return null;
  if (d.type === 'hello') {
    return {
      type: 'hello',
      versjon: typeof d.versjon === 'string' ? d.versjon : '?',
      tjenester: Array.isArray(d.tjenester)
        ? d.tjenester.filter((x): x is string => typeof x === 'string')
        : [],
    };
  }
  if (d.type === 'status') {
    if (typeof d.id !== 'string' || !TILSTANDER.includes(d.tilstand as BroTilstand)) return null;
    return {
      type: 'status',
      id: d.id,
      tilstand: d.tilstand as BroTilstand,
      tegn: typeof d.tegn === 'number' ? d.tegn : undefined,
      delvis: typeof d.delvis === 'string' ? d.delvis : undefined,
      tekst: typeof d.tekst === 'string' ? d.tekst : undefined,
      melding: typeof d.melding === 'string' ? d.melding : undefined,
    };
  }
  return null;
}

/** Hvilke steg som er neste å kjøre, og hvilke som hører til samme parallelle gruppe. */
export function finnNesteGruppe<
  T extends { kjorer: string; status: string; nummer: number },
>(steg: T[]): T[] {
  const ferdig = (s: T) => s.kjorer === 'av' || s.status === 'hoppet_over' || s.status === 'fullfort';
  const idx = steg.findIndex((s) => !ferdig(s));
  if (idx < 0) return [];
  const gruppe = [steg[idx]];
  for (let i = idx + 1; i < steg.length && steg[i].kjorer === 'samtidig_med_forrige'; i += 1) {
    if (!ferdig(steg[i])) gruppe.push(steg[i]);
  }
  return gruppe;
}
