import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  CloudDownload,
  ExternalLink,
  FileText,
  History,
  MoreHorizontal,
  Moon,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Square,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ServiceIcon } from './components/ServiceIcon';
import { StatusKort, DiffVisning } from './components/StatusKort';
import { linjeDiff } from './core/linjediff';
import { validerUtklippstavle } from './core/clipboardValidator';
import { lagOpprettUrl, lagRedigerUrl, STANDARD_KILDE } from './core/dataKilde';
import {
  BRO_INSTALL_URL,
  BRO_TILSTAND_TEKST,
  type BroHendelse,
  type BroTilstand,
  finnNesteGruppe,
  lagAvbrytMelding,
  lagOppdragId,
  lagOppdragMelding,
  lagPingMelding,
  tolkBroMelding,
} from './core/bro';
import { lagKjoringMarkdown } from './core/kjoringExport';
import { ordneSvarSteg } from './core/sisteSteg';
import { finnTjenesteMal } from './core/tjenesteUrl';
import { lagRepoUrl } from './core/repoLenke';
import { utenDuplikater } from './core/repoListe';
import { lagNyStatusTekst } from './core/statusMal';
import { parseEnighetOgUenighet, parseKjernen } from './core/kjernenParser';
import { StatusLinje } from './StatusLinje';
import { kortModusNavn } from './core/modusNavn';
import { LS_LYD, lesLydPa, useKjedeVarsel } from './varsel';
import { byggPrompt, type KuttValg } from './core/promptBuilder';
import { OPPFOLGING_KNAPPER, SPORSMAL_MALER } from './core/sporsmalMaler';
import {
  arkiverStegVersjon,
  harBruktCache,
  hentGithubRepoer,
  lagKjoringMappeNavn,
  lagreKjoringMeta,
  lagreStegPrompt,
  lagreStegSvar,
  lesConfig,
  lesKjoringSteg,
  listKjoringer,
  lesRolleMaler,
  lesStatusMd,
  ryddGammeltMappehandtak,
  statusSti,
} from './storage/lager';
import type {
  JarvisConfig,
  KjorerTiming,
  KjoringMeta,
  Modus,
  PromptByggResultat,
  Prosjekt,
  StatusMdData,
  StegStatus,
  StegTilstand,
  Tjeneste,
  Vedlegg,
} from './types';

const LS_PROSJEKT = 'jarvis:sistProsjekt';
const LS_MODUS = 'jarvis:sistModus';
const LS_TEMA = 'jarvis:tema';

const STATUS_TEKST: Record<StegStatus, { label: string; hint: string; cls: string }> = {
  ikke_startet: {
    label: 'Klar',
    hint: '',
    cls: '',
  },
  kopiert: {
    label: 'Venter på svar',
    hint: 'Lim inn i tjenesten og hent svaret.',
    cls: 'info',
  },
  venter_pa_svar: {
    label: 'Venter på svar',
    hint: 'Lim inn i tjenesten og hent svaret.',
    cls: 'info',
  },
  svar_mottatt: {
    label: 'Svar mottatt',
    hint: '',
    cls: 'ok',
  },
  fullfort: {
    label: 'Fullført',
    hint: '',
    cls: 'ok',
  },
  hoppet_over: {
    label: 'Hoppet over',
    hint: '',
    cls: 'warn',
  },
};

function lagStegFraModus(modus: Modus): StegTilstand[] {
  return modus.steg.map((s, idx) => ({
    nummer: idx + 1,
    tjenesteId: s.tjenesteId,
    rolle: s.rolle,
    kjorer: s.kjorer,
    utforelse: s.utforelse ?? 'manuell',
    status: s.kjorer === 'av' ? 'hoppet_over' : 'ikke_startet',
  }));
}

function hentTjenesteUrl(
  tjeneste: Tjeneste | undefined,
  prosjekt: Pick<Prosjekt, 'id' | 'repo'> | undefined,
  harBro = false,
): string | undefined {
  return finnTjenesteMal(tjeneste, prosjekt, harBro).url;
}

function trekkUtStatusForslag(tekst: string): string {
  const match = tekst.match(/```(?:markdown|md)?\s*\n([\s\S]*?)```/i);
  if (match && match[1].trim()) return match[1].trim();
  return tekst.trim();
}

export default function App() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  const [repoProsjekter, setRepoProsjekter] = useState<Prosjekt[]>([]);
  const [laster, setLaster] = useState(true);
  const [frakoblet, setFrakoblet] = useState(false);
  const [feilmelding, setFeilmelding] = useState<string | null>(null);
  const [infoMelding, setInfoMelding] = useState<string | null>(null);

  const [config, setConfig] = useState<JarvisConfig | null>(null);
  const [rolleMaler, setRolleMaler] = useState<Record<string, string>>({});
  const [prosjektId, setProsjektId] = useState<string>('');
  const [modusId, setModusId] = useState<string>('');
  const [statusMd, setStatusMd] = useState<StatusMdData | null>(null);
  const [visForslagDiff, setVisForslagDiff] = useState<Record<number, boolean>>({});

  const [sporsmal, setSporsmal] = useState<string>('');
  const [vedlegg, setVedlegg] = useState<Vedlegg[]>([]);
  const [nyttVedleggNavn, setNyttVedleggNavn] = useState('');
  const [nyttVedleggTekst, setNyttVedleggTekst] = useState('');
  const [visVedleggForm, setVisVedleggForm] = useState(false);

  const [kjoringId, setKjoringId] = useState<string>(() => lagKjoringMappeNavn());
  const [kjoringOpprettet, setKjoringOpprettet] = useState<string>(() => new Date().toISOString());
  const [stegListe, setStegListe] = useState<StegTilstand[]>([]);
  const [utvidedeKort, setUtvidedeKort] = useState<Record<number, boolean>>({});

  // Jarvis-bro (Tampermonkey-skriptet som sender prompter og henter svar)
  const [utvidelse, setUtvidelse] = useState<{ versjon: string; tjenester: string[] } | null>(null);
  const [kjedeAktiv, setKjedeAktiv] = useState(false);
  const [autoStatus, setAutoStatus] = useState<
    Record<number, { tilstand: BroTilstand; tegn?: number; delvis?: string; melding?: string }>
  >({});
  // Versjonen skriptet har merket siden med, selv om meldingene ikke kommer frem
  const [broSett, setBroSett] = useState<string | null>(null);
  const stegRef = useRef<StegTilstand[]>([]);
  const autoRef = useRef(new Map<string, { nr: number; sist: number; tilstand: BroTilstand }>());
  const startetManuellRef = useRef(new Set<string>());
  const broHandlerRef = useRef<(h: BroHendelse) => void>(() => {});

  // Modaler
  const [kuttModal, setKuttModal] = useState<{
    stegNummer: number;
    resultat: PromptByggResultat;
    valgteKutt: KuttValg;
    /** true når steget skulle sendes automatisk via Jarvis-bro */
    auto?: boolean;
  } | null>(null);

  const [svarModal, setSvarModal] = useState<{
    stegNummer: number;
    tekst: string;
    advarsler: string[];
    kjernen: string | null;
    manglerKjernen: boolean;
  } | null>(null);

  const [omkjoringModal, setOmkjoringModal] = useState<{
    stegNummer: number;
    nyttSporsmal: string;
    nyttSvar: string;
  } | null>(null);

  const [visStatusModal, setVisStatusModal] = useState(false);

  const [tema, setTema] = useState<'dark' | 'light'>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );
  const byttTema = () => {
    const neste = tema === 'light' ? 'dark' : 'light';
    setTema(neste);
    document.documentElement.dataset.theme = neste;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', neste === 'light' ? '#f4f7fb' : '#070b12');
    try {
      localStorage.setItem(LS_TEMA, neste);
    } catch {
      // lagring er bare en bekvemmelighet
    }
  };

  const [historikk, setHistorikk] = useState<KjoringMeta[] | null>(null);
  const apneHistorikk = async () => {
    if (!aktivtProsjekt) return;
    try {
      setHistorikk(await listKjoringer(aktivtProsjekt));
    } catch {
      setFeilmelding('Kunne ikke lese tidligere kjøringer fra nettleseren.');
    }
  };
  const lastGammelKjoring = async (meta: KjoringMeta) => {
    if (!aktivtProsjekt) return;
    try {
      const steg = await lesKjoringSteg(aktivtProsjekt, meta);
      if (config?.moduser.some((m) => m.id === meta.modusId)) {
        setModusId(meta.modusId);
        localStorage.setItem(LS_MODUS, meta.modusId);
      }
      setStegListe(steg);
      setSporsmal(meta.sporsmal);
      setKjoringId(meta.id);
      setKjoringOpprettet(meta.opprettet);
      setUtvidedeKort({});
      setHistorikk(null);
      setInfoMelding(`Åpnet kjøringen fra ${meta.oppdatert.slice(0, 16).replace('T', ' ')}.`);
    } catch {
      setFeilmelding('Kunne ikke åpne kjøringen.');
    }
  };

  const brukMal = (tekst: string) => {
    setSporsmal((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${tekst}` : tekst));
    setTimeout(() => document.getElementById('sporsmal-felt')?.focus(), 0);
  };
  const folgOpp = (lag: (k: string) => string, kjernen: string | undefined) => {
    if (aktivModus) setStegListe(lagStegFraModus(aktivModus));
    setKjoringId(lagKjoringMappeNavn());
    setKjoringOpprettet(new Date().toISOString());
    setSporsmal(lag(kjernen ?? ''));
    setUtvidedeKort({});
    setTimeout(() => document.getElementById('sporsmal-felt')?.focus(), 0);
    setInfoMelding('Ny kjøring klargjort med oppfølgingsspørsmål. Rediger og kjør.');
  };

  const hentAlt = useCallback(async () => {
    const cfg = await lesConfig();
    const rolleNavn = Array.from(
      new Set([
        ...Object.keys(cfg.roller ?? {}),
        ...cfg.moduser.flatMap((m) => m.steg.map((s) => s.rolle)),
        'svarer',
        'kritiserer',
        'sjekker-prosjekt',
        'syntese',
        'uavhengig-kontroll',
      ]),
    );
    const maler = await lesRolleMaler(rolleNavn);
    const brukere = cfg.githubBrukere ?? [STANDARD_KILDE.repo.split('/')[0]];
    const repoer = utenDuplikater(
      cfg.prosjekter,
      (await Promise.all(brukere.map((b) => hentGithubRepoer(b)))).flat(),
    );
    return { cfg, maler, repoer };
  }, []);

  // Første innlasting fra GitHub: velger siste prosjekt og modus og setter opp stegene
  const lastInnData = useCallback(async () => {
    try {
      setFeilmelding(null);
      setLaster(true);
      const { cfg, maler, repoer } = await hentAlt();
      setConfig(cfg);
      setRolleMaler(maler);
      setRepoProsjekter(repoer);

      const lagretProsjekt = localStorage.getItem(LS_PROSJEKT);
      const valgtProsjekt =
        [...cfg.prosjekter, ...repoer].find((p) => p.id === lagretProsjekt) ?? cfg.prosjekter[0];

      const lagretModus = localStorage.getItem(LS_MODUS);
      const valgtModus =
        cfg.moduser.find((m) => m.id === lagretModus) ?? cfg.moduser[0];

      if (valgtProsjekt) {
        setProsjektId(valgtProsjekt.id);
        setStatusMd(await lesStatusMd(valgtProsjekt));
      }
      if (valgtModus) {
        setModusId(valgtModus.id);
        setStegListe(lagStegFraModus(valgtModus));
      }
      setFrakoblet(harBruktCache());
    } catch (err) {
      setFeilmelding(
        err instanceof Error ? err.message : 'Kunne ikke hente data fra GitHub.',
      );
    } finally {
      setLaster(false);
    }
  }, [hentAlt]);

  // Henter config, maler og status.md på nytt uten å røre kjøringen som pågår
  const lastPaNytt = async () => {
    try {
      setFeilmelding(null);
      setLaster(true);
      const { cfg, maler, repoer } = await hentAlt();
      setConfig(cfg);
      setRolleMaler(maler);
      setRepoProsjekter(repoer);
      const p = [...cfg.prosjekter, ...repoer].find((x) => x.id === prosjektId);
      if (p) setStatusMd(await lesStatusMd(p));
      setFrakoblet(harBruktCache());
      setInfoMelding('Hentet siste versjon fra GitHub.');
    } catch (err) {
      setFeilmelding(
        err instanceof Error ? err.message : 'Kunne ikke hente data fra GitHub.',
      );
    } finally {
      setLaster(false);
    }
  };

  useEffect(() => {
    ryddGammeltMappehandtak();
    void lastInnData();
  }, [lastInnData]);

  const aktivtProsjekt: Prosjekt | undefined = useMemo(
    () => [...(config?.prosjekter ?? []), ...repoProsjekter].find((p) => p.id === prosjektId),
    [config, repoProsjekter, prosjektId],
  );

  const aktivModus: Modus | undefined = useMemo(
    () => config?.moduser.find((m) => m.id === modusId),
    [config, modusId],
  );

  const tjenesteMap = useMemo(() => {
    const m = new Map<string, Tjeneste>();
    for (const t of config?.tjenester ?? []) m.set(t.id, t);
    return m;
  }, [config]);

  const byttProsjekt = async (nyId: string) => {
    setProsjektId(nyId);
    localStorage.setItem(LS_PROSJEKT, nyId);
    const p = [...(config?.prosjekter ?? []), ...repoProsjekter].find((x) => x.id === nyId);
    if (p) {
      const smd = await lesStatusMd(p);
      setStatusMd(smd);
    }
  };

  const byttModus = (nyId: string) => {
    setModusId(nyId);
    localStorage.setItem(LS_MODUS, nyId);
    const m = config?.moduser.find((x) => x.id === nyId);
    if (m) {
      setStegListe(lagStegFraModus(m));
      setKjoringId(lagKjoringMappeNavn());
      setKjoringOpprettet(new Date().toISOString());
    }
  };

  const kopierKjoring = async () => {
    if (!aktivtProsjekt || !aktivModus || !statusMd) return;
    const tekst = lagKjoringMarkdown({
      prosjektNavn: aktivtProsjekt.navn,
      modusNavn: aktivModus.navn,
      statusVersjon: statusMd.versjonId,
      sporsmal,
      steg: stegListe,
      tjenesteNavn: (id) => tjenesteMap.get(id)?.navn ?? id,
      rolleNavn: (rolle) => config?.roller?.[rolle]?.navn ?? rolle,
    });
    await navigator.clipboard.writeText(tekst);
    setInfoMelding('Hele kjøringen er kopiert som markdown.');
  };

  const startNyKjoring = () => {
    if (aktivModus) {
      setStegListe(lagStegFraModus(aktivModus));
    }
    setKjoringId(lagKjoringMappeNavn());
    setKjoringOpprettet(new Date().toISOString());
    setInfoMelding('Ny kjøring klargjort.');
  };

  const lagreMetaTilDisk = useCallback(
    async (oppdaterteSteg: StegTilstand[]) => {
      if (!aktivtProsjekt || !aktivModus || !statusMd) return;
      const meta: KjoringMeta = {
        id: kjoringId,
        prosjektId: aktivtProsjekt.id,
        modusId: aktivModus.id,
        sporsmal,
        statusMdVersjon: statusMd.versjonId,
        opprettet: kjoringOpprettet,
        oppdatert: new Date().toISOString(),
        steg: oppdaterteSteg.map((s) => ({
          nummer: s.nummer,
          tjenesteId: s.tjenesteId,
          rolle: s.rolle,
          kjorer: s.kjorer,
          utforelse: s.utforelse,
          status: s.status,
          tidspunktKopiert: s.tidspunktKopiert,
          tidspunktSvar: s.tidspunktSvar,
        })),
      };
      await lagreKjoringMeta(aktivtProsjekt, kjoringId, meta);
    },
    [aktivtProsjekt, aktivModus, statusMd, kjoringId, sporsmal, kjoringOpprettet],
  );

  const byggForSteg = useCallback(
    (steg: StegTilstand, kuttValg?: KuttValg): PromptByggResultat | null => {
      if (!aktivtProsjekt || !aktivModus || !statusMd) return null;
      const tjeneste = tjenesteMap.get(steg.tjenesteId);
      if (!tjeneste) return null;
      const mal =
        rolleMaler[steg.rolle] ??
        'Rolle: ' +
          steg.rolle +
          '\n\nSpørsmål:\n{{spørsmål}}\n\nStatus:\n{{status}}\n\nTidligere:\n{{tidligere}}\n\nAvslutt med `## Kjernen` (maks 100 ord).';
      return byggPrompt({
        prosjekt: aktivtProsjekt,
        modus: aktivModus,
        gjeldendeSteg: steg,
        alleSteg: stegListe,
        tjeneste,
        rolleMal: mal,
        sporsmal,
        statusMd,
        vedlegg,
        kuttValg,
      });
    },
    [aktivtProsjekt, aktivModus, statusMd, tjenesteMap, rolleMaler, stegListe, sporsmal, vedlegg],
  );

  const utforKopierPrompt = useCallback(
    async (stegNummer: number, kuttValg?: KuttValg) => {
      const steg = stegListe.find((s) => s.nummer === stegNummer);
      if (!steg || !aktivtProsjekt) return;
      const res = byggForSteg(steg, kuttValg);
      if (!res) return;

      if (res.maling.overskredet && !kuttValg) {
        setKuttModal({
          stegNummer,
          resultat: res,
          valgteKutt: {},
        });
        return;
      }

      await navigator.clipboard.writeText(res.prompt);
      await lagreStegPrompt(
        aktivtProsjekt,
        kjoringId,
        stegNummer,
        res.prompt,
      );

      const na = new Date().toISOString();
      const oppdatert = stegListe.map((s) =>
        s.nummer === stegNummer
          ? {
              ...s,
              prompt: res.prompt,
              status: 'kopiert' as StegStatus,
              tidspunktKopiert: na,
            }
          : s,
      );
      setStegListe(oppdatert);
      await lagreMetaTilDisk(oppdatert);

      const manglerTekst =
        res.manglerKjernenISteg.length > 0
          ? ` (Advarsel: mangler Kjernen i steg ${res.manglerKjernenISteg.join(', ')})`
          : '';
      setInfoMelding(
        `Prompt for steg ${stegNummer} kopiert til utklippstavlen og lagret.${manglerTekst}`,
      );
    },
    [stegListe, aktivtProsjekt, byggForSteg, kjoringId, lagreMetaTilDisk],
  );

  const apneHentSvarModal = useCallback(async (stegNummer: number) => {
    try {
      const tekst = await navigator.clipboard.readText();
      const val = validerUtklippstavle(tekst);
      const kjernenRes = parseKjernen(tekst);
      setSvarModal({
        stegNummer,
        tekst,
        advarsler: val.advarsler,
        kjernen: kjernenRes.kjernen,
        manglerKjernen: kjernenRes.manglerKjernen,
      });
    } catch {
      setFeilmelding(
        'Kunne ikke lese utklippstavlen. Gi nettleseren tilgang til utklippstavlen.',
      );
    }
  }, []);

  const lagreHentetSvar = async () => {
    if (!svarModal || !aktivtProsjekt) return;
    const { stegNummer, tekst, kjernen, manglerKjernen } = svarModal;
    await lagreStegSvar(aktivtProsjekt, kjoringId, stegNummer, tekst);

    const { enighet, uenighet } = parseEnighetOgUenighet(tekst);
    const na = new Date().toISOString();
    const oppdatert = stegListe.map((s) =>
      s.nummer === stegNummer
        ? {
            ...s,
            svar: tekst,
            kjernen: kjernen ?? undefined,
            manglerKjernen,
            enighet,
            uenighet,
            status: 'fullfort' as StegStatus,
            tidspunktSvar: na,
          }
        : s,
    );
    setStegListe(oppdatert);
    await lagreMetaTilDisk(oppdatert);
    setSvarModal(null);
    setInfoMelding(`Svar for steg ${stegNummer} lagret.`);
  };

  const hoppOverSteg = async (stegNummer: number) => {
    const oppdatert = stegListe.map((s) =>
      s.nummer === stegNummer
        ? { ...s, status: 'hoppet_over' as StegStatus }
        : s,
    );
    setStegListe(oppdatert);
    await lagreMetaTilDisk(oppdatert);
  };

  const kjorOmHerfra = async () => {
    if (!omkjoringModal || !aktivtProsjekt) return;
    const { stegNummer, nyttSporsmal, nyttSvar } = omkjoringModal;
    setSporsmal(nyttSporsmal);

    const oppdatert: StegTilstand[] = [];
    for (const s of stegListe) {
      if (s.nummer < stegNummer) {
        oppdatert.push(s);
        continue;
      }
      const versjonNr = (s.tidligereVersjoner?.length ?? 0) + 1;
      const gammelVersjon =
        s.prompt || s.svar
          ? {
              versjon: versjonNr,
              tidspunkt: new Date().toISOString(),
              prompt: s.prompt,
              svar: s.svar,
              kjernen: s.kjernen,
              tenkning: s.tenkning,
            }
          : null;
      if (gammelVersjon) {
        await arkiverStegVersjon(
          aktivtProsjekt,
          kjoringId,
          s,
          gammelVersjon,
        );
      }
      const arkivListe = gammelVersjon
        ? [...(s.tidligereVersjoner ?? []), gammelVersjon]
        : s.tidligereVersjoner;

      if (s.nummer === stegNummer && nyttSvar.trim()) {
        const kRes = parseKjernen(nyttSvar);
        await lagreStegSvar(
          aktivtProsjekt,
          kjoringId,
          s.nummer,
          nyttSvar,
          s.tenkning,
        );
        oppdatert.push({
          ...s,
          svar: nyttSvar,
          kjernen: kRes.kjernen ?? undefined,
          manglerKjernen: kRes.manglerKjernen,
          status: 'fullfort',
          tidligereVersjoner: arkivListe,
        });
      } else {
        oppdatert.push({
          ...s,
          prompt: undefined,
          svar: undefined,
          kjernen: undefined,
          manglerKjernen: undefined,
          status: s.kjorer === 'av' ? 'hoppet_over' : 'ikke_startet',
          tidligereVersjoner: arkivListe,
        });
      }
    }

    setStegListe(oppdatert);
    await lagreMetaTilDisk(oppdatert);
    setOmkjoringModal(null);
    setInfoMelding(
      `Kjører om fra steg ${stegNummer}. Tidligere versjoner er arkivert.`,
    );
  };

  // Finn neste handling for «Neste»-knappen
  const nesteHandling = useMemo(() => {
    for (const s of stegListe) {
      if (s.kjorer === 'av' || s.status === 'hoppet_over' || s.status === 'fullfort') {
        continue;
      }
      if (s.status === 'ikke_startet') {
        return { stegNummer: s.nummer, type: 'kopier' as const, label: `Neste: Kopier steg ${s.nummer}` };
      }
      if (s.status === 'kopiert' || s.status === 'venter_pa_svar') {
        return { stegNummer: s.nummer, type: 'hent' as const, label: `Neste: Hent svar steg ${s.nummer}` };
      }
    }
    return null;
  }, [stegListe]);

  const utforNesteHandling = useCallback(() => {
    if (!document.hasFocus() || !nesteHandling) return;
    if (nesteHandling.type === 'kopier') {
      void utforKopierPrompt(nesteHandling.stegNummer);
    } else {
      void apneHentSvarModal(nesteHandling.stegNummer);
    }
  }, [nesteHandling, utforKopierPrompt, apneHentSvarModal]);

  // ---- Jarvis-bro: automatisk kjøring via Tampermonkey-skriptet ----
  useEffect(() => {
    stegRef.current = stegListe;
  }, [stegListe]);

  // Skriptet forteller selv hvilke tjenester det kan bruke, så config.json trenger ikke «bro»-feltet
  const broFor = useCallback(
    (t: Tjeneste | undefined): Tjeneste['bro'] => {
      if (!t) return undefined;
      if (t.bro) return t.bro;
      return utvidelse?.tjenester.includes(t.id) ? (t.id as Tjeneste['bro']) : undefined;
    },
    [utvidelse],
  );

  const lagreSvarForSteg = useCallback(
    async (stegNummer: number, tekst: string) => {
      if (!aktivtProsjekt) return;
      await lagreStegSvar(aktivtProsjekt, kjoringId, stegNummer, tekst);
      const kRes = parseKjernen(tekst);
      const { enighet, uenighet } = parseEnighetOgUenighet(tekst);
      const na = new Date().toISOString();
      const ny = stegRef.current.map((s) =>
        s.nummer === stegNummer
          ? {
              ...s,
              svar: tekst,
              kjernen: kRes.kjernen ?? undefined,
              manglerKjernen: kRes.manglerKjernen,
              enighet,
              uenighet,
              status: 'fullfort' as StegStatus,
              tidspunktSvar: na,
            }
          : s,
      );
      stegRef.current = ny;
      setStegListe(ny);
      await lagreMetaTilDisk(ny);
    },
    [aktivtProsjekt, kjoringId, lagreMetaTilDisk],
  );

  const startAuto = useCallback(
    async (stegNummer: number, kuttValg?: KuttValg) => {
      const steg = stegRef.current.find((s) => s.nummer === stegNummer);
      if (!steg || !aktivtProsjekt || !utvidelse) return;
      const tjeneste = tjenesteMap.get(steg.tjenesteId);
      const bro = broFor(tjeneste);
      if (!bro) return;
      if ([...autoRef.current.values()].some((v) => v.nr === stegNummer)) return;
      const res = byggForSteg(steg, kuttValg);
      if (!res) return;

      if (res.maling.overskredet && !kuttValg) {
        setKjedeAktiv(false);
        setKuttModal({ stegNummer, resultat: res, valgteKutt: {}, auto: true });
        return;
      }

      const id = lagOppdragId();
      autoRef.current.set(id, { nr: stegNummer, sist: Date.now(), tilstand: 'apner_fane' });
      setAutoStatus((p) => ({ ...p, [stegNummer]: { tilstand: 'apner_fane' } }));
      await lagreStegPrompt(aktivtProsjekt, kjoringId, stegNummer, res.prompt);
      const ny = stegRef.current.map((s) =>
        s.nummer === stegNummer
          ? {
              ...s,
              prompt: res.prompt,
              status: 'kopiert' as StegStatus,
              tidspunktKopiert: new Date().toISOString(),
            }
          : s,
      );
      stegRef.current = ny;
      setStegListe(ny);
      await lagreMetaTilDisk(ny);
      window.postMessage(
        lagOppdragMelding({
          id,
          tjeneste: bro,
          url: hentTjenesteUrl(tjeneste, aktivtProsjekt, true),
          prompt: res.prompt,
        }),
        window.location.origin,
      );
    },
    [aktivtProsjekt, utvidelse, tjenesteMap, broFor, byggForSteg, kjoringId, lagreMetaTilDisk],
  );

  const onBroHendelse = useCallback(
    (h: BroHendelse) => {
      if (h.type === 'hello') {
        setUtvidelse({ versjon: h.versjon, tjenester: h.tjenester });
        return;
      }
      const info = autoRef.current.get(h.id);
      if (!info) return;
      info.sist = Date.now();
      info.tilstand = h.tilstand;
      const nr = info.nr;
      if (h.tilstand === 'ferdig') {
        autoRef.current.delete(h.id);
        setAutoStatus((p) => {
          const rest = { ...p };
          delete rest[nr];
          return rest;
        });
        void lagreSvarForSteg(nr, h.tekst ?? '');
      } else if (h.tilstand === 'feil') {
        autoRef.current.delete(h.id);
        setAutoStatus((p) => ({ ...p, [nr]: { tilstand: 'feil', melding: h.melding } }));
        setKjedeAktiv(false);
        if (h.melding?.startsWith('Avbrutt')) {
          setInfoMelding(`Steg ${nr} ble avbrutt.`);
        } else {
          setFeilmelding(
            `Steg ${nr} feilet: ${h.melding ?? 'ukjent feil'} Prompten er lagret, så du kan kopiere den og hente svaret manuelt.`,
          );
        }
      } else {
        setAutoStatus((p) => ({
          ...p,
          [nr]: { tilstand: h.tilstand, tegn: h.tegn, delvis: h.delvis ?? p[nr]?.delvis },
        }));
      }
    },
    [lagreSvarForSteg],
  );

  useEffect(() => {
    broHandlerRef.current = onBroHendelse;
  }, [onBroHendelse]);

  // Lytt etter skriptet, og spør til det svarer
  useEffect(() => {
    const lytt = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const h = tolkBroMelding(e.data);
      if (h) broHandlerRef.current(h);
    };
    window.addEventListener('message', lytt);
    window.postMessage(lagPingMelding(), window.location.origin);
    return () => window.removeEventListener('message', lytt);
  }, []);

  useEffect(() => {
    if (utvidelse) return;
    const t = setInterval(() => {
      window.postMessage(lagPingMelding(), window.location.origin);
      setBroSett(document.documentElement.getAttribute('data-jarvis-bro'));
    }, 2000);
    return () => clearInterval(t);
  }, [utvidelse]);

  // Vakthund: fanen svarer ikke, eller svaret tar altfor lang tid
  useEffect(() => {
    const t = setInterval(() => {
      const na = Date.now();
      for (const [id, info] of autoRef.current) {
        const alder = na - info.sist;
        if (info.tilstand === 'apner_fane' && alder > 90_000) {
          broHandlerRef.current({
            type: 'status',
            id,
            tilstand: 'feil',
            melding:
              'Fanen svarte ikke. Sjekk at Jarvis-bro er slått på i Tampermonkey og at nettleseren fikk åpne den nye fanen.',
          });
        } else if (alder > 25 * 60_000) {
          broHandlerRef.current({
            type: 'status',
            id,
            tilstand: 'feil',
            melding: 'Ingen beskjed fra fanen på 25 minutter.',
          });
        }
      }
    }, 5000);
    return () => clearInterval(t);
  }, []);

  const startKjede = () => {
    if (!utvidelse) {
      setFeilmelding(
        'Fant ikke Jarvis-bro. Installer skriptet (knappen «Installer Jarvis-bro»), last siden på nytt og prøv igjen.',
      );
      return;
    }
    setFeilmelding(null);
    setKjedeAktiv(true);
  };

  const stoppKjeden = () => {
    setKjedeAktiv(false);
    for (const id of autoRef.current.keys()) {
      window.postMessage(lagAvbrytMelding(id), window.location.origin);
    }
  };

  // Selve kjeden: start neste steg (eller parallelle grupper) når forrige er ferdig.
  // Steg uten automatikk (ingen bro) kopieres til utklippstavlen, og kjeden venter på deg.
  useEffect(() => {
    if (!kjedeAktiv || !config) return;
    if (autoRef.current.size > 0) return;
    const gruppe = finnNesteGruppe(stegListe);
    if (gruppe.length === 0) {
      setKjedeAktiv(false);
      setInfoMelding('Kjeden er ferdig.');
      return;
    }
    for (const s of gruppe) {
      if (s.status !== 'ikke_startet') continue;
      const tj = tjenesteMap.get(s.tjenesteId);
      if (broFor(tj) && utvidelse) {
        void startAuto(s.nummer);
      } else {
        const nokkel = `${kjoringId}:${s.nummer}`;
        if (startetManuellRef.current.has(nokkel)) continue;
        startetManuellRef.current.add(nokkel);
        utforKopierPrompt(s.nummer).catch(() =>
          setInfoMelding(
            `Steg ${s.nummer} må gjøres manuelt: trykk «Kopier prompt» i raden, lim inn hos ${tj?.navn ?? 'tjenesten'}, og trykk «Hent svar».`,
          ),
        );
      }
    }
  }, [kjedeAktiv, config, stegListe, utvidelse, tjenesteMap, broFor, startAuto, utforKopierPrompt, kjoringId]);

  // Siste steg med svar (sist oppdatert): låst øverst i svarkolonnen. Eldre steg ligger under.
  const ordnet = useMemo(() => ordneSvarSteg(stegListe), [stegListe]);
  const sisteSvarNr = ordnet.siste?.nummer ?? null;
  const [lydPa, setLydPa] = useState(lesLydPa);
  const aktiveSteg = stegListe.filter((st) => st.kjorer !== 'av');
  const alleFerdige = aktiveSteg.length > 0 && aktiveSteg.every((st) => Boolean(st.svar));
  const endeligNr = alleFerdige ? aktiveSteg[aktiveSteg.length - 1].nummer : null;
  const kjedeHarFeil = Object.values(autoStatus).some((a) => a.tilstand === 'feil');
  useKjedeVarsel({
    kjedeAktiv,
    harFeil: kjedeHarFeil,
    ferdige: aktiveSteg.filter((st) => Boolean(st.svar)).length,
    totalt: aktiveSteg.length,
    ferdig: alleFerdige,
    lydPa,
  });
  const sisteSvarTid = ordnet.siste?.tidspunktSvar ?? null;

  useEffect(() => {
    if (sisteSvarNr === null) return;
    document.querySelector('.jarvis-siste .jarvis-pre')?.scrollTo({ top: 0 });
    document.querySelector('.jarvis-eldre')?.scrollTo({ top: 0 });
  }, [sisteSvarNr, sisteSvarTid]);

  // Hurtigtast Alt+N — virker bare når appvinduet har fokus
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!document.hasFocus()) return;
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        utforNesteHandling();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [utforNesteHandling]);

  const leggTilSteg = () => {
    const forsteTjeneste = config?.tjenester[0]?.id ?? 'claude';
    const nytt: StegTilstand = {
      nummer: stegListe.length + 1,
      tjenesteId: forsteTjeneste,
      rolle: 'svarer',
      kjorer: stegListe.length === 0 ? 'forst' : 'etter_forrige',
      utforelse: 'manuell',
      status: 'ikke_startet',
    };
    setStegListe([...stegListe, nytt]);
  };

  const oppdaterStegFelt = <K extends keyof StegTilstand>(
    nummer: number,
    felt: K,
    verdi: StegTilstand[K],
  ) => {
    setStegListe((prev) =>
      prev.map((s) => {
        if (s.nummer !== nummer) return s;
        const neste = { ...s, [felt]: verdi };
        if (felt === 'kjorer' && verdi === 'av') {
          neste.status = 'hoppet_over';
        } else if (felt === 'kjorer' && s.status === 'hoppet_over') {
          neste.status = 'ikke_startet';
        }
        return neste;
      }),
    );
  };

  const oppdaterTenkning = async (nummer: number, tekst: string) => {
    setStegListe((prev) =>
      prev.map((s) => (s.nummer === nummer ? { ...s, tenkning: tekst } : s)),
    );
    const steg = stegListe.find((s) => s.nummer === nummer);
    if (aktivtProsjekt && steg?.svar) {
      await lagreStegSvar(
        aktivtProsjekt,
        kjoringId,
        nummer,
        steg.svar,
        tekst,
      );
    }
  };

  const leggTilVedleggFraFil = async (files: FileList | null) => {
    if (!files) return;
    const nye: Vedlegg[] = [];
    for (const file of Array.from(files)) {
      const tekst = await file.text();
      nye.push({
        id: `${Date.now()}-${file.name}`,
        navn: file.name,
        innhold: tekst,
      });
    }
    setVedlegg((prev) => [...prev, ...nye]);
  };

  const visKort = (steg: StegTilstand) => {
    const tjeneste = tjenesteMap.get(steg.tjenesteId);
    const erSiste = steg.nummer === sisteSvarNr;
    const utvidet = utvidedeKort[steg.nummer] ?? erSiste;
    const erSyntese = steg.rolle === 'syntese';
    const erEndelig = steg.nummer === endeligNr;
    return (
      <article
        key={steg.nummer}
        id={`svar-kort-${steg.nummer}`}
        className="jarvis-card"
        style={{ borderLeftColor: tjeneste?.farge ?? 'var(--j-accent)' }}
      >
        <div className="jarvis-card-head">
          <div className="jarvis-card-title">
            <ServiceIcon
              ikon={tjeneste?.ikon ?? 'bot'}
              farge={tjeneste?.farge}
            />
            <span>
              Steg {steg.nummer}: {tjeneste?.navn ?? steg.tjenesteId} (
              {config?.roller?.[steg.rolle]?.navn ?? steg.rolle})
            </span>
          </div>
          {erEndelig && <span className="jarvis-badge ok">Endelig svar</span>}
          {steg.tidligereVersjoner && steg.tidligereVersjoner.length > 0 && (
            <span className="jarvis-badge">
              {steg.tidligereVersjoner.length} arkivert
            </span>
          )}
        </div>

        {steg.svar ? (
          <>
            {steg.manglerKjernen ? (
              <div className="jarvis-banner warn">
                <span>
                  Mangler «Kjernen»-blokk i svaret. Eldre steg bør ha
                  Kjernen for å spare plass.
                </span>
              </div>
            ) : (
              <div className="jarvis-kjernen-box">
                <strong style={{ color: 'var(--j-accent)' }}>
                  Kjernen:
                </strong>
                <div>{steg.kjernen}</div>
              </div>
            )}

            {erEndelig && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="jarvis-btn sm primary"
                  disabled={!steg.kjernen}
                  onClick={() => {
                    void navigator.clipboard.writeText(steg.kjernen ?? '');
                    setInfoMelding('Kjernen kopiert til utklippstavlen.');
                  }}
                >
                  <ClipboardCopy size={13} />
                  Kopier kjernen
                </button>
                <button
                  type="button"
                  className="jarvis-btn sm"
                  onClick={() => {
                    void navigator.clipboard.writeText(steg.svar ?? '');
                    setInfoMelding('Hele svaret kopiert til utklippstavlen.');
                  }}
                >
                  <ClipboardCopy size={13} />
                  Kopier hele svaret
                </button>
              </div>
            )}

            {erSyntese &&
              ((steg.enighet && steg.enighet.length > 0) ||
                (steg.uenighet && steg.uenighet.length > 0)) && (
                <div className="jarvis-stripe">
                  {steg.enighet && steg.enighet.length > 0 && (
                    <span className="jarvis-badge ok">
                      Enighet: {steg.enighet.length}
                    </span>
                  )}
                  {steg.uenighet && steg.uenighet.length > 0 && (
                    <span className="jarvis-badge warn">
                      Uenighet: {steg.uenighet.length}
                    </span>
                  )}
                </div>
              )}

            {erSyntese && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="jarvis-btn sm primary"
                  onClick={() => {
                    const forslag = trekkUtStatusForslag(steg.svar ?? '');
                    void navigator.clipboard.writeText(forslag);
                    setInfoMelding('status.md-forslag kopiert til utklippstavlen.');
                  }}
                >
                  <ClipboardCopy size={13} />
                  Kopier forslag
                </button>
                <button
                  type="button"
                  className="jarvis-btn sm"
                  onClick={() => setVisStatusModal(true)}
                >
                  <FileText size={13} />
                  Åpne status.md
                </button>
                {statusMd && (
                  <button
                    type="button"
                    className="jarvis-btn sm"
                    onClick={() =>
                      setVisForslagDiff((prev) => ({
                        ...prev,
                        [steg.nummer]: !prev[steg.nummer],
                      }))
                    }
                  >
                    {visForslagDiff[steg.nummer] ? 'Skjul endringer' : 'Vis endringer mot status.md'}
                  </button>
                )}
              </div>
            )}

            {erSyntese && statusMd && visForslagDiff[steg.nummer] && (
              <DiffVisning
                diff={linjeDiff(statusMd.innhold, trekkUtStatusForslag(steg.svar ?? ''))}
                ingenEndringer="Forslaget er likt gjeldende status.md."
              />
            )}

            <div>
              <button
                type="button"
                className="jarvis-btn sm"
                onClick={() =>
                  setUtvidedeKort((prev) => ({
                    ...prev,
                    [steg.nummer]: !utvidet,
                  }))
                }
              >
                {utvidet ? 'Skjul hele svaret' : 'Vis hele svaret'}
              </button>
            </div>

            {utvidet && <div className="jarvis-pre">{steg.svar}</div>}

            {(erSiste || utvidet) && (
              <>
              <div className="jarvis-chips" aria-label="Oppfølging">
                {OPPFOLGING_KNAPPER.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="jarvis-btn sm"
                    onClick={() => folgOpp(o.lagSporsmal, steg.kjernen)}
                  >
                    {o.navn}
                  </button>
                ))}
              </div>
  
              <div className="jarvis-field">
                <label htmlFor={`tenkning-${steg.nummer}`}>
                  Tenkesammenfatning (valgfritt — lagres i nettleseren, sendes aldri videre)
                </label>
                <textarea
                  id={`tenkning-${steg.nummer}`}
                  className="jarvis-textarea"
                  style={{ minHeight: 58 }}
                  placeholder="Valgfri kort notis om modellens resonnement..."
                  value={steg.tenkning ?? ''}
                  onChange={(e) =>
                    void oppdaterTenkning(steg.nummer, e.target.value)
                  }
                />
              </div>
              </>
            )}
          </>
        ) : (
          autoStatus[steg.nummer] ? (
            <>
              <p className="jarvis-hint">
                <Zap size={12} /> {BRO_TILSTAND_TEKST[autoStatus[steg.nummer].tilstand]}
                {autoStatus[steg.nummer].melding
                  ? ` ${autoStatus[steg.nummer].melding}`
                  : ''}
              </p>
              {autoStatus[steg.nummer].delvis && (
                <div className="jarvis-pre jarvis-live">
                  {autoStatus[steg.nummer].delvis}
                </div>
              )}
            </>
          ) : (
            <p className="jarvis-hint">
              Prompt kopiert. Venter på at du limer inn svaret med «Hent svar».
            </p>
          )
        )}
      </article>
    );
  };

  return (
    <div className="jarvis-shell">
      <header className="jarvis-header">
        <div className="jarvis-brand">
          <div className="jarvis-orb">
            <img src="./icon.svg" alt="Jarvis" width={30} height={30} />
          </div>
          <div>
            <h1>JARVIS</h1>
            <span>KI-arbeidsbord · v1</span>
          </div>
        </div>
        <div className="jarvis-header-actions">
          {utvidelse ? (
            kjedeAktiv ? (
              <button type="button" className="jarvis-btn danger" onClick={stoppKjeden}>
                <Square size={15} />
                Stopp kjeden
              </button>
            ) : (
              <button
                type="button"
                className="jarvis-btn primary"
                onClick={startKjede}
                disabled={!nesteHandling}
                title="Sender hvert steg til riktig tjeneste, venter på svaret og går videre. Steg uten automatikk stopper kjeden til du har hentet svaret."
              >
                <Zap size={15} />
                Kjør kjeden
              </button>
            )
          ) : (
            <a
              className="jarvis-btn"
              href={BRO_INSTALL_URL}
              title="Tampermonkey-skriptet som gjør at Jarvis kan sende prompter og hente svar automatisk. Krever Tampermonkey (eller Violentmonkey)."
            >
              <Zap size={15} />
              {broSett
                ? `Jarvis-bro v${broSett} svarer ikke – oppdater skriptet`
                : 'Installer Jarvis-bro'}
            </a>
          )}
          {nesteHandling && !utvidelse && (
            <button
              type="button"
              className="jarvis-btn primary"
              onClick={utforNesteHandling}
              title="Hurtigtast: Alt+N (kun når vinduet har fokus)"
            >
              <Play size={15} />
              {nesteHandling.label} (Alt+N)
            </button>
          )}
          <button type="button" className="jarvis-btn" onClick={startNyKjoring}>
            <RefreshCw size={15} />
            Ny kjøring
          </button>
          <details className="jarvis-meny">
            <summary className="jarvis-btn" aria-label="Flere valg" title="Flere valg">
              <MoreHorizontal size={15} />
            </summary>
            <div className="jarvis-meny-liste">
              {statusMd && (
                <button type="button" className="jarvis-btn" onClick={() => setVisStatusModal(true)}>
                  <FileText size={15} />
                  Åpne status.md
                </button>
              )}
              {aktivtProsjekt && lagRepoUrl(aktivtProsjekt) && (
                <a
                  className="jarvis-btn"
                  href={lagRepoUrl(aktivtProsjekt)}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <ExternalLink size={15} />
                  Åpne repo
                </a>
              )}
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => void apneHistorikk()}
                disabled={!aktivtProsjekt}
                title="Åpne tidligere kjøringer lagret i nettleseren"
              >
                <History size={15} />
                Historikk
              </button>
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => void kopierKjoring()}
                title="Kopierer spørsmålet og alle svar som markdown"
              >
                <ClipboardCopy size={15} />
                Kopier kjøring
              </button>
              <button
                type="button"
                className="jarvis-btn"
                onClick={byttTema}
                aria-label={tema === 'light' ? 'Bytt til mørk modus' : 'Bytt til lys modus'}
              >
                {tema === 'light' ? <Moon size={15} /> : <Sun size={15} />}
                {tema === 'light' ? 'Mørk modus' : 'Lys modus'}
              </button>
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => {
                  const ny = !lydPa;
                  setLydPa(ny);
                  try {
                    localStorage.setItem(LS_LYD, ny ? 'pa' : 'av');
                  } catch {
                    /* ignorer */
                  }
                }}
                aria-pressed={lydPa}
              >
                {lydPa ? <Volume2 size={15} /> : <VolumeX size={15} />}
                Lyd ved ferdig: {lydPa ? 'på' : 'av'}
              </button>
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => void lastPaNytt()}
                disabled={laster}
                title="Henter config, maler og status.md på nytt fra GitHub"
              >
                <CloudDownload size={15} />
                Last på nytt
              </button>
            </div>
          </details>
        </div>
      </header>

      {needRefresh && (
        <div className="jarvis-banner">
          <span>
            Ny versjon av Jarvis er klar — aktiveres automatisk ved neste åpning.
          </span>
          <button
            type="button"
            className="jarvis-btn sm primary"
            onClick={() => updateServiceWorker(true)}
          >
            Last inn på nytt nå
          </button>
        </div>
      )}

      {feilmelding && (
        <div className="jarvis-banner danger">
          <span>
            <AlertTriangle size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {feilmelding}
          </span>
          <button
            type="button"
            className="jarvis-btn sm"
            onClick={() => setFeilmelding(null)}
          >
            Lukk
          </button>
        </div>
      )}

      {infoMelding && (
        <div className="jarvis-banner">
          <span>{infoMelding}</span>
          <button
            type="button"
            className="jarvis-btn sm"
            onClick={() => setInfoMelding(null)}
          >
            OK
          </button>
        </div>
      )}

      {/* Henting fra GitHub */}
      {!config && (
        <section className="jarvis-panel">
          <h2>
            <CloudDownload size={18} />
            {laster ? 'Henter data fra GitHub …' : 'Fikk ikke hentet data'}
          </h2>
          {!laster && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p>Sjekk nettforbindelsen og prøv igjen.</p>
              <button type="button" className="jarvis-btn primary" onClick={() => void lastInnData()}>
                <RefreshCw size={16} />
                Prøv igjen
              </button>
            </div>
          )}
        </section>
      )}

      {frakoblet && (
        <section className="jarvis-panel">
          <p>
            <AlertTriangle size={14} /> Viser sist hentede versjon fra GitHub, siden nettet ikke
            svarte. Trykk «Last på nytt» når du er tilkoblet igjen.
          </p>
        </section>
      )}

      {config && (
        <div className="jarvis-arbeid">
          <div className="jarvis-venstre">
          <section className="jarvis-panel">
            <div className="jarvis-top-grid">
              <div className="jarvis-field">
                <label htmlFor="prosjekt-velger">Prosjekt</label>
                <select
                  id="prosjekt-velger"
                  className="jarvis-select"
                  value={prosjektId}
                  onChange={(e) => void byttProsjekt(e.target.value)}
                >
                  <optgroup label="Mine prosjekter">
                    {config.prosjekter.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.navn}
                      </option>
                    ))}
                  </optgroup>
                  {repoProsjekter.length > 0 && (
                    <optgroup label="Mine GitHub-repoer">
                      {repoProsjekter.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.navn}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

            </div>
            <p className="jarvis-hint jarvis-statusversjon">status.md: {statusMd?.versjonId ?? '—'}</p>

            <div className="jarvis-field" style={{ marginBottom: 10 }}>
              <label id="modus-etikett">Modus</label>
              <div className="jarvis-modusvalg" role="radiogroup" aria-labelledby="modus-etikett">
                {config.moduser.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={m.id === modusId}
                    className={'jarvis-modusknapp' + (m.id === modusId ? ' valgt' : '')}
                    title={m.navn}
                    onClick={() => byttModus(m.id)}
                  >
                    {kortModusNavn(m.navn)}
                  </button>
                ))}
              </div>
            </div>
            <div className="jarvis-field" style={{ marginBottom: 12 }}>
              <label htmlFor="sporsmal-felt">Spørsmål / oppgave</label>
              <textarea
                id="sporsmal-felt"
                className="jarvis-textarea"
                placeholder="Skriv spørsmålet eller problemet du vil kjøre gjennom arbeidsbordet..."
                value={sporsmal}
                onChange={(e) => setSporsmal(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && utvidelse && !kjedeAktiv && nesteHandling) {
                    e.preventDefault();
                    startKjede();
                  }
                }}
              />
              <div className="jarvis-chips" aria-label="Spørsmålsmaler">
                {SPORSMAL_MALER.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="jarvis-btn sm jarvis-chip"
                    title="Sett inn spørsmålsmal i feltet over"
                    onClick={() => brukMal(m.tekst)}
                  >
                    + {m.navn}
                  </button>
                ))}
              </div>
            </div>

            <details className="jarvis-vedlegg-details" open={vedlegg.length > 0 || visVedleggForm}>
              <summary>
                Tekstvedlegg{vedlegg.length > 0 ? ` (${vedlegg.length})` : ''}
                <span className="jarvis-hint"> · sendes kun til web-tjenester</span>
              </summary>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 }}>
                <label className="jarvis-btn sm" style={{ cursor: 'pointer' }}>
                  <Plus size={14} />
                  Last inn tekstfil
                  <input
                    type="file"
                    multiple
                    accept=".txt,.md,.ts,.tsx,.js,.py,.json,.css,.html"
                    style={{ display: 'none' }}
                    onChange={(e) => void leggTilVedleggFraFil(e.target.files)}
                  />
                </label>
                <button
                  type="button"
                  className="jarvis-btn sm"
                  onClick={() => setVisVedleggForm((v) => !v)}
                >
                  <Plus size={14} />
                  Lim inn tekstvedlegg
                </button>
              </div>

              {visVedleggForm && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    marginTop: 8,
                    padding: 10,
                    background: 'var(--j-bg-card)',
                    borderRadius: 'var(--j-radius-sm)',
                    border: '1px solid var(--j-border)',
                  }}
                >
                  <input
                    className="jarvis-input"
                    placeholder="Navn på vedlegg (f.eks. feilmelding.txt)"
                    value={nyttVedleggNavn}
                    onChange={(e) => setNyttVedleggNavn(e.target.value)}
                  />
                  <textarea
                    className="jarvis-textarea"
                    placeholder="Lim inn tekst eller kodeutdrag..."
                    value={nyttVedleggTekst}
                    onChange={(e) => setNyttVedleggTekst(e.target.value)}
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="jarvis-btn sm primary"
                      onClick={() => {
                        if (!nyttVedleggTekst.trim()) return;
                        setVedlegg((prev) => [
                          ...prev,
                          {
                            id: String(Date.now()),
                            navn: nyttVedleggNavn.trim() || `vedlegg-${prev.length + 1}.txt`,
                            innhold: nyttVedleggTekst,
                          },
                        ]);
                        setNyttVedleggNavn('');
                        setNyttVedleggTekst('');
                        setVisVedleggForm(false);
                      }}
                    >
                      Legg til vedlegg
                    </button>
                    <button
                      type="button"
                      className="jarvis-btn sm"
                      onClick={() => setVisVedleggForm(false)}
                    >
                      Avbryt
                    </button>
                  </div>
                </div>
              )}

              {vedlegg.length > 0 && (
                <div className="jarvis-vedlegg-list">
                  {vedlegg.map((v) => (
                    <span key={v.id} className="jarvis-vedlegg-chip">
                      {v.navn} ({v.innhold.length} tegn)
                      <button
                        type="button"
                        aria-label={`Fjern ${v.navn}`}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                          display: 'inline-flex',
                        }}
                        onClick={() =>
                          setVedlegg((prev) => prev.filter((x) => x.id !== v.id))
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </details>
          </section>

          {/* Stegtabell */}
          <section className="jarvis-panel">
            <details className="jarvis-steg-details" open={!utvidelse}>
            <summary className="jarvis-steg-summary">
              <span className="jarvis-steg-tittel">Kjeden</span>
              <span className="jarvis-stegbrikker">
                {stegListe.map((st) => {
                  const t = tjenesteMap.get(st.tjenesteId);
                  const info = STATUS_TEKST[st.status];
                  const auto = autoStatus[st.nummer];
                  const cls = st.kjorer === 'av' ? 'av' : auto?.tilstand === 'feil' ? 'danger' : info.cls;
                  return (
                    <span key={st.nummer} className={`jarvis-stegbrikke ${cls}`} title={auto ? BRO_TILSTAND_TEKST[auto.tilstand] : info.label}>
                      {st.nummer} {t?.navn ?? st.tjenesteId}
                    </span>
                  );
                })}
              </span>
              <span className="jarvis-hint jarvis-steg-toggle">
                <span className="tekst-lukket">Rediger</span>
                <span className="tekst-apen">Skjul</span>
              </span>
            </summary>
            <div className="jarvis-table-wrap">
              <table className="jarvis-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Hvem</th>
                    <th>Rolle</th>
                    <th>Kjører</th>
                    <th>Status</th>
                    <th>Størrelse</th>
                    <th>Handlinger</th>
                  </tr>
                </thead>
                <tbody>
                  {stegListe.map((steg) => {
                    const tjeneste = tjenesteMap.get(steg.tjenesteId);
                    const mal = finnTjenesteMal(tjeneste, aktivtProsjekt, Boolean(broFor(tjeneste)));
                    const url = mal.url;
                    const stInfo = STATUS_TEKST[steg.status];
                    const bygg = byggForSteg(steg);
                    const roller = Object.keys(
                      config.roller ?? {
                        svarer: { navn: 'Svarer' },
                        kritiserer: { navn: 'Kritiserer' },
                        'sjekker-prosjekt': { navn: 'Sjekker mot prosjekt' },
                        syntese: { navn: 'Syntese' },
                        'uavhengig-kontroll': { navn: 'Uavhengig kontroll' },
                      },
                    );

                    return (
                      <tr key={steg.nummer}>
                        <td>{steg.nummer}</td>
                        <td>
                          <select
                            className="jarvis-select"
                            value={steg.tjenesteId}
                            onChange={(e) =>
                              oppdaterStegFelt(steg.nummer, 'tjenesteId', e.target.value)
                            }
                          >
                            {config.tjenester.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.navn}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            className="jarvis-select"
                            value={steg.rolle}
                            onChange={(e) =>
                              oppdaterStegFelt(steg.nummer, 'rolle', e.target.value)
                            }
                          >
                            {roller.map((r) => (
                              <option key={r} value={r}>
                                {config.roller?.[r]?.navn ?? r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            className="jarvis-select"
                            value={steg.kjorer}
                            onChange={(e) =>
                              oppdaterStegFelt(
                                steg.nummer,
                                'kjorer',
                                e.target.value as KjorerTiming,
                              )
                            }
                          >
                            <option value="forst">Først</option>
                            <option value="etter_forrige">Etter forrige</option>
                            <option value="samtidig_med_forrige">Samtidig med forrige</option>
                            <option value="av">Av</option>
                          </select>
                        </td>
                        <td>
                          <div className="jarvis-steg-meta">
                            {steg.status !== 'ikke_startet' ? (
                              <span className={`jarvis-badge ${stInfo.cls}`}>
                                {stInfo.label}
                              </span>
                            ) : (
                              <span className="jarvis-meta-tag">Klar</span>
                            )}
                            {mal.kilde !== 'ingen' && (
                              <span
                                className={
                                  mal.kilde === 'prosjekt'
                                    ? 'jarvis-badge ok'
                                    : mal.kilde === 'mangler'
                                      ? 'jarvis-badge warn'
                                      : 'jarvis-meta-tag'
                                }
                                title={mal.url ?? 'Ingen URL funnet. Legg til urlPerProsjekt i data/config.json.'}
                              >
                                {mal.kilde === 'prosjekt'
                                  ? 'Prosjekt-chat'
                                  : mal.kilde === 'standard'
                                    ? 'Generell chat'
                                    : 'URL mangler'}
                              </span>
                            )}
                            {(autoStatus[steg.nummer] || stInfo.hint) && (
                              <span
                                className={`jarvis-hint${
                                  autoStatus[steg.nummer]?.melding ? ' jarvis-feiltekst' : ''
                                }`}
                              >
                                {autoStatus[steg.nummer]
                                  ? `${BRO_TILSTAND_TEKST[autoStatus[steg.nummer].tilstand]}${
                                      autoStatus[steg.nummer].tegn
                                        ? ` (${autoStatus[steg.nummer].tegn} tegn)`
                                        : ''
                                    }${
                                      autoStatus[steg.nummer].melding
                                        ? `: ${autoStatus[steg.nummer].melding}`
                                        : ''
                                    }`
                                  : stInfo.hint}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          {bygg ? (
                            bygg.maling.overskredet ? (
                              <span
                                className="jarvis-badge danger"
                                title={`${bygg.maling.tegn} tegn · ${bygg.maling.ord} ord`}
                              >
                                ~{bygg.maling.estimerteTokens} / {bygg.maling.grense} tok
                              </span>
                            ) : (
                              <span
                                className="jarvis-hint jarvis-steg-storrelse"
                                title={`${bygg.maling.tegn} tegn · grense ${bygg.maling.grense} tok`}
                              >
                                ~{bygg.maling.estimerteTokens} tok · {bygg.maling.ord} ord
                              </span>
                            )
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <div className="jarvis-actions-cell">
                            {(!utvidelse || !broFor(tjeneste) || autoStatus[steg.nummer]?.tilstand === 'feil') && (
                              <button
                                type="button"
                                className="jarvis-btn sm"
                                disabled={steg.kjorer === 'av'}
                                onClick={() => void utforKopierPrompt(steg.nummer)}
                              >
                                <ClipboardCopy size={13} />
                                Kopier prompt
                              </button>
                            )}
                            {broFor(tjeneste) && utvidelse && steg.kjorer !== 'av' && (
                              <button
                                type="button"
                                className="jarvis-btn sm"
                                disabled={Boolean(autoStatus[steg.nummer]) && autoStatus[steg.nummer].tilstand !== 'feil'}
                                onClick={() => void startAuto(steg.nummer)}
                                title="Sender prompten til tjenesten i en ny fane og henter svaret automatisk"
                              >
                                <Zap size={13} />
                                {autoStatus[steg.nummer]?.tilstand === 'feil' ? 'Prøv igjen' : 'Send'}
                              </button>
                            )}
                            {url && (!utvidelse || !broFor(tjeneste)) && (
                              <a
                                className="jarvis-btn sm"
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <ExternalLink size={13} />
                                Åpne
                              </a>
                            )}
                            {(!utvidelse || !broFor(tjeneste) || autoStatus[steg.nummer]?.tilstand === 'feil') && (
                              <>
                                <button
                                  type="button"
                                  className="jarvis-btn sm"
                                  disabled={steg.kjorer === 'av'}
                                  onClick={() => void apneHentSvarModal(steg.nummer)}
                                >
                                  <ClipboardPaste size={13} />
                                  Hent svar
                                </button>
                                <button
                                  type="button"
                                  className="jarvis-btn sm"
                                  onClick={() => void hoppOverSteg(steg.nummer)}
                                >
                                  <SkipForward size={13} />
                                  Hopp over
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="jarvis-btn sm"
                              onClick={() =>
                                setOmkjoringModal({
                                  stegNummer: steg.nummer,
                                  nyttSporsmal: sporsmal,
                                  nyttSvar: steg.svar ?? '',
                                })
                              }
                            >
                              <RotateCcw size={13} />
                              Kjør om herfra
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="button" className="jarvis-btn sm" onClick={leggTilSteg}>
                <Plus size={14} />
                Legg til steg
              </button>
            </div>
            </details>
          </section>

          </div>

          {/* Svar fortløpende til høyre */}
          <aside className="jarvis-hoyre" aria-label="Svar">
          <h2 className="jarvis-hoyre-tittel">
            <FileText size={16} />
            Svar
            {sisteSvarNr !== null && (
              <span className="jarvis-hint">
                {stegListe.filter((s) => s.svar).length} av {stegListe.length} steg
              </span>
            )}
          </h2>
          {stegListe.every((s) => !s.svar && s.status !== 'kopiert') && (
            <p className="jarvis-hint jarvis-tom">
              {utvidelse
                ? 'Skriv spørsmålet, velg modus og trykk «Kjør kjeden» (Ctrl+Enter). Svarene dukker opp her etter hvert.'
                : 'Svarene dukker opp her etter hvert som du henter dem fra kjeden. Skriv spørsmålet til venstre, kopier prompten, og trykk «Hent svar» når modellen er ferdig.'}
            </p>
          )}
          {ordnet.siste && (
            <section className="jarvis-siste" aria-label="Siste svar">
              {visKort(ordnet.siste)}
            </section>
          )}
          {ordnet.eldre.length > 0 && (
            <section className="jarvis-cards jarvis-eldre" aria-label="Eldre steg">
              {ordnet.eldre.map((steg) => visKort(steg))}
            </section>
          )}
          </aside>
        </div>
      )}

      {/* Modal: Kuttforslag ved overskridelse */}
      {kuttModal && (
        <div className="jarvis-modal-backdrop">
          <div className="jarvis-modal">
            <h2 style={{ margin: 0, color: 'var(--j-warn)' }}>
              Prompten overskrider størrelsesgrensen
            </h2>
            <p style={{ margin: 0 }}>
              Estimert størrelse er{' '}
              <strong>{kuttModal.resultat.maling.estimerteTokens} tokens</strong>{' '}
              (grense: {kuttModal.resultat.maling.grense}). Appen kutter aldri
              automatisk — velg eventuelle kutt du godkjenner:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {kuttModal.resultat.kuttForslag.map((k) => {
                const aktiv =
                  (k.type === 'kutt_status_logg' && kuttModal.valgteKutt.kuttStatusLogg) ||
                  (k.type === 'komprimer_tidligere_svar' &&
                    kuttModal.valgteKutt.komprimerAlleSvarTilKjernen) ||
                  (k.type === 'fjern_vedlegg' && kuttModal.valgteKutt.fjernVedlegg);
                return (
                  <label
                    key={k.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: 8,
                      background: 'var(--j-bg-card)',
                      borderRadius: 'var(--j-radius-sm)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(aktiv)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setKuttModal((prev) => {
                          if (!prev) return null;
                          const neste = { ...prev.valgteKutt };
                          if (k.type === 'kutt_status_logg') neste.kuttStatusLogg = checked;
                          if (k.type === 'komprimer_tidligere_svar')
                            neste.komprimerAlleSvarTilKjernen = checked;
                          if (k.type === 'fjern_vedlegg') neste.fjernVedlegg = checked;
                          return { ...prev, valgteKutt: neste };
                        });
                      }}
                    />
                    <span>
                      {k.beskrivelse} (sparer ~{k.spartTokens} tokens / {k.spartTegn} tegn)
                    </span>
                  </label>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => setKuttModal(null)}
              >
                Avbryt
              </button>
              <button
                type="button"
                className="jarvis-btn primary"
                onClick={() => {
                  const nr = kuttModal.stegNummer;
                  const valg = kuttModal.valgteKutt;
                  const auto = kuttModal.auto;
                  setKuttModal(null);
                  if (auto) {
                    void startAuto(nr, valg);
                    setKjedeAktiv(true);
                  } else {
                    void utforKopierPrompt(nr, valg);
                  }
                }}
              >
                Kopier prompt likevel / med valgte kutt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Hent svar forhåndsvisning */}
      {svarModal && (
        <div className="jarvis-modal-backdrop">
          <div className="jarvis-modal">
            <h2 style={{ margin: 0 }}>
              Forhåndsvisning — svar for steg {svarModal.stegNummer}
            </h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="jarvis-badge">{svarModal.tekst.length} tegn</span>
              {svarModal.manglerKjernen ? (
                <span className="jarvis-badge warn">Mangler Kjernen-blokk</span>
              ) : (
                <span className="jarvis-badge ok">
                  <CheckCircle2 size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                  Kjernen funnet
                </span>
              )}
            </div>

            {svarModal.advarsler.length > 0 && (
              <div className="jarvis-banner warn">
                <div>
                  <strong>Advarsel før lagring:</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {svarModal.advarsler.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="jarvis-pre">{svarModal.tekst || '(tom utklippstavle)'}</div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => setSvarModal(null)}
              >
                Avbryt
              </button>
              <button
                type="button"
                className={`jarvis-btn ${svarModal.advarsler.length > 0 ? 'warn' : 'primary'}`}
                onClick={() => void lagreHentetSvar()}
              >
                {svarModal.advarsler.length > 0
                  ? 'Lagre likevel (bekreft)'
                  : 'Lagre svar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Kjør om herfra */}
      {omkjoringModal && (
        <div className="jarvis-modal-backdrop">
          <div className="jarvis-modal">
            <h2 style={{ margin: 0 }}>
              Kjør om fra steg {omkjoringModal.stegNummer}
            </h2>
            <p className="jarvis-hint" style={{ margin: 0 }}>
              Eksisterende svar i dette og senere steg arkiveres i{' '}
              <code>arkiv/</code> og slettes aldri.
            </p>
            <div className="jarvis-field">
              <label>Spørsmål</label>
              <textarea
                className="jarvis-textarea"
                value={omkjoringModal.nyttSporsmal}
                onChange={(e) =>
                  setOmkjoringModal({
                    ...omkjoringModal,
                    nyttSporsmal: e.target.value,
                  })
                }
              />
            </div>
            <div className="jarvis-field">
              <label>Svar i steg {omkjoringModal.stegNummer} (valgfritt å beholde/endre)</label>
              <textarea
                className="jarvis-textarea"
                value={omkjoringModal.nyttSvar}
                onChange={(e) =>
                  setOmkjoringModal({
                    ...omkjoringModal,
                    nyttSvar: e.target.value,
                  })
                }
              />
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => setOmkjoringModal(null)}
              >
                Avbryt
              </button>
              <button
                type="button"
                className="jarvis-btn primary"
                onClick={() => void kjorOmHerfra()}
              >
                Arkiver og kjør om
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: tidligere kjøringer */}
      {historikk && (
        <div className="jarvis-modal-backdrop">
          <div className="jarvis-modal">
            <h2 style={{ margin: 0 }}>Tidligere kjøringer</h2>
            {historikk.length === 0 ? (
              <p className="jarvis-hint">Ingen lagrede kjøringer for dette prosjektet ennå.</p>
            ) : (
              <div className="jarvis-historikk-liste">
                {historikk.map((k) => (
                  <div key={k.id} className="jarvis-historikk-rad">
                    <div>
                      <p>{k.sporsmal.trim() || '(uten spørsmål)'}</p>
                      <span className="jarvis-hint">
                        {k.oppdatert.slice(0, 16).replace('T', ' ')} · {k.modusId} ·{' '}
                        {k.steg.filter((s) => s.tidspunktSvar).length} av {k.steg.length} svar
                      </span>
                    </div>
                    <button
                      type="button"
                      className="jarvis-btn sm"
                      onClick={() => void lastGammelKjoring(k)}
                    >
                      Åpne
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="jarvis-btn" onClick={() => setHistorikk(null)}>
                Lukk
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: status.md */}
      {visStatusModal && statusMd && (
        <div className="jarvis-modal-backdrop">
          <div className="jarvis-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>
                status.md ({statusMd.versjonId})
              </h2>
              <button
                type="button"
                className="jarvis-btn sm"
                onClick={() => {
                  void navigator.clipboard.writeText(statusMd.innhold);
                  setInfoMelding('status.md kopiert.');
                }}
              >
                <ClipboardCopy size={13} />
                Kopier
              </button>
            </div>
            <StatusKort innhold={statusMd.innhold} forrige={statusMd.forrige} />
            {aktivtProsjekt && (
              <p>
                <a
                  className="jarvis-btn sm"
                  href={
                    statusMd.finnes === false
                      ? lagOpprettUrl(
                          `prosjekter/${aktivtProsjekt.mappe}`,
                          'status.md',
                          lagNyStatusTekst(aktivtProsjekt.navn, new Date().toISOString().slice(0, 10)),
                        )
                      : lagRedigerUrl(statusSti(aktivtProsjekt))
                  }
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <ExternalLink size={13} />
                  {statusMd.finnes === false
                    ? 'Opprett status.md på GitHub'
                    : 'Rediger status.md på GitHub'}
                </a>{' '}
                Lim inn forslaget fra syntesen der, og trykk «Last på nytt» her etterpå.
              </p>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="jarvis-btn"
                onClick={() => setVisStatusModal(false)}
              >
                Lukk
              </button>
            </div>
          </div>
        </div>
      )}
      <StatusLinje
        broVersjon={utvidelse?.versjon ?? broSett}
        kjedeAktiv={kjedeAktiv}
        modus={aktivModus?.navn ?? '–'}
        harFeil={kjedeHarFeil}
      />
    </div>
  );
}
