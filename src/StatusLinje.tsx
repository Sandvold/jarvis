import { useEffect, useState } from 'react';

interface Props {
  broVersjon: string | null;
  kjedeAktiv: boolean;
  modus: string;
  harFeil: boolean;
}

/** Smal statuslinje nederst: bro, kjede og klokke. Bare visning. */
export function StatusLinje({ broVersjon, kjedeAktiv, modus, harFeil }: Props) {
  const [na, setNa] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNa(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const klokke = na.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const kjedeTekst = harFeil ? 'Stoppet' : kjedeAktiv ? 'Kjører' : 'Klar';
  const kjedePrikk = harFeil ? 'feil' : kjedeAktiv ? 'kjorer' : 'ok';
  return (
    <footer className="jarvis-statuslinje" aria-label="Status">
      <span>
        <i className={'prikk ' + (broVersjon ? 'ok' : '')} />
        Jarvis-bro <b>{broVersjon ? 'v' + broVersjon : 'ikke funnet'}</b>
      </span>
      <span>
        <i className={'prikk ' + kjedePrikk} />
        Kjede <b>{kjedeTekst}</b>
      </span>
      <span className="skjul-smal">
        Modus <b>{modus}</b>
      </span>
      <span className="mellom">
        <b>{klokke}</b>
      </span>
    </footer>
  );
}
