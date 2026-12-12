import type { Prosjekt, Tjeneste } from '../types';
import { normaliserRepo } from './repoLenke';

export type UrlKilde = 'prosjekt' | 'standard' | 'mangler' | 'ingen';

export interface TjenesteMal {
  url?: string;
  /** prosjekt: egen prosjekt-URL. standard: generell chat. mangler: burde hatt URL. ingen: tjenesten åpnes ikke på nett. */
  kilde: UrlKilde;
}

/**
 * Finner URL for tjenesten: først `urlPerProsjekt[prosjekt.id]`, så `repo:eier/navn`
 * (slik at et config-prosjekt og repo-prosjektet for samme repo deler kobling), så `standardUrl`.
 */
export function finnTjenesteMal(
  tjeneste: Tjeneste | undefined,
  prosjekt: Pick<Prosjekt, 'id' | 'repo'> | undefined,
  harBro = false,
): TjenesteMal {
  if (!tjeneste || (tjeneste.type !== 'web' && !harBro)) return { kilde: 'ingen' };
  const kart = tjeneste.urlPerProsjekt;
  const repo = normaliserRepo(prosjekt?.repo);
  const nokler = [prosjekt?.id, repo ? `repo:${repo}` : undefined];
  for (const n of nokler) {
    const url = n ? kart?.[n] : undefined;
    if (url) {
      // En oppføring som peker på samme adresse som standard er fortsatt en generell chat
      return { url, kilde: url === tjeneste.standardUrl ? 'standard' : 'prosjekt' };
    }
  }
  return tjeneste.standardUrl
    ? { url: tjeneste.standardUrl, kilde: 'standard' }
    : { kilde: 'mangler' };
}
