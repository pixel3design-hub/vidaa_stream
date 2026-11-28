// Log con livello da ambiente: DEBUG=none|error|warn|info (default warn).
// info mostra tutto, error solo gli errori, none zittisce.
const LIVELLI = { none: 0, error: 1, warn: 2, info: 3 };

const richiesto = String(process.env.DEBUG || 'warn').toLowerCase();
export const livelloNome = Object.prototype.hasOwnProperty.call(LIVELLI, richiesto) ? richiesto : 'warn';
export const livello = LIVELLI[livelloNome];

const attivo = (l) => livello >= LIVELLI[l];

function scrivi(metodo, nome) {
  return function (msg, extra) {
    if (!attivo(nome)) return;
    const riga = `${new Date().toISOString()} [${nome}] ${msg}`;
    if (extra === undefined) console[metodo](riga);
    else console[metodo](riga, extra);
  };
}

export const log = {
  error: scrivi('error', 'error'),
  warn: scrivi('warn', 'warn'),
  info: scrivi('log', 'info'),
};

// utile nei test: permette di verificare cosa passerebbe a un certo livello
export function consentito(nome) {
  return attivo(nome);
}
