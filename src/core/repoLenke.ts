import type { Prosjekt } from '../types';

const REPO_KORT = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const REPO_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;
const GREN = /^[A-Za-z0-9_./-]+$/;

/** Finner `eier/navn` fra `eier/navn` eller en github.com-adresse. Ellers null. */
export function normaliserRepo(repo?: string): string | null {
  const r = (repo ?? '').trim();
  if (!r) return null;
  if (REPO_KORT.test(r)) return r.replace(/\.git$/, '');
  const m = r.match(REPO_URL);
  return m ? `${m[1]}/${m[2]}` : null;
}

function hentGren(prosjekt: Prosjekt): string {
  const g = (prosjekt.repoGren ?? '').trim();
  return g && GREN.test(g) ? g : 'main';
}

/** Trygg lenke til repoet (bare github.com), eller undefined hvis feltet mangler eller er ugyldig. */
export function lagRepoUrl(prosjekt: Prosjekt): string | undefined {
  const repo = normaliserRepo(prosjekt.repo);
  if (!repo) return undefined;
  const gren = hentGren(prosjekt);
  return gren === 'main'
    ? `https://github.com/${repo}`
    : `https://github.com/${repo}/tree/${gren}`;
}

/**
 * Linjen som legges inn i prompten. Webtjenester får også en rå-lenkemal for enkeltfiler,
 * mens lokale agenter (som Antigravity) får beskjed om å hente repoet selv.
 */
export function lagRepoLinjer(prosjekt: Prosjekt, lokal: boolean): string | undefined {
  const repo = normaliserRepo(prosjekt.repo);
  if (!repo) return undefined;
  const gren = hentGren(prosjekt);
  const url = `https://github.com/${repo}`;
  if (lokal) {
    return `[Repo: ${url} (gren: ${gren}). Hent eller oppdater repoet selv (git clone/pull) og les filene der. Ikke lim inn kode.]`;
  }
  return `[Repo: ${url} (gren: ${gren}). Enkeltfiler: https://raw.githubusercontent.com/${repo}/${gren}/<filsti>]`;
}
