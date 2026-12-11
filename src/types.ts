export type TjenesteType = 'web' | 'lokal';

export interface Tjeneste {
  id: string;
  navn: string;
  farge: string;
  ikon: string;
  type: TjenesteType;
  /** Maks estimerte tokens per prompt for denne tjenesten */
  storrelsesgrense: number;
  standardUrl?: string;
  urlPerProsjekt?: Record<string, string>;
  /** Navn på tjenesten i Jarvis-bro-skriptet. Finnes det, kan steget kjøres automatisk. */
  bro?: 'claude' | 'gemini' | 'chatgpt' | 'antigravity';
}

export interface Prosjekt {
  id: string;
  navn: string;
  /** Mappenavn under prosjekter/ i datamappen */
  mappe: string;
  /** GitHub-repo som `eier/navn` eller full github.com-adresse */
  repo?: string;
  /** Gren i repoet, standard er main */
  repoGren?: string;
}

export type KjorerTiming = 'forst' | 'etter_forrige' | 'samtidig_med_forrige' | 'av';

export type UtforelseType = 'manuell' | 'auto';

export interface StegMal {
  tjenesteId: string;
  rolle: string;
  kjorer: KjorerTiming;
  /** Reservert felt; bare 'manuell' implementeres i v1 */
  utforelse?: UtforelseType;
}

export type MerkingType = 'idemyldring' | 'kontroll' | 'egen';

export interface Modus {
  id: string;
  navn: string;
  beskrivelse?: string;
  merking: MerkingType;
  steg: StegMal[];
}

export interface RolleInfo {
  navn: string;
  beskrivelse?: string;
}

export interface JarvisConfig {
  tjenester: Tjeneste[];
  prosjekter: Prosjekt[];
  moduser: Modus[];
  roller?: Record<string, RolleInfo>;
  /** GitHub-brukere hvis offentlige repoer vises i prosjektlisten */
  githubBrukere?: string[];
}

export type StegStatus =
  | 'ikke_startet'
  | 'kopiert'
  | 'venter_pa_svar'
  | 'svar_mottatt'
  | 'fullfort'
  | 'hoppet_over';

export interface StegVersjon {
  versjon: number;
  tidspunkt: string;
  prompt?: string;
  svar?: string;
  kjernen?: string;
  tenkning?: string;
}

export interface StegTilstand {
  nummer: number;
  tjenesteId: string;
  rolle: string;
  kjorer: KjorerTiming;
  utforelse: UtforelseType;
  status: StegStatus;
  prompt?: string;
  svar?: string;
  kjernen?: string;
  tenkning?: string;
  manglerKjernen?: boolean;
  enighet?: string[];
  uenighet?: string[];
  tidspunktKopiert?: string;
  tidspunktSvar?: string;
  tidligereVersjoner?: StegVersjon[];
}

export interface Vedlegg {
  id: string;
  navn: string;
  innhold: string;
}

export interface StatusMdData {
  innhold: string;
  hash6: string;
  dato: string;
  versjonId: string;
  /** false når status.md ikke finnes på GitHub ennå */
  finnes?: boolean;
  /** Forrige kjente versjon av innholdet (hentet i nettleseren), brukt til linjediff */
  forrige?: string;
}

export interface StorrelseMaling {
  tegn: number;
  ord: number;
  estimerteTokens: number;
  grense: number;
  overskredet: boolean;
  prosent: number;
}

export type KuttType =
  | 'kutt_status_logg'
  | 'komprimer_tidligere_svar'
  | 'fjern_vedlegg';

export interface KuttForslag {
  id: string;
  type: KuttType;
  beskrivelse: string;
  spartTegn: number;
  spartTokens: number;
}

export interface PromptByggResultat {
  prompt: string;
  byggerPaSteg: number[];
  manglerKjernenISteg: number[];
  maling: StorrelseMaling;
  kuttForslag: KuttForslag[];
}

export interface KjoringMeta {
  id: string;
  prosjektId: string;
  modusId: string;
  sporsmal: string;
  statusMdVersjon: string;
  opprettet: string;
  oppdatert: string;
  steg: Array<{
    nummer: number;
    tjenesteId: string;
    rolle: string;
    kjorer: KjorerTiming;
    utforelse: UtforelseType;
    status: StegStatus;
    tidspunktKopiert?: string;
    tidspunktSvar?: string;
  }>;
}
