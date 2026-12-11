/** Vises når et prosjekt ennå ikke har en status.md på GitHub. */
export function lagManglendeStatusTekst(prosjektNavn: string): string {
  return `## Mål\n(Ingen status.md funnet for ${prosjektNavn})\n\n## Bekreftede beslutninger\n\n## Midlertidige antakelser\n\n## Åpne spørsmål\n\n## Kort logg\n`;
}

/** Ferdig utfylt start på en ny status.md, brukt når filen opprettes på GitHub. */
export function lagNyStatusTekst(prosjektNavn: string, dato: string): string {
  return `## Mål\n(Skriv målet med ${prosjektNavn} her.)\n\n## Bekreftede beslutninger\n\n## Midlertidige antakelser\n\n## Åpne spørsmål\n\n## Kort logg\n- ${dato}: Prosjektet opprettet i Jarvis.\n`;
}
