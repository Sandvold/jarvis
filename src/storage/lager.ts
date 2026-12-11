import { STANDARD_KILDE, lagRawUrl } from '../core/dataKilde';
import { lagStatusVersjon } from '../core/hash';
import { lagRepoProsjekt, parseRepoListe } from '../core/repoListe';
import { parseKjernen } from '../core/kjernenParser';
import { lagManglendeStatusTekst } from '../core/statusMal';
import type {
  JarvisConfig,
  KjoringMeta,
  Prosjekt,
  StatusMdData,
  StegTilstand,
  StegVersjon,
} from '../types';

/**
 * Lagring uten lokal mappe:
 * - config, rollemaler og status.md leses fra GitHub (offentlig repo, ingen innlogging)
 * - kjøringer (prompter og svar underveis) lagres i nettleseren (IndexedDB)
 * - sist hentede data caches, så appen kan åpnes uten nett
 */

const DB_NAVN = 'jarvis-lager';
const BUTIKK_KJORINGER = 'kjoringer';
const BUTIKK_CACHE = 'cache';

let brukteCache = false;

export function harBruktCache(): boolean {
  return brukteCache;
}

function apneDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAVN, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BUTIKK_KJORINGER)) db.createObjectStore(BUTIKK_KJORINGER);
      if (!db.objectStoreNames.contains(BUTIKK_CACHE)) db.createObjectStore(BUTIKK_CACHE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function skriv(butikk: string, nokkel: string, verdi: string): Promise<void> {
  const db = await apneDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(butikk, 'readwrite');
    tx.objectStore(butikk).put(verdi, nokkel);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function les(butikk: string, nokkel: string): Promise<string | null> {
  const db = await apneDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(butikk, 'readonly').objectStore(butikk).get(nokkel);
    req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
    req.onerror = () => reject(req.error);
  });
}

/** Rydder bort mappehåndtaket fra den gamle løsningen med lokal datamappe. */
export function ryddGammeltMappehandtak(): void {
  try {
    indexedDB.deleteDatabase('jarvis-lokal-db');
  } catch {
    // ingen betydning
  }
}

/**
 * Henter en tekstfil fra datamappen på GitHub. Gir null hvis filen ikke finnes.
 * Ved nettfeil brukes sist hentede kopi hvis den finnes.
 */
async function hentTekst(sti: string): Promise<string | null> {
  const url = `${lagRawUrl(sti)}?t=${Date.now()}`;
  try {
    const svar = await fetch(url, { cache: 'no-store' });
    if (svar.status === 404) return null;
    if (!svar.ok) throw new Error(`GitHub svarte ${svar.status}`);
    const tekst = await svar.text();
    try {
      await skriv(BUTIKK_CACHE, sti, tekst);
    } catch {
      // cache er bare en bonus
    }
    return tekst;
  } catch (err) {
    let cachet: string | null = null;
    try {
      cachet = await les(BUTIKK_CACHE, sti);
    } catch {
      cachet = null;
    }
    if (cachet !== null) {
      brukteCache = true;
      return cachet;
    }
    throw new Error(
      `Kunne ikke hente ${sti} fra GitHub (${err instanceof Error ? err.message : 'ukjent feil'}). Sjekk nettforbindelsen.`,
    );
  }
}

export async function lesConfig(): Promise<JarvisConfig> {
  brukteCache = false;
  const tekst = await hentTekst('config.json');
  if (!tekst) {
    throw new Error(
      `Fant ikke config.json i ${STANDARD_KILDE.repo}/${STANDARD_KILDE.mappe} på GitHub.`,
    );
  }
  const parsed = JSON.parse(tekst) as JarvisConfig;
  if (
    !Array.isArray(parsed.tjenester) ||
    !Array.isArray(parsed.prosjekter) ||
    !Array.isArray(parsed.moduser)
  ) {
    throw new Error('config.json mangler tjenester, prosjekter eller moduser.');
  }
  return parsed;
}

export async function lesRolleMaler(roller: string[]): Promise<Record<string, string>> {
  const treff = await Promise.all(
    roller.map(async (rolle) => [rolle, await hentTekst(`prompts/${rolle}.md`)] as const),
  );
  const resultat: Record<string, string> = {};
  for (const [rolle, tekst] of treff) {
    if (tekst !== null) resultat[rolle] = tekst;
  }
  return resultat;
}

export function statusSti(prosjekt: Prosjekt): string {
  return `prosjekter/${prosjekt.mappe}/status.md`;
}

export async function lesStatusMd(prosjekt: Prosjekt): Promise<StatusMdData> {
  const sti = statusSti(prosjekt);
  // Forrige kopi må leses før hentTekst overskriver cachen med den nye
  let gammel: string | null = null;
  try {
    gammel = await les(BUTIKK_CACHE, sti);
  } catch {
    gammel = null;
  }
  const tekst = await hentTekst(sti);
  const innhold = tekst ?? lagManglendeStatusTekst(prosjekt.navn);
  const forrigeNokkel = `forrige/${sti}`;
  let forrige: string | undefined;
  try {
    if (tekst !== null && gammel !== null && gammel !== tekst) {
      await skriv(BUTIKK_CACHE, forrigeNokkel, gammel);
      forrige = gammel;
    } else {
      forrige = (await les(BUTIKK_CACHE, forrigeNokkel)) ?? undefined;
    }
  } catch {
    forrige = undefined;
  }
  return { innhold, ...lagStatusVersjon(innhold), finnes: tekst !== null, forrige };
}

/**
 * Henter en brukers offentlige repoer fra GitHub som prosjekter (private repoer vises ikke
 * uten innlogging). Feiler stille og bruker sist hentede liste, siden dette bare er en bekvemmelighet.
 */
export async function hentGithubRepoer(bruker: string): Promise<Prosjekt[]> {
  if (!/^[A-Za-z0-9-]+$/.test(bruker)) return [];
  const nokkel = `repoer/${bruker}`;
  try {
    const svar = await fetch(
      `https://api.github.com/users/${bruker}/repos?per_page=100&sort=pushed`,
      { headers: { Accept: 'application/vnd.github+json' } },
    );
    if (!svar.ok) throw new Error(`GitHub svarte ${svar.status}`);
    const tekst = await svar.text();
    try {
      await skriv(BUTIKK_CACHE, nokkel, tekst);
    } catch {
      // cache er bare en bonus
    }
    return parseRepoListe(JSON.parse(tekst)).map(lagRepoProsjekt);
  } catch {
    try {
      const cachet = await les(BUTIKK_CACHE, nokkel);
      return cachet ? parseRepoListe(JSON.parse(cachet)).map(lagRepoProsjekt) : [];
    } catch {
      return [];
    }
  }
}

export function lagKjoringMappeNavn(dato = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dato.getFullYear()}-${pad(dato.getMonth() + 1)}-${pad(dato.getDate())}_${pad(dato.getHours())}-${pad(dato.getMinutes())}-${pad(dato.getSeconds())}`;
}

function kjoringNokkel(prosjekt: Prosjekt, kjoringId: string, fil: string): string {
  return `${prosjekt.mappe}/${kjoringId}/${fil}`;
}

export async function lagreKjoringMeta(
  prosjekt: Prosjekt,
  kjoringId: string,
  meta: KjoringMeta,
): Promise<void> {
  await skriv(
    BUTIKK_KJORINGER,
    kjoringNokkel(prosjekt, kjoringId, 'kjøring.json'),
    JSON.stringify(meta, null, 2),
  );
}

export async function lagreStegPrompt(
  prosjekt: Prosjekt,
  kjoringId: string,
  stegNummer: number,
  prompt: string,
): Promise<void> {
  await skriv(
    BUTIKK_KJORINGER,
    kjoringNokkel(prosjekt, kjoringId, `steg-${stegNummer}-prompt.md`),
    prompt,
  );
}

export async function lagreStegSvar(
  prosjekt: Prosjekt,
  kjoringId: string,
  stegNummer: number,
  svar: string,
  tenkning?: string,
): Promise<void> {
  await skriv(
    BUTIKK_KJORINGER,
    kjoringNokkel(prosjekt, kjoringId, `steg-${stegNummer}-svar.md`),
    svar,
  );
  if (tenkning && tenkning.trim()) {
    await skriv(
      BUTIKK_KJORINGER,
      kjoringNokkel(prosjekt, kjoringId, `steg-${stegNummer}-tenkning.md`),
      tenkning,
    );
  }
}

export async function arkiverStegVersjon(
  prosjekt: Prosjekt,
  kjoringId: string,
  steg: StegTilstand,
  versjon: StegVersjon,
): Promise<void> {
  const prefiks = `arkiv/v${versjon.versjon}-steg-${steg.nummer}`;
  if (versjon.prompt) {
    await skriv(BUTIKK_KJORINGER, kjoringNokkel(prosjekt, kjoringId, `${prefiks}-prompt.md`), versjon.prompt);
  }
  if (versjon.svar) {
    await skriv(BUTIKK_KJORINGER, kjoringNokkel(prosjekt, kjoringId, `${prefiks}-svar.md`), versjon.svar);
  }
  if (versjon.tenkning) {
    await skriv(BUTIKK_KJORINGER, kjoringNokkel(prosjekt, kjoringId, `${prefiks}-tenkning.md`), versjon.tenkning);
  }
}

/** Alle lagrede kjøringer for et prosjekt, nyeste først. */
export async function listKjoringer(prosjekt: Prosjekt): Promise<KjoringMeta[]> {
  const db = await apneDb();
  const prefiks = `${prosjekt.mappe}/`;
  const metaer = await new Promise<KjoringMeta[]>((resolve, reject) => {
    const ut: KjoringMeta[] = [];
    const req = db
      .transaction(BUTIKK_KJORINGER, 'readonly')
      .objectStore(BUTIKK_KJORINGER)
      .openCursor(IDBKeyRange.bound(prefiks, `${prefiks}\uffff`));
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(ut);
      if (typeof c.key === 'string' && c.key.endsWith('/kjøring.json') && typeof c.value === 'string') {
        try {
          ut.push(JSON.parse(c.value) as KjoringMeta);
        } catch {
          // hopper over ødelagt oppføring
        }
      }
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
  return metaer.sort((a, b) => b.oppdatert.localeCompare(a.oppdatert));
}

/** Leser svar, prompt og tenkning for hvert steg i en lagret kjøring. */
export async function lesKjoringSteg(
  prosjekt: Prosjekt,
  meta: KjoringMeta,
): Promise<StegTilstand[]> {
  return Promise.all(
    meta.steg.map(async (s) => {
      const hent = (fil: string) => les(BUTIKK_KJORINGER, kjoringNokkel(prosjekt, meta.id, fil));
      const [prompt, svar, tenkning] = await Promise.all([
        hent(`steg-${s.nummer}-prompt.md`),
        hent(`steg-${s.nummer}-svar.md`),
        hent(`steg-${s.nummer}-tenkning.md`),
      ]);
      const steg: StegTilstand = { ...s };
      if (prompt) steg.prompt = prompt;
      if (svar) {
        steg.svar = svar;
        const res = parseKjernen(svar);
        steg.kjernen = res.kjernen ?? undefined;
        steg.manglerKjernen = res.manglerKjernen;
      }
      if (tenkning) steg.tenkning = tenkning;
      return steg;
    }),
  );
}
