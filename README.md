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


## Automatisk kjøring (Jarvis-bro)

Uten hjelp kan en nettside ikke se hva som skjer i andre faner. Derfor følger det med et
Tampermonkey-skript, `userscript/jarvis-bro.user.js`, som gjør jobben i dine vanlige innloggede faner.
Ingen API og ingen nøkler: det bruker kontoene, minnet og prosjektene du allerede har.

**Slik virker det:** Jarvis sender prompten til skriptet. Skriptet åpner tjenesten i en ny fane i
bakgrunnen, limer inn prompten, trykker send, venter til svaret er ferdig, og sender svaret
(som markdown, med `## Kjernen` i behold) tilbake til Jarvis. Så går kjeden videre til neste steg.
Svaret vises fortløpende i kolonnen til høyre mens det skrives. Fanen lukkes når svaret er hentet.

**Installere (en gang):**
1. Installer Tampermonkey (eller Violentmonkey) i Chrome.
2. I Chrome nyere enn versjon 138 må du slå på «Tillat brukerskript» for Tampermonkey
   (chrome://extensions, Tampermonkey, Detaljer).
3. Trykk «Installer Jarvis-bro» i Jarvis, og velg Installer. Last Jarvis på nytt.
4. Logg inn på Claude, Gemini, ChatGPT og Antigravity i samme nettleser som vanlig.

Når skriptet er funnet, dukker «Kjør kjeden» opp i toppen. Hvert steg har også «Send automatisk».
Steg som tjenesten ikke støtter (feltet `bro` i `config.json` mangler) kopieres til utklippstavlen, og
kjeden venter til du har hentet svaret med «Hent svar». Feiler et steg, stopper kjeden med en melding,
og prompten er lagret så du kan fortsette manuelt.

**Gode å vite:**
- Skriptet gjør bare noe i faner som Jarvis selv har åpnet, og bare mot claude.ai,
  gemini.google.com, chatgpt.com og antigravity.google.com. Alle andre adresser avvises.
- Nettsidene endrer oppbyggingen av og til. Da må velgerne øverst i skriptet (`VELGERE`) rettes.
  Slå på feilsøking ved å sette `jarvis:debug` til true i skriptets lagring.
- Claude kan gjøre veldig lange innlimte prompter om til et vedlegg. Det fungerer, men chatten ser litt annerledes ut.
- Automatisk bruk av chat-sidene kan stride mot brukervilkårene til tjenestene. Det er opp til deg.
- Velgerne for Antigravity er gjetninger til skriptet er prøvd mot den ekte siden.
