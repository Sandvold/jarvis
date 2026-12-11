/** Hvor config, maler og status.md hentes fra: en mappe i et offentlig GitHub-repo. */
export interface DataKilde {
  repo: string;
  gren: string;
  mappe: string;
}

export const STANDARD_KILDE: DataKilde = {
  repo: 'Sandvold/jarvis',
  gren: 'main',
  mappe: 'data',
};

function sikreSti(sti: string): string {
  const deler = sti.split('/').filter((d) => d.length > 0);
  if (deler.length === 0 || deler.some((d) => d === '.' || d === '..')) {
    throw new Error(`Ugyldig filsti: ${sti}`);
  }
  return deler.map(encodeURIComponent).join('/');
}

/** Rå-adresse for en fil i datamappen (leses uten innlogging). */
export function lagRawUrl(sti: string, kilde: DataKilde = STANDARD_KILDE): string {
  return `https://raw.githubusercontent.com/${kilde.repo}/${kilde.gren}/${kilde.mappe}/${sikreSti(sti)}`;
}

/** Adresse som åpner GitHubs editor for en ny fil, med innholdet ferdig utfylt. */
export function lagOpprettUrl(
  mappeSti: string,
  filnavn: string,
  innhold: string,
  kilde: DataKilde = STANDARD_KILDE,
): string {
  return `https://github.com/${kilde.repo}/new/${kilde.gren}/${kilde.mappe}/${sikreSti(mappeSti)}?filename=${encodeURIComponent(filnavn)}&value=${encodeURIComponent(innhold)}`;
}

/** Adresse til GitHubs egen redigering av en fil i datamappen. */
export function lagRedigerUrl(sti: string, kilde: DataKilde = STANDARD_KILDE): string {
  return `https://github.com/${kilde.repo}/edit/${kilde.gren}/${kilde.mappe}/${sikreSti(sti)}`;
}
