# Jarvis v1 — Lokalt KI-arbeidsbord

Ren statisk React + Vite + TypeScript PWA for å styre flere KI-tjenester (Claude, Gemini, Antigravity, ChatGPT m.fl.) i egne innloggede kontoer, uten API-er, nettleserautomatisering eller passiv utklippstavle-overvåking.

## Oppsett av datamappen

Mappen `data/` i dette repoet er datamappen: `config.json`, rollemaler i `prompts/` og én mappe per prosjekt under `prosjekter/`. Repoet er offentlig, så skriv ikke noe privat der.

1. Klon `Sandvold/jarvis` til PC-en din (for eksempel med GitHub Desktop).
2. Åpne Jarvis i Chrome eller Edge på Windows og klikk **Velg datamappe**, og velg mappen `data` i klonen.
3. Legg inn dine egne tjeneste-URL-er og prosjekter i `data/config.json`. Hvert prosjekt kan ha `repo` (`eier/navn` eller en github.com-adresse) og `repoGren`. Repoet vises som «Åpne repo», og prompten får en repo-linje. Agenter som Antigravity (`type: "lokal"`) får beskjed om å hente repoet selv, uten lokal sti.
4. Endringer i `config.json`, `prompts/` og `status.md` synkes med GitHub som vanlig. Kjøringsloggene (`prosjekter/*/kjoringer/`) ligger i `data/.gitignore` og blir lokale.

## Antakelser og standardvalg (jf. punkt 12)

- **Størrelsesgrense i `config.json`:** Tolkes som estimert antall tokens (`Math.ceil(tegn / 4)`).
- **Arkivering ved «Kjør om herfra»:** Tidligere versjoner av prompt, svar og tenkesammenfatning lagres i `prosjekter/<navn>/kjoringer/<dato-tid>/arkiv/v<N>-steg-<M>-*.md` og slettes aldri.
- **PWA-oppdatering:** Bruker `registerType: 'prompt'` uten automatisk `skipWaiting`, slik at ny versjon aktiveres ved neste åpning av appen, samtidig som en diskret melding varsler om at ny versjon er klar.
- **Hurtigtast for Neste:** `Alt+N` utløser neste logiske handling, og virker kun når `document.hasFocus()` er sann.
- **ChatGPT i standardløpet:** Finnes i `data/config.json` som valgfri rolle (`uavhengig-kontroll`) med `kjorer: "av"` som standard.

## Utvikling og testing

```bash
npm install
npm test
npm run build
```
