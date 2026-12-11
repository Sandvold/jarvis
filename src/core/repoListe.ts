import type { Prosjekt } from '../types';
import { normaliserRepo } from './repoLenke';

export interface RepoInfo {
  fullName: string;
  navn: string;
  gren: string;
}

/** Leser svaret fra GitHubs repo-liste. Hopper over forks, arkiverte og alt som ikke ser riktig ut. */
export function parseRepoListe(json: unknown): RepoInfo[] {
  if (!Array.isArray(json)) return [];
  const resultat: RepoInfo[] = [];
  for (const r of json) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (o.fork === true || o.archived === true) continue;
    if (typeof o.full_name !== 'string' || typeof o.name !== 'string') continue;
    if (!normaliserRepo(o.full_name)) continue;
    const gren =
      typeof o.default_branch === 'string' && /^[A-Za-z0-9_./-]+$/.test(o.default_branch)
        ? o.default_branch
        : 'main';
    resultat.push({ fullName: o.full_name, navn: o.name, gren });
  }
  return resultat;
}

export function lagRepoProsjekt(r: RepoInfo): Prosjekt {
  return {
    id: `repo:${r.fullName}`,
    navn: r.navn,
    mappe: r.navn,
    repo: r.fullName,
    repoGren: r.gren,
  };
}

/** Repoer som allerede står i config.json vises ikke en gang til i repo-listen. */
export function utenDuplikater(egne: Prosjekt[], repoer: Prosjekt[]): Prosjekt[] {
  const brukt = new Set(
    egne.map((p) => normaliserRepo(p.repo)?.toLowerCase()).filter((x): x is string => Boolean(x)),
  );
  return repoer.filter((p) => {
    const n = normaliserRepo(p.repo)?.toLowerCase();
    return !n || !brukt.has(n);
  });
}
