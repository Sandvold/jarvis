import { describe, expect, it } from 'vitest';
import { validerUtklippstavle } from './clipboardValidator';
import { hash6, lagStatusVersjon } from './hash';
import { parseEnighetOgUenighet, parseKjernen } from './kjernenParser';
import { byggPrompt, trimStatusLogg } from './promptBuilder';
import { malStorrelse } from './sizeMeter';
import type { Modus, Prosjekt, StatusMdData, StegTilstand, Tjeneste } from '../types';

const prosjekt: Prosjekt = {
  id: 'jarvis',
  navn: 'Jarvis',
  mappe: 'jarvis',
  prosjektsti: 'C:\\kode\\jarvis',
};

const claude: Tjeneste = {
  id: 'claude',
  navn: 'Claude',
  farge: '#d97706',
  ikon: 'sparkles',
  type: 'web',
  storrelsesgrense: 8000,
};

const antigravity: Tjeneste = {
  id: 'antigravity',
  navn: 'Antigravity',
  farge: '#38bdf8',
  ikon: 'terminal',
  type: 'lokal',
  storrelsesgrense: 12000,
};

const kontrollModus: Modus = {
  id: 'kontroll',
  navn: 'Kontroll / programmering',
  merking: 'kontroll',
  steg: [],
};

const idemyldringModus: Modus = {
  id: 'idemyldring',
  navn: 'Idémyldring',
  merking: 'idemyldring',
  steg: [],
};

const statusMd: StatusMdData = {
  innhold: [
    '## Mål',
    'Bygge Jarvis v1.',
    '',
    '## Kort logg',
    '- 2026-12-01: Oppstart',
    '- 2026-12-02: Besluttet statisk PWA',
    '- 2026-12-03: Kuttet nettleserstyring',
    '- 2026-12-04: Lagt til manuell henting',
    '- 2026-12-05: Klar for v1',
  ].join('\n'),
  hash6: 'abc123',
  dato: '2026-12-11',
  versjonId: '2026-12-11-abc123',
};

describe('hash og statusversjon', () => {
  it('lager deterministisk 6-tegns hash', () => {
    expect(hash6('hei verden')).toHaveLength(6);
    expect(hash6('hei verden')).toBe(hash6('hei\r\nverden'.replace('\r\n', ' ')));
    expect(hash6('a')).not.toBe(hash6('b'));
    const v = lagStatusVersjon('test', '2026-12-11');
    expect(v.versjonId).toBe(`2026-12-11-${v.hash6}`);
  });
});

describe('kjernenParser', () => {
  it('parser ut Kjernen fra markdown-overskrift', () => {
    const tekst = `Lang forklaring her.\n\n## Kjernen\nVelg lokal PWA uten backend.\n\n## Neste\nMer tekst.`;
    const res = parseKjernen(tekst);
    expect(res.manglerKjernen).toBe(false);
    expect(res.kjernen).toBe('Velg lokal PWA uten backend.');
  });

  it('parser ut Kjernen fra inline-format og varsler når den mangler', () => {
    const inline = parseKjernen('Svar.\n\n**Kjernen**: Hold det enkelt.');
    expect(inline.manglerKjernen).toBe(false);
    expect(inline.kjernen).toBe('Hold det enkelt.');

    const mangler = parseKjernen('Bare et vanlig svar uten oppsummering.');
    expect(mangler.manglerKjernen).toBe(true);
    expect(mangler.kjernen).toBeNull();
  });

  it('trekker ut enighet og uenighet fra syntese', () => {
    const syntese = `## Enighet\n- Statisk PWA er riktig\n- Ingen backend\n\n## Uenighet\n- Én eller to repoer`;
    const { enighet, uenighet } = parseEnighetOgUenighet(syntese);
    expect(enighet).toEqual(['Statisk PWA er riktig', 'Ingen backend']);
    expect(uenighet).toEqual(['Én eller to repoer']);
  });
});

describe('sizeMeter', () => {
  it('beregner tegn, ord og estimerte tokens (tegn/4)', () => {
    const m = malStorrelse('a'.repeat(400), 50);
    expect(m.tegn).toBe(400);
    expect(m.ord).toBe(1);
    expect(m.estimerteTokens).toBe(100);
    expect(m.overskredet).toBe(true);
    expect(m.prosent).toBe(200);
  });
});

describe('clipboardValidator', () => {
  it('advarer mot tom tekst, URL og tekst under 20 tegn', () => {
    expect(validerUtklippstavle('').gyldig).toBe(false);
    expect(validerUtklippstavle('https://claude.ai/chat/123').gyldig).toBe(false);
    expect(validerUtklippstavle('Kort tekst').gyldig).toBe(false);
    expect(
      validerUtklippstavle('Dette er et fullstendig svar som er langt nok til å lagres.').gyldig,
    ).toBe(true);
  });
});

describe('promptBuilder og kuttforslag', () => {
  const mal = 'Rolle.\nSpørsmål: {{spørsmål}}\nStatus: {{status}}\nTidligere: {{tidligere}}';

  it('bygger første linje med riktig format og håndterer parallelle steg uavhengig', () => {
    const steg: StegTilstand[] = [
      {
        nummer: 1,
        tjenesteId: 'claude',
        rolle: 'svarer',
        kjorer: 'forst',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'Svar fra steg 1.\n\n## Kjernen\nKjernen 1.',
        kjernen: 'Kjernen 1.',
      },
      {
        nummer: 2,
        tjenesteId: 'gemini',
        rolle: 'svarer',
        kjorer: 'samtidig_med_forrige',
        utforelse: 'manuell',
        status: 'ikke_startet',
      },
    ];

    const res = byggPrompt({
      prosjekt,
      modus: idemyldringModus,
      gjeldendeSteg: steg[1],
      alleSteg: steg,
      tjeneste: claude,
      rolleMal: mal,
      sporsmal: 'Hvordan lagrer vi data?',
      statusMd,
      vedlegg: [],
    });

    expect(res.prompt.startsWith('[Jarvis | prosjekt: Jarvis | status.md: 2026-12-11-abc123 | bygger på: ingen]')).toBe(true);
    expect(res.byggerPaSteg).toEqual([]);
    expect(res.prompt).not.toContain('Svar fra steg 1');
  });

  it('inkluderer siste svar i sin helhet og eldre svar som kun Kjernen med nøytral merking', () => {
    const steg: StegTilstand[] = [
      {
        nummer: 1,
        tjenesteId: 'claude',
        rolle: 'svarer',
        kjorer: 'forst',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'HELT SVAR STEG 1\n\n## Kjernen\nKort kjerne 1.',
        kjernen: 'Kort kjerne 1.',
      },
      {
        nummer: 2,
        tjenesteId: 'gemini',
        rolle: 'kritiserer',
        kjorer: 'etter_forrige',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'HELT SVAR STEG 2\n\n## Kjernen\nKort kjerne 2.',
        kjernen: 'Kort kjerne 2.',
      },
      {
        nummer: 3,
        tjenesteId: 'claude',
        rolle: 'syntese',
        kjorer: 'etter_forrige',
        utforelse: 'manuell',
        status: 'ikke_startet',
      },
    ];

    const res = byggPrompt({
      prosjekt,
      modus: kontrollModus,
      gjeldendeSteg: steg[2],
      alleSteg: steg,
      tjeneste: claude,
      rolleMal: mal,
      sporsmal: 'Hva bør vi velge?',
      statusMd,
      vedlegg: [],
    });

    expect(res.byggerPaSteg).toEqual([1, 2]);
    expect(res.prompt).toContain('bygger på: steg 1,2');
    expect(res.prompt).toContain('### Utkast (Kjernen)\nKort kjerne 1.');
    expect(res.prompt).not.toContain('HELT SVAR STEG 1');
    expect(res.prompt).toContain('### Gjennomgang\nHELT SVAR STEG 2');
  });

  it('sender ikke vedlagt kode til lokalt Antigravity-steg', () => {
    const steg: StegTilstand[] = [
      {
        nummer: 1,
        tjenesteId: 'antigravity',
        rolle: 'sjekker-prosjekt',
        kjorer: 'forst',
        utforelse: 'manuell',
        status: 'ikke_startet',
      },
    ];

    const res = byggPrompt({
      prosjekt,
      modus: kontrollModus,
      gjeldendeSteg: steg[0],
      alleSteg: steg,
      tjeneste: antigravity,
      rolleMal: 'Sjekk {{prosjektsti}} for {{spørsmål}}',
      sporsmal: 'Stemmer dette med koden?',
      statusMd,
      vedlegg: [{ id: '1', navn: 'app.ts', innhold: 'const hemmeligKode = 42;' }],
    });

    expect(res.prompt).toContain('C:\\kode\\jarvis');
    expect(res.prompt).not.toContain('const hemmeligKode = 42;');
  });

  it('foreslår kutt ved overskridelse uten å kutte automatisk', () => {
    const litenGrense: Tjeneste = { ...claude, storrelsesgrense: 50 };
    const steg: StegTilstand[] = [
      {
        nummer: 1,
        tjenesteId: 'claude',
        rolle: 'svarer',
        kjorer: 'forst',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'A'.repeat(600) + '\n\n## Kjernen\nKort.',
        kjernen: 'Kort.',
      },
      {
        nummer: 2,
        tjenesteId: 'gemini',
        rolle: 'kritiserer',
        kjorer: 'etter_forrige',
        utforelse: 'manuell',
        status: 'ikke_startet',
      },
    ];

    const res = byggPrompt({
      prosjekt,
      modus: kontrollModus,
      gjeldendeSteg: steg[1],
      alleSteg: steg,
      tjeneste: litenGrense,
      rolleMal: mal,
      sporsmal: 'Test',
      statusMd,
      vedlegg: [{ id: '1', navn: 'stor.txt', innhold: 'B'.repeat(400) }],
    });

    expect(res.maling.overskredet).toBe(true);
    expect(res.prompt).toContain('A'.repeat(600));
    expect(res.prompt).toContain('B'.repeat(400));
    expect(res.kuttForslag.map((k) => k.type)).toEqual([
      'kutt_status_logg',
      'komprimer_tidligere_svar',
      'fjern_vedlegg',
    ]);

    const medKutt = byggPrompt({
      prosjekt,
      modus: kontrollModus,
      gjeldendeSteg: steg[1],
      alleSteg: steg,
      tjeneste: litenGrense,
      rolleMal: mal,
      sporsmal: 'Test',
      statusMd,
      vedlegg: [{ id: '1', navn: 'stor.txt', innhold: 'B'.repeat(400) }],
      kuttValg: {
        kuttStatusLogg: true,
        komprimerAlleSvarTilKjernen: true,
        fjernVedlegg: true,
      },
    });

    expect(medKutt.prompt).not.toContain('A'.repeat(600));
    expect(medKutt.prompt).not.toContain('B'.repeat(400));
    expect(trimStatusLogg(statusMd.innhold, 3)).toContain('eldre logglinjer utelatt');
  });
});
