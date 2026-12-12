# Arbeidsregler for Jarvis

Jarvis er en statisk React 19 + TypeScript + Vite-PWA (GitHub Pages) som kjeder Claude, Gemini, Antigravity og eventuelt ChatGPT. Brukerskriptet `userscript/jarvis-bro.user.js` (Jarvis-bro) formidler mellom appen og tjenestefanene. Se `README.md` for data, lagring og antakelser.

## Før du sier eller gjør noe

1. `git fetch --all`, og oppgi hvilken gren og commit du står på.
2. Les denne filen og `README.md`.
3. Les de siste 15–20 commitene (`git log --oneline -20`). Hent mer historikk (`git fetch --depth=200`) når du skal endre noe som har vært endret mange ganger, for eksempel Jarvis-bro eller Antigravity-velgerne. Sjekk hva som allerede er forsøkt før du foreslår en ny fiks.
4. Les filene du skal endre, ikke bare rapporter om dem. Påstander fra andre KI-tjenester (Antigravity, Gemini) sjekkes mot koden før de brukes.
5. Kan du ikke se noe selv (for eksempel en Antigravity-fane), si det og be om feilmeldingen eller sidekartet i stedet for å gjette velgere.

## Kommandoer

```bash
npm ci        # eller npm install
npm test      # Vitest
npm run lint  # oxlint (19 kjente React Compiler-advarsler i App.tsx er greit)
npm run build # tsc -b && vite build
```

Kjør test, lint og bygg før hver push til `main`. Kjør også `node --check userscript/jarvis-bro.user.js` ved endringer i brukerskriptet.

## Brukerskriptet (Jarvis-bro)

- Bump versjonen på begge steder (`// @version` og `const VERSJON`) og i feilmeldingen som nevner versjonen, ved hver endring. Tampermonkey oppdaterer bare når versjonen øker.
- Velgerne per tjeneste ligger samlet i `VELGERE`. Antigravity-velgerne er gjetninger til siden er kartlagt: bruk «Sidekart»-teksten i feilmeldingen.
- Faner lukkes via håndtaket fra `GM_openInTab` (fra Jarvis-siden), ikke bare med `window.close()`.

## Annet

- Repoet er offentlig: ingenting privat i `data/`.
- Tekst i appen og commit-meldinger skrives på norsk.
- `status.md` og `data/config.json` leses fra `main` på GitHub, så endringer der virker uten nytt bygg.
