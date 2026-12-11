// ==UserScript==
// @name         Jarvis-bro
// @namespace    https://sandvold.github.io/jarvis/
// @version      1.0.1
// @description  Lar Jarvis (sandvold.github.io/jarvis) sende prompter til Claude, Gemini, ChatGPT og Antigravity i dine vanlige innloggede faner, vente på svaret og hente det tilbake. Ingen API, ingen nøkler.
// @match        https://sandvold.github.io/jarvis/*
// @match        https://claude.ai/*
// @match        https://gemini.google.com/*
// @match        https://chatgpt.com/*
// @match        https://antigravity.google.com/*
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

  const VERSJON = '1.0.1';

  /** Hvilke nettsteder hver tjeneste hører til. Jarvis får aldri åpne andre adresser. */
  const TILLATTE = {
    claude: 'claude.ai',
    gemini: 'gemini.google.com',
    chatgpt: 'chatgpt.com',
    antigravity: 'antigravity.google.com',
  };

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
  } else {
    const id = Object.keys(TILLATTE).find((k) => TILLATTE[k] === host);
    if (id) tjenesteSide(id);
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
        }, 5000);
      };
      lytter = GM_addValueChangeListener(nokkel, (_navn, _gammel, ny) => {
        if (!ny) return;
        tilApp(Object.assign({ type: 'status', id }, ny));
        if (ny.tilstand === 'ferdig' || ny.tilstand === 'feil') rydd();
      });

      GM_openInTab(url.toString(), { active: false, insert: true, setParent: true });
      tilApp({ type: 'status', id, tilstand: 'apner_fane' });
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Siden til en tjeneste: skriv inn, send, vent, hent svaret
  // ---------------------------------------------------------------------------------------------
  function tjenesteSide(tjenesteId) {
    // Må leses med én gang, før nettsidens egen ruter rekker å skrive om adressen.
    const treff = location.hash.match(/jarvis=([\w-]+)/);
    if (!treff) return; // Vanlig bruk av siden: gjør ingenting.
    const OPPDRAG_ID = treff[1];
    const MANGLER_FELT = 'Fant ikke skrivefeltet. Er du logget inn, og har siden lastet ferdig?';

    const start = () => {
      kjor().catch((e) => logg('uventet feil', e));
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();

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
          const ny = Array.from(document.querySelectorAll('button, a, [role="button"]')).find(
            (e) => synlig(e) && S.nyChatTekst.test((e.textContent || '') + ' ' + (e.getAttribute('aria-label') || '')),
          );
          if (ny) {
            ny.click();
            await pause(1500);
          }
          felt = await vent(() => finnInput(S), 60000, MANGLER_FELT);
        }
        await pause(800); // la siden bli ferdig satt opp

        const antallFor = finnSvarElementer(S).length;
        rapport('skriver_inn');
        await settInnTekst(felt, oppdrag.prompt, S);
        const knapp = await vent(() => finnAktivSendeknapp(S), 10000, null);
        if (knapp) knapp.click();
        else trykkEnter(felt);
        rapport('sendt');

        // Vent til tjenesten har begynt å svare
        await vent(
          () => finnStopp(S) || finnSvarElementer(S).length > antallFor,
          90000,
          'Tjenesten begynte aldri å svare.',
        );

        let sistTekst = '';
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

          const el = sisteSvar(S, antallFor);
          const tekst = el ? htmlTilMarkdown(el) : '';
          const stopper = Boolean(finnStopp(S));
          if (stopper) sattStopp = true;
          const pagar = stopper || (S.pagar && el ? S.pagar(el) : false);

          if (tekst !== sistTekst) {
            sistTekst = tekst;
            sistEndret = Date.now();
          }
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
        rapport('feil', { melding: String((e && e.message) || e) });
      }
    }

    // ---- finne ting på siden ----
    function synlig(el) {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return (r.width > 0 && r.height > 0) || el.offsetParent !== null;
    }

    function forste(velgere, filter) {
      for (const v of velgere) {
        let liste;
        try {
          liste = Array.from(document.querySelectorAll(v));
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
        document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""]'),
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

    function finnSvarElementer(S) {
      for (const v of S.svar) {
        try {
          const liste = Array.from(document.querySelectorAll(v));
          if (liste.length) return liste;
        } catch {
          // hopp over
        }
      }
      return [];
    }

    function sisteSvar(S, antallFor) {
      const liste = finnSvarElementer(S);
      if (liste.length <= antallFor && antallFor > 0) return null;
      return liste[liste.length - 1] || null;
    }

    // ---- skrive inn ----
    async function settInnTekst(felt, tekst, S) {
      felt.focus();
      if (felt.tagName === 'TEXTAREA' || felt.tagName === 'INPUT') {
        const proto = felt.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(felt, tekst);
        felt.dispatchEvent(new Event('input', { bubbles: true }));
        felt.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      // contenteditable: først en limhendelse (virker for ProseMirror og Quill), så innsetting som reserve
      try {
        document.execCommand('selectAll');
        document.execCommand('delete');
      } catch {
        // ignorer
      }
      const dt = new DataTransfer();
      dt.setData('text/plain', tekst);
      felt.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      if (await vent(() => finnAktivSendeknapp(S), 3000, null)) return;
      document.execCommand('insertText', false, tekst);
      await vent(() => finnAktivSendeknapp(S), 5000, null);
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
      value: { htmlTilMarkdown, VERSJON },
      enumerable: false,
    });
  } catch {
    // ignorer
  }
})();
