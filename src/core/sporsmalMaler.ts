export interface SporsmalMal {
  id: string;
  navn: string;
  tekst: string;
}

/** Maler for nytt spørsmål: fyller spørsmålsfeltet, brukeren skriver resten selv. */
export const SPORSMAL_MALER: SporsmalMal[] = [
  {
    id: 'vurder',
    navn: 'Vurder idé',
    tekst: 'Vurder denne ideen: \n\nGi alternativer, risiko, kostnad og en klar anbefaling.',
  },
  {
    id: 'feil',
    navn: 'Feilsøk',
    tekst: 'Dette fungerer ikke som forventet.\nForventet: \nFaktisk: \nPrøvd så langt: ',
  },
  {
    id: 'plan',
    navn: 'Lag plan',
    tekst: 'Lag en konkret plan i nummererte steg for: \n\nTa med hva som må sjekkes underveis.',
  },
  {
    id: 'kontroll',
    navn: 'Kontroller',
    tekst: 'Kontroller dette arbeidet mot kravene og finn feil og mangler:\n\n',
  },
];

export interface OppfolgingKnapp {
  id: string;
  navn: string;
  lagSporsmal: (kjernen: string) => string;
}

function sitat(kjernen: string): string {
  const t = kjernen.trim();
  return t ? `Forrige hovedanbefaling:\n> ${t.replace(/\n+/g, '\n> ')}\n\n` : '';
}

/** Oppfølgingsknapper på et svarkort: lager et nytt spørsmål med forrige Kjernen som kontekst. */
export const OPPFOLGING_KNAPPER: OppfolgingKnapp[] = [
  { id: 'utdyp', navn: 'Utdyp', lagSporsmal: (k) => `${sitat(k)}Utdyp dette med konkrete detaljer og eksempler.` },
  { id: 'risiko', navn: 'Hva kan gå galt?', lagSporsmal: (k) => `${sitat(k)}Hva er de største risikoene og hvordan reduserer vi dem?` },
  { id: 'neste', navn: 'Neste steg', lagSporsmal: (k) => `${sitat(k)}Hva er de tre første konkrete stegene å ta nå?` },
  { id: 'uenig', navn: 'Utfordre', lagSporsmal: (k) => `${sitat(k)}Argumenter for den sterkeste motstanden mot dette, og si hva som eventuelt endrer anbefalingen.` },
];
