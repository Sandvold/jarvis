import { useMemo, useState } from 'react';
import { harEndringer, linjeDiff, type DiffLinje } from '../core/linjediff';
import { parseStatusSeksjoner } from '../core/statusSeksjoner';

type Visning = 'kort' | 'endringer' | 'rå';

interface Props {
  innhold: string;
  forrige?: string;
}

/** status.md som ett kort per seksjon, med valg for linjediff mot forrige hentede versjon og råtekst. */
export function StatusKort({ innhold, forrige }: Props) {
  const [visning, setVisning] = useState<Visning>('kort');
  const seksjoner = useMemo(() => parseStatusSeksjoner(innhold), [innhold]);
  const diff = useMemo(
    () => (forrige !== undefined ? linjeDiff(forrige, innhold) : null),
    [forrige, innhold],
  );
  const endret = diff ? harEndringer(diff) : false;

  return (
    <div className="jarvis-statuskort">
      <div className="jarvis-stripe" role="tablist" aria-label="Visning av status.md">
        {(['kort', 'endringer', 'rå'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={visning === v}
            className={`jarvis-btn sm${visning === v ? ' primary' : ''}`}
            onClick={() => setVisning(v)}
          >
            {v === 'kort' ? 'Seksjoner' : v === 'endringer' ? 'Endringer' : 'Råtekst'}
          </button>
        ))}
      </div>

      {visning === 'kort' && (
        <div className="jarvis-statuskort-grid">
          {seksjoner.length === 0 && <p className="jarvis-hint">status.md er tom.</p>}
          {seksjoner.map((s, i) => (
            <section key={`${s.tittel}-${i}`} className="jarvis-statuskort-seksjon">
              <h3>{s.tittel || 'Uten overskrift'}</h3>
              {s.linjer.length === 0 ? (
                <p className="jarvis-hint">(tom)</p>
              ) : (
                <ul>
                  {s.linjer
                    .filter((l) => l.trim())
                    .map((l, k) => (
                      <li key={k}>{l.replace(/^\s*[-*]\s+/, '')}</li>
                    ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      {visning === 'endringer' &&
        (diff === null ? (
          <p className="jarvis-hint">
            Ingen tidligere versjon å sammenligne med ennå. Endringer vises neste gang filen
            endres på GitHub og du trykker «Last på nytt».
          </p>
        ) : !endret ? (
          <p className="jarvis-hint">Ingen endringer siden forrige hentede versjon.</p>
        ) : (
          <DiffVisning diff={diff} ingenEndringer="Ingen endringer siden forrige hentede versjon." />
        ))}

      {visning === 'rå' && <div className="jarvis-pre">{innhold}</div>}
    </div>
  );
}

/** Linjediff med litt kontekst rundt endringene. */
export function DiffVisning({ diff, ingenEndringer }: { diff: DiffLinje[]; ingenEndringer: string }) {
  if (!harEndringer(diff)) return <p className="jarvis-hint">{ingenEndringer}</p>;
  return (
    <div className="jarvis-pre jarvis-diff">
      {diff
        .filter((d, i) => d.type !== 'lik' || diff.slice(Math.max(0, i - 1), i + 2).some((x) => x.type !== 'lik'))
        .map((d, i) => (
          <div key={i} className={`jarvis-diff-linje ${d.type}`}>
            <span aria-hidden="true">{d.type === 'ny' ? '+' : d.type === 'fjernet' ? '−' : ' '}</span>
            {d.tekst || ' '}
          </div>
        ))}
    </div>
  );
}
