// ==UserScript==
// @name         Jarvis-bro
// @namespace    https://sandvold.github.io/jarvis/
// @version      1.0.10
// @description  Lar Jarvis (sandvold.github.io/jarvis) sende prompter til Claude, Gemini, ChatGPT og Antigravity i dine vanlige innloggede faner, vente på svaret og hente det tilbake. Ingen API, ingen nøkler.
// @match        https://sandvold.github.io/jarvis/*
// @match        https://claude.ai/*
// @match        https://gemini.google.com/*
// @match        https://chatgpt.com/*
// @match        https://antigravity.google.com/*
// @match        https://antigravity.static.usercontent.goog/*
// @run-at       document-start
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_openInTab
// @downloadURL  https://raw.githubusercontent.com/Sandvold/jarvis/main/userscript/jarvis-bro.user.js
// @updateURL    https://raw.githubusercontent.com/Sandvold/jarvis/main/userscript/jarvis-bro.user.js
// ==/UserScript==

(function () {
  'use strict';

  const VERSJON = '1.0.10';

  /** Hvilke nettsteder hver tjeneste hører til. Jarvis får aldri åpne andre adresser. */
  const TILLATTE = {
    claude: 'claude.ai',
    gemini: 'gemini.google.com',
    chatgpt: 'chatgpt.com',
    antigravity: 'antigravity.google.com',
  };

  /** Tjenester som åpnes i forgrunnen, fordi siden ikke tegner seg ordentlig i en bakgrunnsfane. */
  const FORGRUNN = { antigravity: true };
  /** Antigravity legger selve appen i en iframe på dette domenet. */
  const RAMMEVERT = 'antigravity.static.usercontent.goog';

  const INNSTILLINGER = {
    /** Lukk fanen automatisk når svaret er hentet (chatten ligger fortsatt i kontoen din). */
    lukkFaneEtterSvar: true,
    /** Lengste ventetid på ett svar. */
    svarTimeoutMs: 20 * 60 * 1000,
    /** Svaret regnes som ferdig når teksten ikke har endret seg på så lenge (og det ikke er en stoppknapp). */
    stabilMs: 2500,
    /** Brukes når vi ikke finner noen stoppknapp i det hele tatt. */
    stabilUtenStoppMs: 9000,
  };

  /**
   * Velgere per tjeneste. Nettsidene endrer oppbyggingen av og til; da er det bare her det må rettes.
   * Hver liste prøves i rekkefølge, og første treff brukes.
   */
  const VELGERE = {
    claude: {
      input: [
        'div[contenteditable="true"][role="textbox"]',
        '.ProseMirror[contenteditable="true"]',
        '[data-testid="chat-input"]',
      ],
      send: [
        'button[aria-label="Send message"]',
        'button[aria-label="Send Message"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="Send"i]',
      ],
      stopp: ['button[aria-label="Stop response"]', 'button[aria-label*="Stop"]'],
      svar: ['.font-claude-response', '.font-claude-message', '[data-is-streaming]'],
      renskVerktoy: true,
      pagar: (el) => {
        const h = el.closest('[data-is-streaming]') || el.querySelector('[data-is-streaming]');
        return h ? h.getAttribute('data-is-streaming') === 'true' : false;
      },
    },
    gemini: {
      input: [
        'rich-textarea div.ql-editor[contenteditable="true"]',
        'div.ql-editor[contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]',
      ],
      send: [
        'button.send-button',
        'button[aria-label*="Send"]',
        'button[aria-label*="Send melding"]',
        'button[mattooltip*="Send"]',
      ],
      stopp: ['button.stop', 'button[aria-label*="Stop"]', 'button[aria-label*="Stopp"]'],
      svar: ['message-content .markdown', 'message-content', '.model-response-text'],
    },
    chatgpt: {
      input: ['#prompt-textarea', 'div#prompt-textarea[contenteditable="true"]', 'textarea'],
      send: ['button[data-testid="send-button"]', 'button[aria-label*="Send"]'],
      stopp: ['button[data-testid="stop-button"]', 'button[aria-label*="Stop"]'],
      svar: ['[data-message-author-role="assistant"] .markdown', '[data-message-author-role="assistant"]'],
    },
    // Antigravity på nett: velgerne er gjetninger til vi har sett siden. Reservefinnerne under tar resten.
    antigravity: {
      input: [
        '[data-placeholder*="Ask anything"i]',
        '[aria-label*="Ask anything"i]',
        '[placeholder*="Ask anything"i]',
        'div[contenteditable="true"][role="textbox"]',
        'textarea',
        'div[contenteditable="true"]',
      ],
      send: [
        'button[aria-label*="Send"i]',
        'button[aria-label*="Submit"i]',
        'button[type="submit"]',
      ],
      stopp: ['button[aria-label*="Stop"i]', 'button[aria-label*="Cancel"i]'],
      // Svaret finnes ved å se hva som står etter prompt-boblen, siden klassenavnene ikke er kjent
      etterPrompt: true,
      // Hvis det ikke finnes noe skrivefelt (startsiden), trykkes en knapp med denne teksten først
      nyChatTekst: /new conversation|ny samtale|new chat|ny chat/i,
      svar: [
        '[data-message-author-role="assistant"]',
        '[data-role="assistant"]',
        '[class*="assistant"i]',
        '[class*="response"i]',
        'message-content',
      ],
    },
  };

  const host = location.hostname;
  const feilsok = (() => {
    try {
      return GM_getValue('jarvis:debug', false);
    } catch {
      return false;
    }
  })();
  const logg = (...a) => {
    if (feilsok) console.log('[Jarvis-bro]', ...a);
  };

  if (host === 'sandvold.github.io') {
    jarvisSide();
  } else if (host === RAMMEVERT) {
    // Antigravity-appen ligger i en iframe på et eget domene: kjør bare inne i selve rammen.
    if (window.top !== window) tjenesteSide('antigravity', true);
  } else {
    const id = Object.keys(TILLATTE).find((k) => TILLATTE[k] === host);
    if (id) tjenesteSide(id, false);
  }

  // ---------------------------------------------------------------------------------------------
  // Siden til Jarvis: formidler mellom appen og de andre fanene
  // ---------------------------------------------------------------------------------------------
  function jarvisSide() {
    if (!location.pathname.startsWith('/jarvis')) return;

    // Synlig tegn i selve siden (DOM deles mellom skriptet og siden), slik at appen kan se at skriptet kjører
    const merk = () => {
      if (document.documentElement) document.documentElement.setAttribute('data-jarvis-bro', VERSJON);
    };
    merk();
    document.addEventListener('DOMContentLoaded', merk, { once: true });

    const tilApp = (data) =>
      window.postMessage(Object.assign({ jarvis: true, fra: 'bro' }, data), location.origin);

    window.addEventListener('message', (e) => {
      // Ikke sammenlign e.source med window: i Tampermonkeys sandkasse er window en stand-in, og det ville forkastet alt.
      if (e.origin !== location.origin) return;
      const d = e.data;
      if (!d || d.jarvis !== true || d.fra !== 'app') return;
      if (d.type === 'ping') tilApp({ type: 'hello', versjon: VERSJON, tjenester: Object.keys(TILLATTE) });
      else if (d.type === 'oppdrag') startOppdrag(d);
      else if (d.type === 'avbryt' && typeof d.id === 'string') {
        GM_setValue('jarvis:avbryt:' + d.id, Date.now());
      }
    });
    tilApp({ type: 'hello', versjon: VERSJON, tjenester: Object.keys(TILLATTE) });

    function startOppdrag(d) {
      const id = d.id;
      if (typeof id !== 'string' || !/^[\w-]{4,64}$/.test(id)) return;
      const tjeneste = d.tjeneste;
      if (!Object.prototype.hasOwnProperty.call(TILLATTE, tjeneste)) {
        tilApp({ type: 'status', id, tilstand: 'feil', melding: 'Ukjent tjeneste: ' + tjeneste });
        return;
      }
      if (typeof d.prompt !== 'string' || d.prompt.length === 0 || d.prompt.length > 500000) {
        tilApp({ type: 'status', id, tilstand: 'feil', melding: 'Tom eller for lang prompt.' });
        return;
      }

      let url;
      try {
        url = new URL(typeof d.url === 'string' ? d.url : '');
        if (url.protocol !== 'https:' || url.hostname !== TILLATTE[tjeneste]) throw new Error('feil vert');
      } catch {
        url = new URL('https://' + TILLATTE[tjeneste] + '/');
      }
      url.hash = 'jarvis=' + id;

      GM_setValue('jarvis:oppdrag:' + id, {
        id,
        tjeneste,
        prompt: d.prompt,
        opprettet: Date.now(),
      });
      GM_deleteValue('jarvis:avbryt:' + id);

      const nokkel = 'jarvis:status:' + id;
      let lytter = null;
      const rydd = () => {
        if (lytter !== null) GM_removeValueChangeListener(lytter);
        setTimeout(() => {
          GM_deleteValue(nokkel);
          GM_deleteValue('jarvis:oppdrag:' + id);
          GM_deleteValue('jarvis:avbryt:' + id);
          GM_deleteValue('jarvis:tatt:' + id);
        }, 5000);
      };
      lytter = GM_addValueChangeListener(nokkel, (_navn, _gammel, ny) => {
        if (!ny) return;
        tilApp(Object.assign({ type: 'status', id }, ny));
        if (ny.tilstand === 'ferdig' || ny.tilstand === 'feil') rydd();
        // window.close() i selve fanen blokkeres ofte (og virker aldri i Antigravity-iframen). Lukk via fanehåndtaket.
        if (ny.tilstand === 'ferdig' && INNSTILLINGER.lukkFaneEtterSvar) {
          setTimeout(() => {
            try {
              if (fane && typeof fane.close === 'function') fane.close();
            } catch (e) {
              logg('kunne ikke lukke fanen', e);
            }
          }, 3000);
        }
      });

      const fane = GM_openInTab(url.toString(), { active: Boolean(FORGRUNN[tjeneste]), insert: true, setParent: true });
      tilApp({ type: 'status', id, tilstand: 'apner_fane' });
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Siden til en tjeneste: skriv inn, send, vent, hent svaret
  // ---------------------------------------------------------------------------------------------
  function tjenesteSide(tjenesteId, iRamme) {
    let OPPDRAG_ID;
    let ventPaaRamme = false;
    if (iRamme) {
      // Inne i iframen finnes ikke #jarvis=… i adressen. Oppdraget hentes fra toppsiden via lagringen.
      const r = GM_getValue('jarvis:ramme:' + tjenesteId);
      if (!r || Date.now() - r.t > 5 * 60 * 1000 || !GM_getValue('jarvis:oppdrag:' + r.id)) return;
      if (GM_getValue('jarvis:tatt:' + r.id)) return;
      GM_setValue('jarvis:tatt:' + r.id, Date.now());
      OPPDRAG_ID = r.id;
    } else {
      // Må leses med én gang, før nettsidens egen ruter rekker å skrive om adressen.
      const treff = location.hash.match(/jarvis=([\w-]+)/);
      if (!treff) return; // Vanlig bruk av siden: gjør ingenting.
      OPPDRAG_ID = treff[1];
      if (tjenesteId === 'antigravity') {
        GM_setValue('jarvis:ramme:antigravity', { id: OPPDRAG_ID, t: Date.now() });
        ventPaaRamme = true;
      }
    }
    const MANGLER_FELT = 'Fant ikke skrivefeltet. Er du logget inn, og har siden lastet ferdig?';

    const start = () => {
      kjor().catch((e) => logg('uventet feil', e));
    };
    const startNar = (f) => {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f, { once: true });
      else f();
    };
    if (ventPaaRamme) {
      // Toppsiden gjør ingenting hvis appen ligger i iframen. Finnes ingen slik iframe, kjøres den som vanlig.
      startNar(async () => {
        const harRamme = await vent(
          () => document.querySelector('iframe[src*="' + RAMMEVERT + '"]'),
          8000,
          null,
        );
        if (!harRamme) {
          start();
          return;
        }
        await pause(30000);
        if (!GM_getValue('jarvis:tatt:' + OPPDRAG_ID)) {
          GM_setValue('jarvis:status:' + OPPDRAG_ID, {
            tilstand: 'feil',
            t: Date.now(),
            melding: 'Skriptet kjørte ikke inne i Antigravity-iframen (' + RAMMEVERT + '). Er skriptet oppdatert til 1.0.10?',
          });
        }
      });
    } else {
      startNar(start);
    }

    async function kjor() {
      const oppdrag = GM_getValue('jarvis:oppdrag:' + OPPDRAG_ID);
      if (!oppdrag || oppdrag.tjeneste !== tjenesteId) return;
      const S = VELGERE[tjenesteId];
      const nokkel = 'jarvis:status:' + OPPDRAG_ID;
      const rapport = (tilstand, ekstra) =>
        GM_setValue(nokkel, Object.assign({ tilstand, t: Date.now() }, ekstra || {}));
      const avbrutt = () => Boolean(GM_getValue('jarvis:avbryt:' + OPPDRAG_ID));

      try {
        rapport('fane_apnet');
        let felt = await vent(() => finnInput(S), S.nyChatTekst ? 6000 : 60000, S.nyChatTekst ? null : MANGLER_FELT);
        if (!felt && S.nyChatTekst) {
          const ny = Array.from(dyp('button, a, [role="button"]')).find(
            (e) => synlig(e) && S.nyChatTekst.test((e.textContent || '') + ' ' + (e.getAttribute('aria-label') || '')),
          );
          if (ny) {
            ny.click();
            await pause(1500);
          }
          felt = await vent(() => finnInput(S), 60000, MANGLER_FELT);
        }
        await ventStabilt(S); // skrivefeltet finnes, er uendret en stund, og siden er ferdig lastet

        const ctx = lagKontekst(S, oppdrag.prompt);
        rapport('skriver_inn');
        const skrevetI = await settInnTekst(S, oppdrag.prompt);
        const knapp = await vent(() => finnAktivSendeknapp(S), 10000, null);
        if (knapp) knapp.click();
        else trykkEnter(skrevetI);
        rapport('sendt');

        // Vent til tjenesten har begynt å svare
        await vent(
          () => finnStopp(S) || svarKandidater(S, ctx, skrevetI).length > 0,
          90000,
          'Tjenesten begynte aldri å svare.',
        );

        let sistTekst = '';
        let sistNokkel = '';
        let sistEndret = Date.now();
        let sistRapport = 0;
        let sattStopp = false;
        const frist = Date.now() + INNSTILLINGER.svarTimeoutMs;

        for (;;) {
          if (avbrutt()) {
            const stopp = finnStopp(S);
            if (stopp) stopp.click();
            throw new Error('Avbrutt fra Jarvis.');
          }
          if (Date.now() > frist) throw new Error('Svaret tok for lang tid.');

          const kandidater = svarKandidater(S, ctx, skrevetI);
          const el = kandidater[kandidater.length - 1] || null;
          const rå = el ? htmlTilMarkdown(el) : '';
          const tekst = S.etterPrompt ? renskUI(rå) : S.renskVerktoy ? renskVerktoylogg(rå) : rå;
          const endringsNokkel = S.etterPrompt && el ? normalisert(el.textContent) : tekst;
          const stopper = Boolean(finnStopp(S));
          if (stopper) sattStopp = true;
          const pagar = stopper || (S.pagar && el ? S.pagar(el) : false);

          if (endringsNokkel !== sistNokkel) {
            sistNokkel = endringsNokkel;
            sistEndret = Date.now();
          }
          sistTekst = tekst;
          if (tekst && Date.now() - sistRapport > 1000) {
            sistRapport = Date.now();
            rapport('svarer', { tegn: tekst.length, delvis: tekst });
          }

          const stabilMs = sattStopp || S.pagar ? INNSTILLINGER.stabilMs : INNSTILLINGER.stabilUtenStoppMs;
          if (!pagar && tekst && Date.now() - sistEndret >= stabilMs) break;
          await pause(500);
        }

        rapport('ferdig', { tekst: sistTekst, tegn: sistTekst.length });
        if (INNSTILLINGER.lukkFaneEtterSvar) setTimeout(() => window.close(), 2500);
      } catch (e) {
        logg('feil', e);
        const melding = String((e && e.message) || e);
        rapport('feil', { melding: melding.startsWith('Avbrutt') ? melding : melding + kartlegg() });
      }
    }

    // Kort beskrivelse av hva som finnes på siden. Legges ved feilmeldinger, så velgerne kan rettes uten gjetting.
    function kartlegg() {
      try {
        const kort = (el) => {
          const r = [el.tagName.toLowerCase()];
          ['role', 'aria-label', 'placeholder', 'data-testid', 'type'].forEach((a) => {
            const v = el.getAttribute(a);
            if (v) r.push(a + '="' + v.slice(0, 40) + '"');
          });
          const c = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || '')
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 3)
            .join('.');
          if (c) r.push('.' + c);
          const t = (el.textContent || '').trim().slice(0, 20);
          if (t && el.tagName === 'BUTTON') r.push('"' + t + '"');
          return r.join(' ');
        };
        const felt = Array.from(
          dyp('textarea, [contenteditable="true"], [contenteditable=""], input[type="text"]'),
        )
          .filter(synlig)
          .slice(0, 4)
          .map(kort);
        const knapper = Array.from(dyp('button, [role="button"]'))
          .filter(synlig)
          .map(kort)
          .slice(-10);
        const diag = ' skjult=' + document.hidden + ' skygger=' + (roter().length - 1) + ' iframes=' + JSON.stringify(Array.from(document.querySelectorAll('iframe')).map((f) => (f.src || f.getAttribute('src') || '(uten src)').slice(0, 120))) + ' ramme=' + (window.top === window ? 'topp' : 'iframe') + ' tekst=' + (document.body ? document.body.innerText.length : 0);
        return ' [Sidekart ' + location.pathname + diag + ' felt=' + JSON.stringify(felt) + ' knapper=' + JSON.stringify(knapper) + ']';
      } catch {
        return '';
      }
    }

    // ---- finne ting på siden ----
    // Mange nettapper legger innholdet i «skygge-DOM». Vanlige søk ser ikke dit, så vi går gjennom alle åpne skyggerøtter.
    var skyggeCache = null; // var, så den finnes (som null) selv om start() kjører før denne linjen
    function roter() {
      if (skyggeCache && Date.now() - skyggeCache.t < 1000) return skyggeCache.roter;
      const ut = [document];
      for (let i = 0; i < ut.length; i += 1) {
        ut[i].querySelectorAll('*').forEach((e) => {
          if (e.shadowRoot) ut.push(e.shadowRoot);
        });
      }
      skyggeCache = { t: Date.now(), roter: ut };
      return ut;
    }

    function dyp(velger) {
      const ut = [];
      for (const r of roter()) {
        try {
          r.querySelectorAll(velger).forEach((e) => ut.push(e));
        } catch {
          return ut; // ugyldig velger
        }
      }
      return ut;
    }

    function synlig(el) {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return (r.width > 0 && r.height > 0) || el.offsetParent !== null;
    }

    function forste(velgere, filter) {
      for (const v of velgere) {
        let liste;
        try {
          liste = Array.from(dyp(v));
        } catch {
          continue; // ugyldig velger i denne nettleseren
        }
        const funnet = liste.find((el) => synlig(el) && (!filter || filter(el)));
        if (funnet) return funnet;
      }
      return null;
    }

    function finnInput(S) {
      const direkte = forste(S.input);
      if (direkte) return direkte;
      // Reserve: det største synlige skrivefeltet på siden
      const kandidater = Array.from(
        dyp('textarea, [contenteditable="true"], [contenteditable=""]'),
      ).filter(synlig);
      kandidater.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width);
      return kandidater[0] || null;
    }

    function erAktiv(knapp) {
      return !knapp.disabled && knapp.getAttribute('aria-disabled') !== 'true';
    }

    function finnAktivSendeknapp(S) {
      return forste(S.send, erAktiv);
    }

    function finnStopp(S) {
      return forste(S.stopp);
    }

    /**
     * Finner elementer som kan være svaret. Brukermeldingen din vises ofte med samme klasser som svaret,
     * og lange prompter vises som forhåndsvisning. Derfor godtas bare elementer som
     * 1) ikke fantes før vi sendte, 2) ikke inneholder starten av prompten vår, og 3) ikke inneholder skrivefeltet.
     */
    function lagKontekst(S, prompt) {
      const n = normalisert(prompt);
      const baseline = new Set();
      for (const v of S.svar) {
        try {
          dyp(v).forEach((el) => baseline.add(el));
        } catch {
          // hopp over ugyldig velger
        }
      }
      return { snutter: [n.slice(0, 60), n.slice(150, 210)].filter((x) => x.length >= 30), baseline, hale: n.slice(-50) };
    }

    // Finner prompt-boblen (det innerste elementet som inneholder slutten av prompten), og samler alt som kommer etter den
    // oppover i treet, helt til skrivefeltet. Gir én kopi som kan gjøres om til markdown. Ingen klassenavn trengs.
    function etterPrompt(ctx, felt) {
      const f = felt && felt.isConnected ? felt : finnInput({ input: [] });
      const alle = dyp('body *').filter(
        (el) => el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE' && !(f && (f === el || f.contains(el) || el.contains(f))),
      );
      // Slutten av prompten først; er boblen avkortet, prøves starten (første treff, siden svaret kan sitere den)
      const forsok = [
        { merke: ctx.hale, siste: true },
        { merke: ctx.snutter[0], siste: false },
      ];
      let boble = null;
      for (const { merke, siste } of forsok) {
        if (!merke || merke.length < 20) continue;
        const treff = alle.filter((el) => {
          if (!normalisert(el.textContent).includes(merke)) return false;
          return !Array.from(el.children).some((b) => normalisert(b.textContent).includes(merke));
        });
        if (treff.length) {
          boble = siste ? treff[treff.length - 1] : treff[0];
          break;
        }
      }
      if (!boble) return [];
      const ut = document.createElement('div');
      let noed = boble;
      let stopp = false;
      while (noed && noed !== document.body && !stopp) {
        for (let s2 = noed.nextElementSibling; s2; s2 = s2.nextElementSibling) {
          if (f && (s2 === f || s2.contains(f))) {
            stopp = true;
            break;
          }
          ut.appendChild(s2.cloneNode(true));
        }
        noed = noed.parentElement;
      }
      return normalisert(ut.textContent) ? [ut] : [];
    }
    // Fjerner grensesnitt-støy som ikke er en del av svaret
    function renskUI(tekst) {
      const STOY = /^(worked for .*|working.*|thought for .*|just now|\d+\s*(s|sec|secs|m|min|mins|h|hr)\s*ago|show (more|less)|copy|ask anything.*|good response|bad response|retry)$/i;
      return tekst
        .split('\n')
        .filter((l) => !STOY.test(l.replace(/[*_`>\s]+/g, ' ').trim()))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    function lignerPrompten(el, ctx) {
      const t = normalisert(el.textContent || '');
      return ctx.snutter.some((snutt) => t.includes(snutt));
    }

    function svarKandidater(S, ctx, felt) {
      if (S.etterPrompt) {
        const r = etterPrompt(ctx, felt);
        if (r.length) return r;
        // Ingen boble funnet: prøv velgerne under som reserve
      }
      for (const v of S.svar) {
        let liste = [];
        try {
          liste = Array.from(dyp(v));
        } catch {
          continue;
        }
        const ok = liste.filter(
          (el) =>
            !ctx.baseline.has(el) &&
            !lignerPrompten(el, ctx) &&
            !(felt && felt.isConnected && el.contains(felt)),
        );
        if (ok.length) return ok;
      }
      return [];
    }

    // ---- skrive inn ----
    function normalisert(t) {
      return (t || '').replace(/\s+/g, '');
    }

    function feltTekst(felt) {
      return felt.tagName === 'TEXTAREA' || felt.tagName === 'INPUT' ? felt.value : felt.innerText || felt.textContent || '';
    }

    function tomFelt(felt) {
      felt.focus();
      if (felt.tagName === 'TEXTAREA' || felt.tagName === 'INPUT') {
        setVerdi(felt, '');
        return;
      }
      try {
        document.execCommand('selectAll');
        document.execCommand('delete');
      } catch {
        // ignorer
      }
    }

    function setVerdi(felt, tekst) {
      const proto = felt.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(felt, tekst);
      felt.dispatchEvent(new Event('input', { bubbles: true }));
      felt.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function prov(felt, tekst, metode) {
      felt.focus();
      if (felt.tagName === 'TEXTAREA' || felt.tagName === 'INPUT') {
        setVerdi(felt, tekst);
        return;
      }
      if (metode === 'lim') {
        const dt = new DataTransfer();
        dt.setData('text/plain', tekst);
        felt.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      } else {
        document.execCommand('insertText', false, tekst);
      }
    }

    /**
     * Setter inn prompten og kontrollerer at den faktisk havnet i feltet. Nettsider bytter noen ganger ut
     * skrivefeltet mens de setter seg, så vi henter feltet på nytt og prøver flere ganger.
     * Claude kan gjøre en lang tekst om til et vedlegg; da er feltet tomt, men Send-knappen blir aktiv.
     */
    async function settInnTekst(S, tekst) {
      const behov = Math.min(40, Math.floor(normalisert(tekst).length * 0.3));
      const metoder = ['lim', 'sett', 'lim', 'sett', 'lim'];
      for (let forsok = 0; forsok < metoder.length; forsok += 1) {
        const felt = finnInput(S);
        if (!felt) {
          await pause(1000);
          continue;
        }
        const knappFor = Boolean(finnAktivSendeknapp(S));
        if (forsok > 0) tomFelt(felt);
        if (forsok >= 2) felt.click();
        prov(felt, tekst, metoder[forsok]);
        await pause(700);
        const nyttFelt = felt.isConnected ? felt : finnInput(S);
        const harTekst = nyttFelt && normalisert(feltTekst(nyttFelt)).length >= behov;
        const knappNaa = Boolean(finnAktivSendeknapp(S));
        if (harTekst || (knappNaa && !knappFor)) return nyttFelt || felt;
        logg('innliming mislyktes, forsøk', forsok + 1);
      }
      throw new Error('Fikk ikke limt prompten inn i skrivefeltet. Prøv å åpne fanen og se om siden er klar.');
    }

    async function ventStabilt(S) {
      let sist = null;
      let siden = 0;
      const slutt = Date.now() + 30000;
      while (Date.now() < slutt) {
        const f = finnInput(S);
        if (f && f === sist && f.isConnected) {
          if (Date.now() - siden >= 1500 && document.readyState === 'complete') return f;
        } else {
          sist = f;
          siden = Date.now();
        }
        await pause(250);
      }
      return sist;
    }

    function trykkEnter(felt) {
      for (const type of ['keydown', 'keypress', 'keyup']) {
        felt.dispatchEvent(
          new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }),
        );
      }
    }

    // ---- små hjelpere ----
    function pause(ms) {
      return new Promise((r) => setTimeout(r, ms));
    }

    async function vent(fn, timeoutMs, feilmelding) {
      const slutt = Date.now() + timeoutMs;
      for (;;) {
        const v = fn();
        if (v) return v;
        if (Date.now() > slutt) {
          if (feilmelding === null) return null;
          throw new Error(feilmelding);
        }
        await pause(300);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // HTML til markdown, slik at «## Kjernen» og lister overlever
  // ---------------------------------------------------------------------------------------------
  // Claude kan ha med rå verktøylinjer øverst («Used Add repo», «Added task …»). Fjernes bare som en sammenhengende
  // blokk helt i toppen, og bare når det er minst to slike linjer, så vanlige svar ikke berøres.
  function renskVerktoylogg(tekst) {
    const VERKTOY = /^(used|added|ran|read|searched|fetched|created|edited|loaded|called|wrote|updated|listed|opened|checked|looked up)\b.{0,90}$/i;
    const linjer = tekst.split('\n');
    let i = 0;
    let antall = 0;
    while (i < linjer.length) {
      const l = linjer[i].trim().replace(/(…|\.{3})$/, '');
      if (l === '') {
        i += 1;
      } else if (VERKTOY.test(l) && !/[.!?:]$/.test(l)) {
        antall += 1;
        i += 1;
      } else {
        break;
      }
    }
    return antall >= 2 ? linjer.slice(i).join('\n').replace(/^\s+/, '') : tekst;
  }

  function htmlTilMarkdown(rot) {
    const SKJUL = new Set(['SCRIPT', 'STYLE', 'BUTTON', 'SVG', 'NAV', 'NOSCRIPT', 'TEXTAREA', 'INPUT']);

    function erSkjult(el) {
      return SKJUL.has(el.tagName.toUpperCase()) || el.getAttribute('aria-hidden') === 'true' || el.hidden;
    }

    function barn(el, ctx) {
      let ut = '';
      el.childNodes.forEach((n) => {
        ut += node(n, ctx);
      });
      return ut;
    }

    function inline(el, ctx) {
      return barn(el, ctx).replace(/\s*\n\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
    }

    function liste(el, ctx, nummerert) {
      let i = 0;
      const rader = [];
      Array.from(el.children).forEach((li) => {
        if (li.tagName.toUpperCase() !== 'LI') return;
        i += 1;
        const merke = nummerert ? i + '. ' : '- ';
        const innhold = barn(li, ctx).trim().replace(/\n{2,}/g, '\n');
        const [forsteLinje, ...rest] = innhold.split('\n');
        const innrykk = ' '.repeat(merke.length);
        rader.push(merke + forsteLinje + rest.map((l) => '\n' + innrykk + l).join(''));
      });
      return '\n\n' + rader.join('\n') + '\n\n';
    }

    function tabell(el, ctx) {
      const rader = Array.from(el.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.children).map((c) => inline(c, ctx).replace(/\|/g, '\\|')),
      );
      if (rader.length === 0) return '';
      const bredde = Math.max(...rader.map((r) => r.length));
      const fyll = (r) => '| ' + r.concat(Array(bredde - r.length).fill('')).join(' | ') + ' |';
      const linjer = [fyll(rader[0]), '|' + Array(bredde).fill(' --- ').join('|') + '|'];
      rader.slice(1).forEach((r) => linjer.push(fyll(r)));
      return '\n\n' + linjer.join('\n') + '\n\n';
    }

    function node(n, ctx) {
      if (n.nodeType === 3) {
        return ctx.pre ? n.textContent : n.textContent.replace(/\s+/g, ' ');
      }
      if (n.nodeType !== 1) return '';
      const el = n;
      if (erSkjult(el)) return '';
      const tag = el.tagName.toLowerCase();
      switch (tag) {
        case 'h1':
        case 'h2':
        case 'h3':
        case 'h4':
        case 'h5':
        case 'h6':
          return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + inline(el, ctx) + '\n\n';
        case 'p':
          return '\n\n' + barn(el, ctx).trim() + '\n\n';
        case 'br':
          return '\n';
        case 'hr':
          return '\n\n---\n\n';
        case 'strong':
        case 'b': {
          const t = barn(el, ctx).trim();
          return t ? '**' + t + '**' : '';
        }
        case 'em':
        case 'i': {
          const t = barn(el, ctx).trim();
          return t ? '*' + t + '*' : '';
        }
        case 'code':
          return ctx.pre ? el.textContent : '`' + el.textContent + '`';
        case 'pre': {
          const kode = el.querySelector('code');
          const tekst = (kode || el).textContent.replace(/\n$/, '');
          const sprak = kode ? (kode.className.match(/language-([\w+-]+)/) || [])[1] || '' : '';
          return '\n\n```' + sprak + '\n' + tekst + '\n```\n\n';
        }
        case 'a': {
          const t = inline(el, ctx);
          const href = el.getAttribute('href');
          return href && /^https?:/.test(href) && t ? '[' + t + '](' + href + ')' : t;
        }
        case 'ul':
          return liste(el, ctx, false);
        case 'ol':
          return liste(el, ctx, true);
        case 'table':
          return tabell(el, ctx);
        case 'blockquote':
          return (
            '\n\n' +
            barn(el, ctx)
              .trim()
              .split('\n')
              .map((l) => '> ' + l)
              .join('\n') +
            '\n\n'
          );
        case 'div':
        case 'section':
        case 'article':
        case 'li':
          return '\n' + barn(el, ctx) + '\n';
        default:
          return barn(el, ctx);
      }
    }

    return node(rot, {})
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // Gjør funksjonen tilgjengelig for test (påvirker ikke vanlig bruk)
  try {
    Object.defineProperty(window, '__jarvisBroTest', {
      value: { htmlTilMarkdown, renskVerktoylogg, VERSJON },
      enumerable: false,
    });
  } catch {
    // ignorer
  }
})();
