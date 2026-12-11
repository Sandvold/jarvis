import { lagStatusVersjon } from '../core/hash';
import type {
  JarvisConfig,
  KjoringMeta,
  Prosjekt,
  StatusMdData,
  StegTilstand,
  StegVersjon,
} from '../types';

async function hentUnderMappe(
  rot: FileSystemDirectoryHandle,
  deler: string[],
  opprett: boolean,
): Promise<FileSystemDirectoryHandle> {
  let gjeldende = rot;
  for (const del of deler) {
    gjeldende = await gjeldende.getDirectoryHandle(del, { create: opprett });
  }
  return gjeldende;
}

async function lesTekstFil(
  mappe: FileSystemDirectoryHandle,
  filnavn: string,
): Promise<string | null> {
  try {
    const fh = await mappe.getFileHandle(filnavn);
    const file = await fh.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

async function skrivTekstFil(
  mappe: FileSystemDirectoryHandle,
  filnavn: string,
  innhold: string,
): Promise<void> {
  const fh = await mappe.getFileHandle(filnavn, { create: true });
  const writable = await fh.createWritable();
  await writable.write(innhold);
  await writable.close();
}

export async function lesConfig(
  rot: FileSystemDirectoryHandle,
): Promise<JarvisConfig> {
  const tekst = await lesTekstFil(rot, 'config.json');
  if (!tekst) {
    throw new Error(
      'Fant ikke config.json i den valgte mappen. Velg mappen «data» i din lokale klone av jarvis.',
    );
  }
  const parsed = JSON.parse(tekst) as JarvisConfig;
  if (!Array.isArray(parsed.tjenester) || !Array.isArray(parsed.prosjekter) || !Array.isArray(parsed.moduser)) {
    throw new Error('config.json mangler tjenester, prosjekter eller moduser.');
  }
  return parsed;
}

export async function lesRolleMaler(
  rot: FileSystemDirectoryHandle,
  roller: string[],
): Promise<Record<string, string>> {
  const resultat: Record<string, string> = {};
  let promptsMappe: FileSystemDirectoryHandle;
  try {
    promptsMappe = await hentUnderMappe(rot, ['prompts'], false);
  } catch {
    return resultat;
  }

  for (const rolle of roller) {
    const tekst = await lesTekstFil(promptsMappe, `${rolle}.md`);
    if (tekst !== null) {
      resultat[rolle] = tekst;
    }
  }
  return resultat;
}

export async function lesStatusMd(
  rot: FileSystemDirectoryHandle,
  prosjekt: Prosjekt,
): Promise<StatusMdData> {
  let tekst: string | null = null;
  try {
    const prosjektMappe = await hentUnderMappe(
      rot,
      ['prosjekter', prosjekt.mappe],
      false,
    );
    tekst = await lesTekstFil(prosjektMappe, 'status.md');
  } catch {
    tekst = null;
  }

  const innhold =
    tekst ??
    `## Mål\n(Ingen status.md funnet for ${prosjekt.navn})\n\n## Bekreftede beslutninger\n\n## Midlertidige antakelser\n\n## Åpne spørsmål\n\n## Kort logg\n`;
  const versjon = lagStatusVersjon(innhold);
  return {
    innhold,
    ...versjon,
  };
}

export function lagKjoringMappeNavn(dato = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dato.getFullYear()}-${pad(dato.getMonth() + 1)}-${pad(dato.getDate())}_${pad(dato.getHours())}-${pad(dato.getMinutes())}-${pad(dato.getSeconds())}`;
}

export async function lagreKjoringMeta(
  rot: FileSystemDirectoryHandle,
  prosjekt: Prosjekt,
  kjoringId: string,
  meta: KjoringMeta,
): Promise<void> {
  const mappe = await hentUnderMappe(
    rot,
    ['prosjekter', prosjekt.mappe, 'kjoringer', kjoringId],
    true,
  );
  await skrivTekstFil(mappe, 'kjøring.json', JSON.stringify(meta, null, 2));
}

export async function lagreStegPrompt(
  rot: FileSystemDirectoryHandle,
  prosjekt: Prosjekt,
  kjoringId: string,
  stegNummer: number,
  prompt: string,
): Promise<void> {
  const mappe = await hentUnderMappe(
    rot,
    ['prosjekter', prosjekt.mappe, 'kjoringer', kjoringId],
    true,
  );
  await skrivTekstFil(mappe, `steg-${stegNummer}-prompt.md`, prompt);
}

export async function lagreStegSvar(
  rot: FileSystemDirectoryHandle,
  prosjekt: Prosjekt,
  kjoringId: string,
  stegNummer: number,
  svar: string,
  tenkning?: string,
): Promise<void> {
  const mappe = await hentUnderMappe(
    rot,
    ['prosjekter', prosjekt.mappe, 'kjoringer', kjoringId],
    true,
  );
  await skrivTekstFil(mappe, `steg-${stegNummer}-svar.md`, svar);
  if (tenkning && tenkning.trim()) {
    await skrivTekstFil(mappe, `steg-${stegNummer}-tenkning.md`, tenkning);
  }
}

export async function arkiverStegVersjon(
  rot: FileSystemDirectoryHandle,
  prosjekt: Prosjekt,
  kjoringId: string,
  steg: StegTilstand,
  versjon: StegVersjon,
): Promise<void> {
  const arkivMappe = await hentUnderMappe(
    rot,
    ['prosjekter', prosjekt.mappe, 'kjoringer', kjoringId, 'arkiv'],
    true,
  );
  if (versjon.prompt) {
    await skrivTekstFil(
      arkivMappe,
      `v${versjon.versjon}-steg-${steg.nummer}-prompt.md`,
      versjon.prompt,
    );
  }
  if (versjon.svar) {
    await skrivTekstFil(
      arkivMappe,
      `v${versjon.versjon}-steg-${steg.nummer}-svar.md`,
      versjon.svar,
    );
  }
  if (versjon.tenkning) {
    await skrivTekstFil(
      arkivMappe,
      `v${versjon.versjon}-steg-${steg.nummer}-tenkning.md`,
      versjon.tenkning,
    );
  }
}
