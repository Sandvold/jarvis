# Jarvis v1 — Lokalt KI-arbeidsbord

Ren statisk React + Vite + TypeScript PWA for å styre flere KI-tjenester (Claude, Gemini, Antigravity, ChatGPT m.fl.) i egne innloggede kontoer, uten API-er, nettleserautomatisering eller passiv utklippstavle-overvåking.

## Data og lagring

Alt ligger på nett, og det er ingen mappe å velge på PC-en.

- **Config, rollemaler og `status.md`** leses direkte fra GitHub: `data/` i dette repoet (`Sandvold/jarvis`, grenen `main`). Repoet er offentlig, så skriv ikke noe privat der.
- **Endre config og maler** ved å redigere filene på GitHub (`data/config.json`, `data/prompts/*.md`). Trykk «Last på nytt» i appen for å hente siste versjon.
- **`status.md`** redigeres på GitHub via lenken «Rediger status.md på GitHub» i appen. Syntesen gir en ferdig markdown-blokk du limer inn der.
- **Kjøringer** (prompter og svar underveis) lagres i nettleseren, ikke i repoet, siden de kan inneholde hele diskusjoner. «Kopier kjøring» gir spørsmålet og alle svar som markdown til å lime inn andre steder.
- **Uten nett** brukes sist hentede versjon av config, maler og `status.md`, og appen sier fra om det.

Hvert prosjekt i `data/config.json` kan ha `repo` (`eier/navn` eller en github.com-adresse) og `repoGren`. Repoet vises som «Åpne repo», og prompten får en repo-linje. Agenter som Antigravity (`type: "lokal"`) får beskjed om å hente repoet selv.

## Antakelser og standardvalg (jf. punkt 12)

- **Størrelsesgrense i `config.json`:** Tolkes som estimert antall tokens (`Math.ceil(tegn / 4)`).
- **Arkivering ved «Kjør om herfra»:** Tidligere versjoner av prompt, svar og tenkesammenfatning lagres i nettleseren (arkiv/v<N>-steg-<M>-*) og slettes aldri.
- **PWA-oppdatering:** Bruker `registerType: 'prompt'` uten automatisk `skipWaiting`, slik at ny versjon aktiveres ved neste åpning av appen, samtidig som en diskret melding varsler om at ny versjon er klar.
- **Hurtigtast for Neste:** `Alt+N` utløser neste logiske handling, og virker kun når `document.hasFocus()` er sann.
- **ChatGPT i standardløpet:** Finnes i `data/config.json` som valgfri rolle (`uavhengig-kontroll`) med `kjorer: "av"` som standard.

## Utvikling og testing

```bash
npm install
npm test
npm run build
```
