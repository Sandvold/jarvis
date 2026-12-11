/**
 * Synkron 6-tegns heksadesimal hash av tekstinnhold (FNV-1a 32-bit).
 * Deterministisk i både nettleser og Node.js.
 */
export function hash6(innhold: string): string {
  const normalisert = innhold.replace(/\r\n/g, '\n');
  let h1 = 0x811c9dc5;
  for (let i = 0; i < normalisert.length; i++) {
    h1 ^= normalisert.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}

export function lagStatusVersjon(innhold: string, dato?: string): {
  hash6: string;
  dato: string;
  versjonId: string;
} {
  const d = dato ?? new Date().toISOString().slice(0, 10);
  const h = hash6(innhold);
  return {
    hash6: h,
    dato: d,
    versjonId: `${d}-${h}`,
  };
}
