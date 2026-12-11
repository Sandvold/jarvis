# Jarvis v1 — Lokalt KI-arbeidsbord

Ren statisk React + Vite + TypeScript PWA for å styre flere KI-tjenester (Claude, Gemini, Antigravity, ChatGPT m.fl.) i egne innloggede kontoer, uten API-er, nettleserautomatisering eller passiv utklippstavle-overvåking.

## Oppsett av datamappen

1. Kopier mappen `mal-minne/` til et sted på PC-en din, for eksempel `C:\jarvis-data`. (Repoet er offentlig, så ikke legg noe privat i `mal-minne/` her.)
2. Åpne Jarvis i Chrome eller Edge på Windows og klikk **Velg datamappe** for å peke på den mappen.
3. Legg inn dine egne tjeneste-URL-er og prosjekter i `config.json`. Hvert prosjekt kan ha `repo` (`eier/navn` eller en github.com-adresse) og `repoGren`. Repoet vises som «Åpne repo», og prompten får en repo-linje. Agenter som Antigravity (`type: "lokal"`) får beskjed om å hente repoet selv, uten lokal sti.

## Antakelser og standardvalg (jf. punkt 12)

- **Størrelsesgrense i `config.json`:** Tolkes som estimert antall tokens (`Math.ceil(tegn / 4)`).
- **Arkivering ved «Kjør om herfra»:** Tidligere versjoner av prompt, svar og tenkesammenfatning lagres i `prosjekter/<navn>/kjoringer/<dato-tid>/arkiv/v<N>-steg-<M>-*.md` og slettes aldri.
- **PWA-oppdatering:** Bruker `registerType: 'prompt'` uten automatisk `skipWaiting`, slik at ny versjon aktiveres ved neste åpning av appen, samtidig som en diskret melding varsler om at ny versjon er klar.
- **Hurtigtast for Neste:** `Alt+N` utløser neste logiske handling, og virker kun når `document.hasFocus()` er sann.
- **ChatGPT i standardløpet:** Finnes i `mal-minne/config.json` som valgfri rolle (`uavhengig-kontroll`) med `kjorer: "av"` som standard.

## Utvikling og testing

```bash
npm install
npm test
npm run build
```
