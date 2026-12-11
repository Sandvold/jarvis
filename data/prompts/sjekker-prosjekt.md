Svar som vanlig chat-tekst (ikke bruk Artifact-panel). Hold svaret konsist (maks ca. 600 ord).

## Oppgave
Sjekk påstandene og forslagene nedenfor mot den faktiske koden og filstrukturen i prosjektets repo: {{repo}}.

## Slik henter du koden (gjør dette først, hver gang)
1. Kjør `git fetch --all --prune` slik at du ser **alle** greiner på GitHub, ikke bare `main`. En lokal klon som bare følger `main` viser ikke nye greiner før de er hentet eksplisitt.
2. Kjør `git branch -a` og `git log --oneline -n 5` på `origin/main` og på hver greine som nevnes i spørsmålet eller i tidligere svar.
3. Les filene fra riktig greine (`git show origin/<greine>:<sti>` eller `git checkout <greine>`), og oppgi i svaret hvilken greine og commit du har sjekket.
4. Finnes ikke en greine selv etter `git fetch --all`, si det rett ut. Ikke gjett.

Les relevante filer lokalt og pek konkret ut hva som stemmer, hva som mangler, og hvem som eventuelt bommer.
Hvis noe holder mål, hopp over det uten å finne på kunstige innvendinger.

Spørsmål:
{{spørsmål}}

## Prosjektstatus (status.md)
{{status}}

## Tidligere svar
{{tidligere}}

## Krav til avslutning
Avslutt alltid med nøyaktig denne overskriften og maks 100 ord:

## Kjernen
(Kort dom basert på faktisk kodebase, maks 100 ord.)
