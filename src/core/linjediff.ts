export type DiffType = 'lik' | 'ny' | 'fjernet';

export interface DiffLinje {
  type: DiffType;
  tekst: string;
}

/** Linjediff via lengste felles delsekvens. Statusfiler er små, så O(n·m) er greit. */
export function linjeDiff(gammel: string, ny: string): DiffLinje[] {
  const a = gammel.replace(/\r\n/g, '\n').trimEnd().split('\n');
  const b = ny.replace(/\r\n/g, '\n').trimEnd().split('\n');
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const ut: DiffLinje[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ut.push({ type: 'lik', tekst: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      ut.push({ type: 'fjernet', tekst: a[i++] });
    } else {
      ut.push({ type: 'ny', tekst: b[j++] });
    }
  }
  while (i < n) ut.push({ type: 'fjernet', tekst: a[i++] });
  while (j < m) ut.push({ type: 'ny', tekst: b[j++] });
  return ut;
}

export function harEndringer(diff: DiffLinje[]): boolean {
  return diff.some((d) => d.type !== 'lik');
}
