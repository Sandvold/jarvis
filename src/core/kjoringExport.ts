import type { StegTilstand } from '../types';

export interface KjoringExportInput {
  prosjektNavn: string;
  modusNavn: string;
  statusVersjon: string;
  sporsmal: string;
  steg: StegTilstand[];
  tjenesteNavn: (id: string) => string;
  rolleNavn: (rolle: string) => string;
}

/** Hele kjøringen som markdown, klar til å limes inn i en annen chat. */
export function lagKjoringMarkdown(input: KjoringExportInput): string {
  const deler: string[] = [
    `# Kjøring: ${input.prosjektNavn}, ${input.modusNavn}`,
    `status.md: ${input.statusVersjon}`,
    `## Spørsmål\n${input.sporsmal.trim() || '(tomt)'}`,
  ];

  for (const s of input.steg) {
    const svar = (s.svar ?? '').trim();
    if (!svar) continue;
    deler.push(
      `## Steg ${s.nummer}: ${input.tjenesteNavn(s.tjenesteId)}, ${input.rolleNavn(s.rolle)}\n${svar}`,
    );
  }

  return deler.join('\n\n') + '\n';
}
