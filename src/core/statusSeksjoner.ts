export interface StatusSeksjon {
  tittel: string;
  /** Innholdet under overskriften, uten overskriften selv */
  linjer: string[];
}

/** Deler status.md opp i seksjoner på nivå-2-overskrifter (## ...). Tekst før første overskrift får tom tittel. */
export function parseStatusSeksjoner(innhold: string): StatusSeksjon[] {
  const seksjoner: StatusSeksjon[] = [];
  let gjeldende: StatusSeksjon | null = null;
  for (const linje of innhold.replace(/\r\n/g, '\n').split('\n')) {
    const m = linje.match(/^##\s+(.*\S)\s*$/);
    if (m) {
      gjeldende = { tittel: m[1], linjer: [] };
      seksjoner.push(gjeldende);
    } else {
      if (!gjeldende) {
        if (!linje.trim()) continue;
        gjeldende = { tittel: '', linjer: [] };
        seksjoner.push(gjeldende);
      }
      gjeldende.linjer.push(linje);
    }
  }
  for (const s of seksjoner) {
    while (s.linjer.length > 0 && !s.linjer[0].trim()) s.linjer.shift();
    while (s.linjer.length > 0 && !s.linjer[s.linjer.length - 1].trim()) s.linjer.pop();
  }
  return seksjoner;
}
