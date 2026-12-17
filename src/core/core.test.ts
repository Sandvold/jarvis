import { describe, expect, it } from 'vitest';
import { validerUtklippstavle } from './clipboardValidator';
import { hash6, lagStatusVersjon } from './hash';
import { parseEnighetOgUenighet, parseKjernen } from './kjernenParser';
import { byggPrompt, trimStatusLogg } from './promptBuilder';
import { lagOpprettUrl, lagRawUrl, lagRedigerUrl } from './dataKilde';
import { lagKjoringMarkdown } from './kjoringExport';
import { lagRepoUrl, normaliserRepo } from './repoLenke';
import { lagRepoProsjekt, parseRepoListe, utenDuplikater } from './repoListe';
import { finnNesteGruppe, lagOppdragId, tolkBroMelding } from './bro';
import { lagNyStatusTekst } from './statusMal';
import { linjeDiff, harEndringer } from './linjediff';
import { parseStatusSeksjoner } from './statusSeksjoner';
import { OPPFOLGING_KNAPPER } from './sporsmalMaler';
import { malStorrelse } from './sizeMeter';
import { ordneSvarSteg } from './sisteSteg';
import { finnTjenesteMal } from './tjenesteUrl';
import type { Modus, Prosjekt, StatusMdData, StegTilstand, Tjeneste } from '../types';

const prosjekt: Prosjekt = {
  id: 'jarvis',
  navn: 'Jarvis',
  mappe: 'jarvis',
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
      prosjekt: { ...prosjekt, repo: 'Sandvold/jarvis' },
      modus: kontrollModus,
      gjeldendeSteg: steg[0],
      alleSteg: steg,
      tjeneste: antigravity,
      rolleMal: 'Sjekk {{repo}} for {{spørsmål}}',
      sporsmal: 'Stemmer dette med koden?',
      statusMd,
      vedlegg: [{ id: '1', navn: 'app.ts', innhold: 'const hemmeligKode = 42;' }],
    });

    expect(res.prompt).toContain('https://github.com/Sandvold/jarvis');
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

describe('likebehandling av parallelle svar og prosjektsjekk', () => {
  const steg = (overstyr?: Partial<StegTilstand>[]): StegTilstand[] => {
    const base: StegTilstand[] = [
      {
        nummer: 1,
        tjenesteId: 'claude',
        rolle: 'svarer',
        kjorer: 'forst',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'HELT SVAR A\n\n## Kjernen\nKjerne A.',
        kjernen: 'Kjerne A.',
      },
      {
        nummer: 2,
        tjenesteId: 'gemini',
        rolle: 'svarer',
        kjorer: 'samtidig_med_forrige',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'HELT SVAR B\n\n## Kjernen\nKjerne B.',
        kjernen: 'Kjerne B.',
      },
      {
        nummer: 3,
        tjenesteId: 'antigravity',
        rolle: 'sjekker-prosjekt',
        kjorer: 'etter_forrige',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'HELT SVAR PROSJEKT\n\n## Kjernen\nKjerne P.',
        kjernen: 'Kjerne P.',
      },
      {
        nummer: 4,
        tjenesteId: 'claude',
        rolle: 'syntese',
        kjorer: 'etter_forrige',
        utforelse: 'manuell',
        status: 'ikke_startet',
      },
    ];
    return base.map((s, i) => ({ ...s, ...(overstyr?.[i] ?? {}) }));
  };

  const bygg = (liste: StegTilstand[], nr: number, tjeneste: Tjeneste) =>
    byggPrompt({
      prosjekt,
      modus: idemyldringModus,
      gjeldendeSteg: liste[nr - 1],
      alleSteg: liste,
      tjeneste,
      rolleMal: 'Mal {{tidligere}}',
      sporsmal: 'Spørsmål?',
      statusMd,
      vedlegg: [],
    });

  it('prosjektsjekk får begge parallelle svar i sin helhet', () => {
    const res = bygg(steg(), 3, antigravity);
    expect(res.prompt).toContain('### Forslag A\nHELT SVAR A');
    expect(res.prompt).toContain('### Forslag B\nHELT SVAR B');
  });

  it('prosjektsjekk får alle tidligere svar i sin helhet også i sekvens', () => {
    const liste: StegTilstand[] = [
      { ...steg()[0] },
      { ...steg()[1], kjorer: 'etter_forrige', rolle: 'kritiserer' },
      { ...steg()[2] },
    ];
    const res = byggPrompt({
      prosjekt,
      modus: kontrollModus,
      gjeldendeSteg: liste[2],
      alleSteg: liste,
      tjeneste: antigravity,
      rolleMal: 'Mal {{tidligere}}',
      sporsmal: 'Spørsmål?',
      statusMd,
      vedlegg: [],
    });
    expect(res.prompt).toContain('### Utkast\nHELT SVAR A');
    expect(res.prompt).toContain('### Gjennomgang\nHELT SVAR B');
  });

  it('syntese får siste steg i sin helhet og parallelle svar som Kjernen', () => {
    const res = bygg(steg(), 4, claude);
    expect(res.prompt).toContain('### Forslag A (Kjernen)\nKjerne A.');
    expect(res.prompt).toContain('### Forslag B (Kjernen)\nKjerne B.');
    expect(res.prompt).toContain('### Prosjektsjekk\nHELT SVAR PROSJEKT');
    expect(res.prompt).not.toContain('HELT SVAR A');
  });

  it('en parallellgruppe rett før steget sendes i sin helhet til begge', () => {
    const liste: StegTilstand[] = [
      steg()[0],
      steg()[1],
      { ...steg()[3], nummer: 3, status: 'ikke_startet' },
    ];
    const res = bygg(liste, 3, claude);
    expect(res.prompt).toContain('### Forslag A\nHELT SVAR A');
    expect(res.prompt).toContain('### Forslag B\nHELT SVAR B');
  });
});

describe('Kjernen-parser velger siste treff', () => {
  it('tar overskriften på slutten, ikke et treff midt i teksten', () => {
    const tekst = 'Kjernen: dette er bare et avsnitt.\n\nMer tekst.\n\n## Kjernen\nDen riktige.';
    expect(parseKjernen(tekst).kjernen).toBe('Den riktige.');
  });

  it('godtar parentes bak overskriften', () => {
    const tekst = 'Tekst\n\n## Kjernen (maks 100 ord)\nKort og godt.';
    expect(parseKjernen(tekst).kjernen).toBe('Kort og godt.');
  });

  it('matcher ikke en overskrift som bare begynner med Kjernen', () => {
    const tekst = '### Kjernen av problemet\nNoe annet.';
    expect(parseKjernen(tekst).manglerKjernen).toBe(true);
  });

  it('faller tilbake på inline-treff når det ikke finnes overskrift', () => {
    expect(parseKjernen('Tekst\n\nKjernen: Kort svar.').kjernen).toBe('Kort svar.');
  });
});

describe('repo-lenke per prosjekt', () => {
  it('normaliserer eier/navn og github.com-adresser, og avviser alt annet', () => {
    expect(normaliserRepo('Sandvold/jarvis')).toBe('Sandvold/jarvis');
    expect(normaliserRepo('https://github.com/Sandvold/jarvis.git')).toBe('Sandvold/jarvis');
    expect(normaliserRepo('https://github.com/Sandvold/jarvis/')).toBe('Sandvold/jarvis');
    expect(normaliserRepo('javascript:alert(1)')).toBeNull();
    expect(normaliserRepo('https://evil.example/Sandvold/jarvis')).toBeNull();
    expect(normaliserRepo('')).toBeNull();
    expect(normaliserRepo(undefined)).toBeNull();
  });

  it('lager lenke med gren og faller tilbake på main', () => {
    expect(lagRepoUrl({ ...prosjekt, repo: 'Sandvold/jarvis' })).toBe('https://github.com/Sandvold/jarvis');
    expect(lagRepoUrl({ ...prosjekt, repo: 'Sandvold/jarvis', repoGren: 'dev' })).toBe(
      'https://github.com/Sandvold/jarvis/tree/dev',
    );
    expect(lagRepoUrl({ ...prosjekt, repo: 'Sandvold/jarvis', repoGren: 'a b;rm' })).toBe(
      'https://github.com/Sandvold/jarvis',
    );
    expect(lagRepoUrl(prosjekt)).toBeUndefined();
  });

  it('legger repolinje i prompten, med rå-mal bare for webtjenester', () => {
    const medRepo = { ...prosjekt, repo: 'Sandvold/jarvis' };
    const steg1: StegTilstand = {
      nummer: 1,
      tjenesteId: 'claude',
      rolle: 'svarer',
      kjorer: 'forst',
      utforelse: 'manuell',
      status: 'ikke_startet',
    };
    const bygg = (tjeneste: Tjeneste) =>
      byggPrompt({
        prosjekt: medRepo,
        modus: kontrollModus,
        gjeldendeSteg: steg1,
        alleSteg: [steg1],
        tjeneste,
        rolleMal: 'Mal {{spørsmål}}',
        sporsmal: 'Hei',
        statusMd,
        vedlegg: [],
      }).prompt;

    expect(bygg(claude)).toContain(
      '[Repo: https://github.com/Sandvold/jarvis (gren: main). Enkeltfiler: https://raw.githubusercontent.com/Sandvold/jarvis/main/<filsti>]',
    );
    const lokal = bygg(antigravity);
    expect(lokal).toContain('[Repo: https://github.com/Sandvold/jarvis (gren: main). Hent eller oppdater repoet selv (git clone/pull) og les filene der. Ikke lim inn kode.]');
    expect(lokal).not.toContain('raw.githubusercontent.com');
  });
});

describe('datakilde og eksport', () => {
  it('lager rå-adresser og redigeringsadresser for filer i data/', () => {
    expect(lagRawUrl('config.json')).toBe(
      'https://raw.githubusercontent.com/Sandvold/jarvis/main/data/config.json',
    );
    expect(lagRawUrl('prosjekter/ideer/status.md')).toBe(
      'https://raw.githubusercontent.com/Sandvold/jarvis/main/data/prosjekter/ideer/status.md',
    );
    expect(lagRedigerUrl('prosjekter/ideer/status.md')).toBe(
      'https://github.com/Sandvold/jarvis/edit/main/data/prosjekter/ideer/status.md',
    );
  });

  it('koder spesialtegn og avviser stier som går ut av mappen', () => {
    expect(lagRawUrl('prosjekter/min idé/status.md')).toContain('min%20id%C3%A9');
    expect(() => lagRawUrl('../config.json')).toThrow();
    expect(() => lagRawUrl('prosjekter/../../x')).toThrow();
    expect(() => lagRawUrl('')).toThrow();
  });

  it('eksporterer kjøringen som markdown og hopper over steg uten svar', () => {
    const steg: StegTilstand[] = [
      {
        nummer: 1,
        tjenesteId: 'claude',
        rolle: 'svarer',
        kjorer: 'forst',
        utforelse: 'manuell',
        status: 'fullfort',
        svar: 'Svar fra Claude.',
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
    const md = lagKjoringMarkdown({
      prosjektNavn: 'Nye ideer',
      modusNavn: 'Idémyldring',
      statusVersjon: '2026-12-11-abc123',
      sporsmal: 'Hva nå?',
      steg,
      tjenesteNavn: (id) => (id === 'claude' ? 'Claude' : id),
      rolleNavn: (r) => (r === 'svarer' ? 'Svarer' : r),
    });
    expect(md).toContain('# Kjøring: Nye ideer, Idémyldring');
    expect(md).toContain('## Spørsmål\nHva nå?');
    expect(md).toContain('## Steg 1: Claude, Svarer\nSvar fra Claude.');
    expect(md).not.toContain('Steg 2');
  });
});

describe('GitHub-repoer som prosjekter', () => {
  const svar = [
    { full_name: 'Sandvold/theo', name: 'theo', default_branch: 'main', fork: false, archived: false },
    { full_name: 'Sandvold/gammel', name: 'gammel', default_branch: 'main', fork: false, archived: true },
    { full_name: 'andre/fork', name: 'fork', default_branch: 'main', fork: true, archived: false },
    { full_name: 'Sandvold/jarvis', name: 'jarvis', default_branch: 'master', fork: false, archived: false },
    { full_name: 'ugyldig navn', name: 'x', fork: false },
    null,
  ];

  it('tar med vanlige repoer og hopper over forks, arkiverte og ugyldige', () => {
    const r = parseRepoListe(svar);
    expect(r.map((x) => x.fullName)).toEqual(['Sandvold/theo', 'Sandvold/jarvis']);
    expect(r[1].gren).toBe('master');
    expect(parseRepoListe({ message: 'rate limit' })).toEqual([]);
  });

  it('lager prosjekt med repo, gren og mappe', () => {
    expect(lagRepoProsjekt(parseRepoListe(svar)[0])).toEqual({
      id: 'repo:Sandvold/theo',
      navn: 'theo',
      mappe: 'theo',
      repo: 'Sandvold/theo',
      repoGren: 'main',
    });
  });

  it('skjuler repoer som allerede står i config', () => {
    const egne = [{ id: 'j', navn: 'Jarvis', mappe: 'jarvis', repo: 'sandvold/JARVIS' }];
    const fraRepo = parseRepoListe(svar).map(lagRepoProsjekt);
    expect(utenDuplikater(egne, fraRepo).map((p) => p.navn)).toEqual(['theo']);
  });

  it('lager lenke som oppretter status.md med innhold ferdig utfylt', () => {
    const url = lagOpprettUrl('prosjekter/theo', 'status.md', '## Mål\nTest');
    expect(url).toBe(
      'https://github.com/Sandvold/jarvis/new/main/data/prosjekter/theo?filename=status.md&value=%23%23%20M%C3%A5l%0ATest',
    );
    expect(lagNyStatusTekst('theo', '2026-12-11')).toContain('- 2026-12-11: Prosjektet opprettet i Jarvis.');
  });
});

describe('Jarvis-bro: meldinger og kjede', () => {
  it('godtar bare riktig formede meldinger fra skriptet', () => {
    expect(tolkBroMelding(null)).toBeNull();
    expect(tolkBroMelding({ jarvis: true, fra: 'app', type: 'hello' })).toBeNull();
    expect(
      tolkBroMelding({ jarvis: true, fra: 'bro', type: 'hello', versjon: '1.0.0', tjenester: ['claude', 5] }),
    ).toEqual({ type: 'hello', versjon: '1.0.0', tjenester: ['claude'] });
    expect(tolkBroMelding({ jarvis: true, fra: 'bro', type: 'status', id: 'a', tilstand: 'hacket' })).toBeNull();
    const m = tolkBroMelding({ jarvis: true, fra: 'bro', type: 'status', id: 'j-1', tilstand: 'ferdig', tekst: 'Hei' });
    expect(m).toMatchObject({ type: 'status', id: 'j-1', tilstand: 'ferdig', tekst: 'Hei' });
  });

  it('lager unike oppdrags-id-er som skriptet godtar', () => {
    const a = lagOppdragId();
    expect(a).toMatch(/^[\w-]{4,64}$/);
    expect(lagOppdragId()).not.toBe(a);
  });

  it('finner neste gruppe i kjeden og hopper over ferdige og avslåtte steg', () => {
    const s = (nummer: number, kjorer: string, status = 'ikke_startet') => ({ nummer, kjorer, status });
    expect(finnNesteGruppe([s(1, 'forst', 'fullfort'), s(2, 'etter_forrige')]).map((x) => x.nummer)).toEqual([2]);
    expect(
      finnNesteGruppe([s(1, 'forst'), s(2, 'samtidig_med_forrige'), s(3, 'etter_forrige')]).map((x) => x.nummer),
    ).toEqual([1, 2]);
    expect(finnNesteGruppe([s(1, 'forst', 'fullfort'), s(2, 'av'), s(3, 'etter_forrige', 'hoppet_over')])).toEqual([]);
  });
});

describe('status.md som seksjoner, linjediff og oppfølging', () => {
  it('deler status.md i seksjoner og trimmer tomme linjer', () => {
    const r = parseStatusSeksjoner('## Mål\nBygge.\n\n## Åpne spørsmål\n- A\n- B\n\n## Kort logg\n');
    expect(r.map((x) => x.tittel)).toEqual(['Mål', 'Åpne spørsmål', 'Kort logg']);
    expect(r[1].linjer).toEqual(['- A', '- B']);
    expect(r[2].linjer).toEqual([]);
  });

  it('linjediff markerer nye og fjernede linjer', () => {
    const d = linjeDiff('a\nb\nc', 'a\nc\nd');
    expect(d).toEqual([
      { type: 'lik', tekst: 'a' },
      { type: 'fjernet', tekst: 'b' },
      { type: 'lik', tekst: 'c' },
      { type: 'ny', tekst: 'd' },
    ]);
    expect(harEndringer(d)).toBe(true);
    expect(harEndringer(linjeDiff('x', 'x'))).toBe(false);
  });

  it('oppfølgingsspørsmål siterer forrige Kjernen', () => {
    expect(OPPFOLGING_KNAPPER[0].lagSporsmal('Bruk statisk app')).toContain('> Bruk statisk app');
    expect(OPPFOLGING_KNAPPER[0].lagSporsmal('')).not.toContain('>');
  });

  describe('ordneSvarSteg', () => {
    const lag = (nummer: number, ekstra: Partial<StegTilstand>): StegTilstand => ({
      nummer,
      tjenesteId: 'claude',
      rolle: 'svarer',
      kjorer: 'etter_forrige',
      utforelse: 'manuell',
      status: 'ferdig',
      ...ekstra,
    } as StegTilstand);

    it('velger sist oppdaterte svar når alle har tidspunkt', () => {
      const r = ordneSvarSteg([
        lag(1, { svar: 'a', tidspunktSvar: '2026-12-12T10:05:00Z' }),
        lag(2, { svar: 'b', tidspunktSvar: '2026-12-12T10:01:00Z' }),
        lag(3, { svar: 'c', tidspunktSvar: '2026-12-12T10:02:00Z' }),
      ]);
      expect(r.siste?.nummer).toBe(1);
      expect(r.eldre.map((s) => s.nummer)).toEqual([3, 2]);
    });

    it('faller tilbake til stegnummer når tidspunkt mangler (eldre kjøringer)', () => {
      const r = ordneSvarSteg([
        lag(1, { svar: 'a', tidspunktSvar: '2026-12-12T10:05:00Z' }),
        lag(2, { svar: 'b' }),
        lag(3, { svar: 'c' }),
      ]);
      expect(r.siste?.nummer).toBe(3);
      expect(r.eldre.map((s) => s.nummer)).toEqual([2, 1]);
    });

    it('legger steg uten svar under siste svar', () => {
      const r = ordneSvarSteg([
        lag(1, { svar: 'a' }),
        lag(2, { status: 'kopiert' }),
        lag(3, { status: 'ikke_startet' }),
      ]);
      expect(r.siste?.nummer).toBe(1);
      expect(r.eldre.map((s) => s.nummer)).toEqual([2]);
    });
  });

  describe('finnTjenesteMal', () => {
    const med = (urlPerProsjekt?: Record<string, string>, standardUrl?: string): Tjeneste => ({
      ...claude,
      standardUrl,
      urlPerProsjekt,
    });

    it('bruker prosjekt-URL på prosjekt-id', () => {
      const m = finnTjenesteMal(med({ eksempel: 'https://claude.ai/project/1' }, 'https://claude.ai/new'), { id: 'eksempel' });
      expect(m).toEqual({ url: 'https://claude.ai/project/1', kilde: 'prosjekt' });
    });

    it('slår opp repo:eier/navn når id ikke finnes', () => {
      const m = finnTjenesteMal(
        med({ 'repo:Sandvold/jarvis': 'https://claude.ai/project/2' }, 'https://claude.ai/new'),
        { id: 'eksempel', repo: 'https://github.com/Sandvold/jarvis' },
      );
      expect(m.kilde).toBe('prosjekt');
      expect(m.url).toBe('https://claude.ai/project/2');
    });

    it('regner URL lik standard som generell chat', () => {
      const m = finnTjenesteMal(med({ eksempel: 'https://claude.ai/new' }, 'https://claude.ai/new'), { id: 'eksempel' });
      expect(m.kilde).toBe('standard');
    });

    it('melder mangler uten URL, og ingen for lokal tjeneste uten bro', () => {
      expect(finnTjenesteMal(med(), { id: 'x' }).kilde).toBe('mangler');
      expect(finnTjenesteMal({ ...claude, type: 'lokal' }, { id: 'x' }).kilde).toBe('ingen');
      expect(finnTjenesteMal({ ...claude, type: 'lokal', standardUrl: 'https://a' }, { id: 'x' }, true).kilde).toBe('standard');
    });
  });
});

describe('modus og varsel', () => {
  it('kortModusNavn fjerner parentesen sist i navnet', async () => {
    const { kortModusNavn } = await import('./modusNavn');
    expect(kortModusNavn('Kontroll / programmering (sekvensiell)')).toBe('Kontroll / programmering');
    expect(kortModusNavn('Idémyldring (parallell)')).toBe('Idémyldring');
    expect(kortModusNavn('Egen')).toBe('Egen');
  });

  it('lagTittel viser fremdrift, feil og ferdig', async () => {
    const { lagTittel } = await import('../varsel');
    const base = { kjedeAktiv: false, harFeil: false, ferdige: 0, totalt: 4, ferdig: false };
    expect(lagTittel({ ...base, kjedeAktiv: true, ferdige: 2 })).toBe('⏳ 2/4 · Jarvis');
    expect(lagTittel({ ...base, harFeil: true })).toBe('⚠ Stoppet · Jarvis');
    expect(lagTittel({ ...base, ferdig: true, ferdige: 4 })).toBe('✓ Ferdig · Jarvis');
    expect(lagTittel(base)).toBe('Jarvis');
  });
});
