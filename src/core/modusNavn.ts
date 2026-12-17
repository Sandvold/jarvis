/** Kort navn til knapper: «Kontroll / programmering (sekvensiell)» blir «Kontroll / programmering». */
export function kortModusNavn(navn: string): string {
  return navn.replace(/\s*\([^)]*\)\s*$/, '').trim() || navn;
}
