import { lagRepoLinjer, lagRepoUrl } from './repoLenke';
import { malStorrelse } from './sizeMeter';
import type {
  KuttForslag,
  Modus,
  PromptByggResultat,
  Prosjekt,
  StatusMdData,
  StegTilstand,
  Tjeneste,
  Vedlegg,
} from '../types';

export interface KuttValg {
  kuttStatusLogg?: boolean;
  komprimerAlleSvarTilKjernen?: boolean;
  fjernVedlegg?: boolean;
}

export interface ByggPromptInput {
  prosjekt: Prosjekt;
  modus: Modus;
  gjeldendeSteg: StegTilstand;
  alleSteg: StegTilstand[];
  tjeneste: Tjeneste;
  rolleMal: string;
  sporsmal: string;
  statusMd: StatusMdData;
  vedlegg: Vedlegg[];
  kuttValg?: KuttValg;
}

/**
 * Kutter eldre logglinjer i `Kort logg`-seksjonen av status.md,
 * og beholder de siste `beholdAntall` logglinjene.
 */
export function trimStatusLogg(statusTekst: string, beholdAntall = 3): string {
  const linjer = statusTekst.replace(/\r\n/g, '\n').split('\n');
  const loggStart = linjer.findIndex((l) => /^#{1,4}\s*kort logg\b/i.test(l.trim()));
  if (loggStart === -1) return statusTekst;

  let loggSlutt = linjer.length;
  for (let i = loggStart + 1; i < linjer.length; i++) {
    if (/^#{1,4}\s+\S/.test(linjer[i].trim())) {
      loggSlutt = i;
      break;
    }
  }

  const loggInnhold = linjer.slice(loggStart + 1, loggSlutt);
  const ikkeTomme = loggInnhold.filter((l) => l.trim().length > 0);
  if (ikkeTomme.length <= beholdAntall) return statusTekst;

  const antallKuttet = ikkeTomme.length - beholdAntall;
  const beholdte = ikkeTomme.slice(-beholdAntall);
  const nyLogg = [`[... ${antallKuttet} eldre logglinjer utelatt ...]`, ...beholdte, ''];

  return [
    ...linjer.slice(0, loggStart + 1),
    ...nyLogg,
    ...linjer.slice(loggSlutt),
  ].join('\n');
}

function finnByggerPaSteg(
  gjeldendeSteg: StegTilstand,
  alleSteg: StegTilstand[],
): StegTilstand[] {
  if (gjeldendeSteg.kjorer === 'forst' || gjeldendeSteg.kjorer === 'av') {
    return [];
  }

  const indeks = alleSteg.findIndex((s) => s.nummer === gjeldendeSteg.nummer);
  if (indeks <= 0) return [];

  // Hvis steget kjører samtidig med forrige, finn starten på parallellgruppen
  let gruppeStart = indeks;
  while (
    gruppeStart > 0 &&
    alleSteg[gruppeStart].kjorer === 'samtidig_med_forrige'
  ) {
    gruppeStart--;
  }

  // Parallelle steg ser kun steg som kom FØR parallellgruppen
  return alleSteg
    .slice(0, gruppeStart)
    .filter(
      (s) =>
        s.status !== 'hoppet_over' &&
        s.kjorer !== 'av' &&
        Boolean(s.svar && s.svar.trim()),
    );
}

/**
 * Finner steg-numrene i den siste gruppen blant tidligere steg. En gruppe er
 * ett steg, eller flere som kjører samtidig med hverandre.
 */
function finnSisteGruppe(
  byggerPa: StegTilstand[],
  alleSteg: StegTilstand[],
): Set<number> {
  const resultat = new Set<number>();
  if (byggerPa.length === 0) return resultat;

  const siste = byggerPa[byggerPa.length - 1];
  let indeks = alleSteg.findIndex((s) => s.nummer === siste.nummer);
  if (indeks < 0) return resultat;

  resultat.add(alleSteg[indeks].nummer);
  while (indeks > 0 && alleSteg[indeks].kjorer === 'samtidig_med_forrige') {
    indeks--;
    resultat.add(alleSteg[indeks].nummer);
  }
  return resultat;
}

function hentEtikett(
  steg: StegTilstand,
  indeksIGruppe: number,
  merking: Modus['merking'],
): string {
  if (merking === 'idemyldring') {
    if (steg.rolle === 'sjekker-prosjekt') return 'Prosjektsjekk';
    if (indeksIGruppe === 0) return 'Forslag A';
    if (indeksIGruppe === 1) return 'Forslag B';
    if (indeksIGruppe === 2) return 'Prosjektsjekk';
    return `Innspill ${indeksIGruppe + 1}`;
  }
  if (merking === 'kontroll') {
    if (steg.rolle === 'sjekker-prosjekt') return 'Prosjektsjekk';
    if (indeksIGruppe === 0) return 'Utkast';
    if (indeksIGruppe === 1) return 'Gjennomgang';
    if (indeksIGruppe === 2) return 'Prosjektsjekk';
    return `Innspill ${indeksIGruppe + 1}`;
  }
  return `Steg ${steg.nummer} (${steg.rolle})`;
}

function settInnPlassholdere(
  mal: string,
  verdier: {
    sporsmal: string;
    status: string;
    tidligere: string;
    repo: string;
  },
): string {
  let resultat = mal;
  const harSporsmal = /\{\{spørsmål\}\}/i.test(resultat);
  const harStatus = /\{\{status\}\}/i.test(resultat);
  const harTidligere = /\{\{tidligere\}\}/i.test(resultat);

  resultat = resultat
    .replace(/\{\{spørsmål\}\}/gi, verdier.sporsmal)
    .replace(/\{\{status\}\}/gi, verdier.status)
    .replace(/\{\{tidligere\}\}/gi, verdier.tidligere)
    .replace(/\{\{(?:repo|prosjektsti)\}\}/gi, verdier.repo);

  const ekstra: string[] = [];
  if (!harSporsmal && verdier.sporsmal) {
    ekstra.push(`## Spørsmål\n${verdier.sporsmal}`);
  }
  if (!harStatus && verdier.status) {
    ekstra.push(`## Prosjektstatus (status.md)\n${verdier.status}`);
  }
  if (!harTidligere && verdier.tidligere) {
    ekstra.push(`## Tidligere svar\n${verdier.tidligere}`);
  }

  return ekstra.length > 0 ? `${resultat}\n\n${ekstra.join('\n\n')}` : resultat;
}

function byggPromptTekst(
  input: ByggPromptInput,
  kuttValg: KuttValg,
): {
  prompt: string;
  byggerPaSteg: number[];
  manglerKjernenISteg: number[];
} {
  const {
    prosjekt,
    modus,
    gjeldendeSteg,
    alleSteg,
    tjeneste,
    rolleMal,
    sporsmal,
    statusMd,
    vedlegg,
  } = input;

  const byggerPa = finnByggerPaSteg(gjeldendeSteg, alleSteg);
  const byggerPaSteg = byggerPa.map((s) => s.nummer);
  const manglerKjernenISteg: number[] = [];

  // Hele den siste gruppen (alle parallelle steg rett før dette steget) sendes
  // i sin helhet, slik at parallelle svar behandles likt. Et prosjektsjekk-steg
  // skal verifisere påstander og får derfor alle tidligere svar i sin helhet.
  const fulleSteg = finnSisteGruppe(byggerPa, alleSteg);
  const alleFulle = gjeldendeSteg.rolle === 'sjekker-prosjekt';

  const tidligereBlokker = byggerPa.map((s, idx) => {
    const etikett = hentEtikett(s, idx, modus.merking);
    const skalVaereFull = alleFulle || fulleSteg.has(s.nummer);
    const brukKunKjernen =
      Boolean(kuttValg.komprimerAlleSvarTilKjernen) || !skalVaereFull;

    if (!brukKunKjernen) {
      return `### ${etikett}\n${(s.svar ?? '').trim()}`;
    }

    if (s.kjernen && s.kjernen.trim()) {
      return `### ${etikett} (Kjernen)\n${s.kjernen.trim()}`;
    }

    manglerKjernenISteg.push(s.nummer);
    return `### ${etikett} (mangler Kjernen — fulltekst)\n${(s.svar ?? '').trim()}`;
  });

  const tidligereTekst =
    tidligereBlokker.length > 0
      ? tidligereBlokker.join('\n\n')
      : '(Ingen tidligere svar i dette steget.)';

  const statusTekst = kuttValg.kuttStatusLogg
    ? trimStatusLogg(statusMd.innhold)
    : statusMd.innhold;

  const repoUrl = lagRepoUrl(prosjekt);

  const byggerPaHeader =
    byggerPaSteg.length > 0 ? `steg ${byggerPaSteg.join(',')}` : 'ingen';
  const headerLinje = `[Jarvis | prosjekt: ${prosjekt.navn} | status.md: ${statusMd.versjonId} | bygger på: ${byggerPaHeader}]`;

  const kropp = settInnPlassholdere(rolleMal.trim(), {
    sporsmal: sporsmal.trim(),
    status: statusTekst.trim(),
    tidligere: tidligereTekst,
    repo: repoUrl ?? '(ikke oppgitt i config)',
  });

  const repoLinje = lagRepoLinjer(prosjekt, tjeneste.type === 'lokal');
  const deler = repoLinje ? [headerLinje, repoLinje, kropp] : [headerLinje, kropp];

  if (tjeneste.type === 'lokal') {
    if (!repoUrl) {
      deler.push('[Agent: ingen repo er oppgitt i config for dette prosjektet.]');
    }
  } else if (vedlegg.length > 0 && !kuttValg.fjernVedlegg) {
    const vedleggTekst = vedlegg
      .map((v) => `### Vedlegg: ${v.navn}\n\`\`\`\n${v.innhold}\n\`\`\``)
      .join('\n\n');
    deler.push(`## Tekstvedlegg\n${vedleggTekst}`);
  }

  return {
    prompt: deler.join('\n\n'),
    byggerPaSteg,
    manglerKjernenISteg,
  };
}

/**
 * Bygger ferdig prompt for ett steg, måler størrelse mot tjenestens grense,
 * og foreslår kutt ved overskridelse (uten å kutte automatisk).
 */
export function byggPrompt(input: ByggPromptInput): PromptByggResultat {
  const kuttValg = input.kuttValg ?? {};
  const { prompt, byggerPaSteg, manglerKjernenISteg } = byggPromptTekst(
    input,
    kuttValg,
  );
  const maling = malStorrelse(prompt, input.tjeneste.storrelsesgrense);
  const kuttForslag: KuttForslag[] = [];

  if (maling.overskredet) {
    if (!kuttValg.kuttStatusLogg) {
      const test = byggPromptTekst(input, { ...kuttValg, kuttStatusLogg: true });
      const spartTegn = prompt.length - test.prompt.length;
      if (spartTegn > 0) {
        kuttForslag.push({
          id: 'kutt_status_logg',
          type: 'kutt_status_logg',
          beskrivelse: 'Kutt eldre logglinjer i status.md (behold siste 3)',
          spartTegn,
          spartTokens: Math.ceil(spartTegn / 4),
        });
      }
    }

    if (!kuttValg.komprimerAlleSvarTilKjernen && byggerPaSteg.length > 0) {
      const test = byggPromptTekst(input, {
        ...kuttValg,
        komprimerAlleSvarTilKjernen: true,
      });
      const spartTegn = prompt.length - test.prompt.length;
      if (spartTegn > 0) {
        kuttForslag.push({
          id: 'komprimer_tidligere_svar',
          type: 'komprimer_tidligere_svar',
          beskrivelse: 'Komprimer også siste tidligere svar til kun Kjernen',
          spartTegn,
          spartTokens: Math.ceil(spartTegn / 4),
        });
      }
    }

    if (
      !kuttValg.fjernVedlegg &&
      input.tjeneste.type !== 'lokal' &&
      input.vedlegg.length > 0
    ) {
      const test = byggPromptTekst(input, { ...kuttValg, fjernVedlegg: true });
      const spartTegn = prompt.length - test.prompt.length;
      if (spartTegn > 0) {
        kuttForslag.push({
          id: 'fjern_vedlegg',
          type: 'fjern_vedlegg',
          beskrivelse: 'Fjern tekstvedlegg fra dette steget',
          spartTegn,
          spartTokens: Math.ceil(spartTegn / 4),
        });
      }
    }
  }

  return {
    prompt,
    byggerPaSteg,
    manglerKjernenISteg,
    maling,
    kuttForslag,
  };
}
