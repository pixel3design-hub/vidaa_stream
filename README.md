<p align="center"><img src="icon.png" width="140" alt="AniSat VIDAA Streamer"></p>

# AniSat VIDAA Streamer

Scarica le serie da AnimeSaturn e le serve a un'app per TV Hisense con VIDAA OS.
Gira su qualunque macchina con Node 24 o più recente e ffmpeg: NAS UGREEN con UGOS, mini PC,
Raspberry, Windows, macOS. Docker serve solo a impacchettarlo.

```
┌──────────── host (NAS/PC/docker) ────────────┐        ┌──── TV VIDAA ────┐
│ /  ui.html      gestione (browser)           │        │ app = pagina /tv │
│ /tv tv.html     app TV                       │◄───────┤ video da /media  │
│ /api/library    JSON puntate pronte + viste  │  http  │ o da /p (proxy)  │
│ /media/*.mp4    file con Range               │        └──────────────────┘
│ /api/live + /p  streaming dal CDN            │
│ ffmpeg + Referer → CDN AnimeSaturn           │
└──────────────────────────────────────────────┘
```

La TV legge gli MP4 dal NAS e, per gli episodi non ancora scaricati, può guardarli in streaming:
in tutti e due i casi il CDN lo contatta il server, quindi il Referer che quello pretende c'è
sempre e i token che scadono li rinnova il server. Alla TV resta solo un `<video>`.

## Avvio

Il modo normale è il container, che ha già dentro Node 24 e ffmpeg:

```bash
docker compose up -d
# PC:  http://localhost:8099/
# TV:  http://localhost:8099/tv
```

Su un PC o un NAS senza Docker servono Node 24 o più recente e ffmpeg nel PATH:

```bash
node server.mjs    # si ferma con un messaggio chiaro se Node è vecchio o manca ffmpeg
```

I dati stanno in `./data` (cambiali con `DATA`), una cartella per serie dentro `data/media/`.
Le altre variabili sono `PORT` (8099), `CONCURRENCY` (2 download in parallelo), `RATE_MS` (800,
distanza minima tra le richieste al sito) e `RATE_RETRIES` (3, tentativi su un 429).

## Download e release

Ogni tag `v*` fa partire `.github/workflows/release.yml`, che pubblica sulla release:

- `amd64_nasync_it.pixel3design.vidaastream_<ver>.upk` per l'App Center di UGOS Pro;
- `vidaa-stream-image-<ver>-amd64.tar.gz`, l'immagine Docker salvata su file;
- `anisat-vidaa-streamer-<ver>.tar.gz` per Linux e macOS, `.zip` per Windows (dentro c'è anche
  `start.cmd`, doppio clic e parte);
- `SHA256SUMS` per i controlli.

L'immagine sta su GitHub Packages. Gli esempi qui sotto usano il tag di versione, così sai
esattamente cosa scarichi:

```bash
docker pull ghcr.io/pixel3design-hub/vidaa-stream:0.8.5
```

Esistono anche `:latest` e `:sha-<7>`. `latest` punta all'ultima release, quindi cambia solo
quando esce un tag: se un comando scritto in una guida ti sembra vecchio, guarda il tag. Su GitHub
i pacchetti nascono privati: se lo vuoi pubblico, packages → package settings → change visibility.

## Marching files (finestra scorrevole)

Serve a non riempire il disco con le 500 puntate di una serie lunga.

Con `rolling` attivo il server tiene sempre `window` episodi pronti, contando dal primo non
ancora visto. Quando un episodio finisce (evento `ended` nel player, che chiama
`POST /api/watched`) il server lo segna come visto, sposta la finestra avanti di uno e mette in
coda il successivo. Se `deleteWatched` è attivo cancella anche il file appena visto, mentre la
traccia del "visto" resta.

Lo stato di ogni serie o stagione è in `data/media/<slug>/state.json`:

```json
{
  "slug": "one-piece-YPfyN", "title": "One Piece", "poster": "...", "total": 1100,
  "wanted": [1101, 1102], "watched": [1, 2, 3],
  "rolling": true, "window": 10, "deleteWatched": true,
  "progress": { "4": { "pos": 640, "dur": 1420, "at": 1795271070488 } }
}
```

Si comanda da tutte e due le UI: tre bottoni nella schermata episodi della TV, checkbox nella
scheda serie del desktop. Quali episodi scaricare lo decide `planFill` in `rolling.mjs`, che è
coperto dai test. Nella UI desktop `Aggiungi senza scaricare` mette la serie in libreria (e quindi
sulla TV) senza mettere niente in coda: `POST /api/add` con `download:false`.

Sopra i 50 episodi il marching parte da solo: aggiungendo una serie con `total` maggiore di
`AUTO_ROLLING_OVER`, `rolling` diventa `true` e `window` si porta a `AUTO_WINDOW` (10).

## Ripresa e traccia di visione

Durante la riproduzione di un episodio scaricato il player manda la posizione ogni 10 secondi a
`POST /api/progress` (`{slug, ep, pos, dur}`), che la salva in `progress` dentro `state.json`.
Riaprendo un episodio
il player riparte da lì (se il punto è oltre i 30 s e non è negli ultimi 60 s), con l'avviso
"Riprendo da mm:ss" a schermo; la riga dell'episodio nella schermata serie mostra il minutaggio
salvato. Lo streaming non salva la posizione: il flusso riparte da capo, la ripresa riguarda i
file su disco.

Gli aggiornamenti periodici non passano da `/api/watched`, che con `deleteWatched` attivo
cancellerebbe il file mentre lo si guarda. Al 90% della durata (e a fine episodio, come prima)
l'episodio diventa "visto": `deleteWatched` scatta lì, la finestra scorre e `/api/progress`
riporta `queued`.

## Tasti del telecomando

Nel player:

| tasto | cosa fa |
|---|---|
| OK | pausa / riprendi |
| ◀ ▶ | −10 s / +10 s |
| **giallo** | −10 s |
| **verde** | +10 s |
| **blu** | prossimo episodio (file locale se c'è, altrimenti streaming) |
| **rosso** | indietro (dal player alla serie, dalle schermate alla precedente) |

Fuori dal player il rosso fa da Back, come il tasto indietro del telecomando. I tasti colorati
arrivano come `keyCode` 403–406 (alcuni browser li mandano con i nomi `ColorF0Red`…
`ColorF3Blue`): in `public/tv.html` sono riconosciuti entrambi, quindi il rosso funziona anche se
la TV usa i nomi.

## Streaming senza download

Un episodio non ancora scaricato si può guardare subito: sulla schermata serie, con il telecomando,
si sceglie `Guarda in streaming` / `Scarica` / `Annulla`. Lo streaming non tocca `wanted` né la
finestra: nessuno slot occupato e nessun file creato.

`GET /api/live?slug=&ep=` risolve la sorgente e risponde `{kind: 'hls'|'mp4', src: '/p?…',
expiresAt}`. Da lì passa tutto dal proxy `GET /p?u=<url>&r=<referer>`: corpi mp4 in passthrough
(Range incluso, quindi 206 e `content-range`), playlist m3u8 riscritte (righe non `#` e `URI="…"`,
così funzionano anche `EXT-X-KEY` e `EXT-X-MAP`). Il proxy accetta solo `http`/`https` e solo host
che il resolver usa davvero (`saturncdn.net`, `streampeaker.org`): non è un relay pubblico.

Per l'HLS la pagina carica `public/hls.js` (v1.6.15 vendorizzato, Apache-2.0, servito su `/hls.js`):
Chromium su VIDAA non ha HLS nativo e la TV può non avere internet libero, quindi niente CDN.
Per aggiornarlo: `curl -sSL -o public/hls.js https://cdn.jsdelivr.net/npm/hls.js@1.6.15/dist/hls.min.js`.
La banda passa due volte dal NAS (CDN → NAS → TV): irrilevante in LAN, da fuori no.

## Rate limit verso il sito

Le richieste ad AnimeSaturn passano da una coda con distanza minima (`RATE_MS`) e, su 429,
aspettano il `Retry-After` (fallback 1.5 s × tentativo) fino a `RATE_RETRIES`, poi errore esplicito.

`scripts/probe-ratelimit.mjs` misura il limite reale (non gira in CI):

```bash
node scripts/probe-ratelimit.mjs --max 12 --gap 300
```

Fa richieste sequenziali a `/api/search`, stampa stato e latenza di ognuna, si ferma al primo
429 (o subito a un 403) e poi sonda ogni 5 s fino a 60 s per misurare il tempo di recupero.
Ultima misura, 21/11/2026: **12 richieste a 300 ms senza nessun 429**, latenza media 75 ms;
il limite quindi è più alto, o assente per la ricerca.

### Cache

Ricerca e scheda serie restano in cache per 60 secondi (`CACHE_MS`, `0` la spegne), la home di
`/news` per 5 minuti. Due richieste uguali mentre la prima è ancora in volo condividono la stessa
fetch, e un errore non viene messo in cache. Effetto pratico: riaprire la stessa serie sulla TV
passa da ~0,5 s (pagina intera scaricata dal sito) a ~3 ms.

## Deploy con Docker (UGOS o altro)

Il `docker-compose.yml` del repo tira già l'immagine da GitHub Packages:

```bash
docker compose up -d            # immagine ghcr.io/pixel3design-hub/vidaa-stream:0.8.5
```

Monta `./data` (o la tua cartella condivisa) su `/data` ed espone la 8099. Su UGOS apri
Docker → Project e importa il compose. Su Synology, QNAP o un PC cambia solo il path del volume.

Se preferisci compilare in locale, nel compose sostituisci `image:` con `build: .` e lancia
`docker compose up -d --build`. Serve anche la variante senza registry, per i NAS che non
raggiungono ghcr: `vidaa-stream-image-<ver>-amd64.tar.gz` dalla release, scompattata e importata
da Docker → Immagini → Importa da file.

## Pacchetto .upk per UGOS Pro (in pausa)

Il `.upk` per l'App Center richiede una firma, quindi al momento non viene prodotto: la CI non lo
compila e le release non lo contengono. I file del progetto restano nel repo (`ugos/project.yaml`,
`ugos/rootfs_common/docker-compose.yaml`, icona 256×256) insieme allo script che lo impacchetta,
pronti per quando ci sarà la firma. Fino ad allora su UGOS si usa l'immagine Docker.

Com'è fatto, per quando servirà: dentro il pacchetto c'è la stessa immagine, il compose e l'icona;
l'installazione chiede solo la cartella dove tenere i video.

```bash
bash scripts/build-upk.sh     # serve docker; VERSION, BUILD, ARCH, UGCLI da env
```

Lo script prende l'immagine da `ghcr.io/pixel3design-hub/vidaa-stream:<versione>` e, se il
registry non risponde, la compila in locale. Poi riallinea le versioni in `ugos/project.yaml` e
`ugos/rootfs_common/docker-compose.yaml`, salva il tar in `ugos/rootfs_amd64/images/` e lancia
`ugcli check` + `ugcli pack`. Il risultato finisce in
`ugos/build_dir/pkgs/upk/amd64_nasync_it.pixel3design.vidaastream_<ver>.upk`.

Serve `ugcli`, che si scarica dalla piattaforma sviluppatori UGREEN:

```bash
curl -fsSL -o /usr/local/bin/ugcli https://osswaf.ugnas.com/pro/ugcli/download/ugcli-v1.1.0.25-linux-amd64
chmod +x /usr/local/bin/ugcli
```

Installazione su un dispositivo abilitato: `ugdev.sig` nella cartella personale dell'admin, poi
App Center → impostazioni → impostazioni sviluppo app → Autorizza, infine App Center →
installazione manuale → il `.upk`.

## Installare l'app sulla TV

VIDAA non ha SDK pubblico né sideload: un'app è un URL installato con `Hisense_installApp(...)`,
funzione che esiste soltanto sull'origin `vidaahub.com`. Gli script dirottano quel nome sul PC
tramite DNS, servono la pagina con il bottone Installa e la nostra icona, e alla fine rimetti il
DNS della TV su automatico.

Basta lanciarli: si apre un menu.

```bash
bash scripts/install-tv.sh                    # Linux / macOS
powershell -ExecutionPolicy Bypass -File .\scripts\install-tv.ps1   # Windows
```

Il menu mostra IP, porta e nome dell'app, e offre: installa l'app sulla TV, controlla e installa
le dipendenze, prepara solo i file, rivedi i passi da fare sulla TV, stato, cambia IP/porta/nome.

Cosa fanno gli script per te:

- rilevano l'IP locale con gli strumenti di sistema, senza Node;
- se manca qualcosa per il servizio di installazione (uv, oppure python con dnslib) chiedono se
  vuoi che se ne occupino loro, altrimenti ti stampano il comando da dare a mano;
- quando serve aprire le porte 53 e 443 elevano i privilegi: `sudo` su Linux/macOS, richiesta di
  consenso e riapertura elevata su Windows;
- al primo giro scaricano [trialuser/vidaa-appstore](https://github.com/trialuser/vidaa-appstore)
  in `.installer/` (fuori da git), scrivono `config.json` e `install.html` e avviano il servizio,
  che fermi con Ctrl+C.

Sulla TV: Impostazioni → Rete → DNS uguale all'IP del PC, poi browser su `https://vidaahub.com/`,
accetta il certificato, premi "Installa", rimetti il DNS automatico e riavvia.

Per l'automazione restano le opzioni da riga di comando: `--ip`, `--port`, `--name`, `--appid`,
`--prepare` (`-Ip`, `-Port`, `-AppName`, `-AppId`, `-Prepare` su Windows) più `--yes`/`-Yes` per
non fare domande. Le stesse cose via ambiente: `IP`, `PORT`, `APPNAME`, `APPID`.

Node e ffmpeg non servono sulla tua macchina: stanno nell'immagine Docker insieme all'app. Gli
script di installazione usano solo un Python, che arriva con uv.

### Con un container usa e getta

Chi ha già Docker evita anche il Python: un container fa la parte di `vidaahub.com` (DNS su 53,
HTTPS su 443) e si chiude da solo quando la TV conferma l'installazione. Serve la 0.5.0 o
successiva: prima `installer/` non stava nell'immagine.

```bash
docker run --rm -it \
  -p 53:53/udp -p 443:443/tcp \
  -e HOST_IP=192.168.1.20 \
  -e APP_URL=http://192.168.1.20:8099/tv \
  ghcr.io/pixel3design-hub/vidaa-stream:0.8.5 \
  node installer/tv-install.mjs
```

Con il compose del repo:

```bash
HOST_IP=192.168.1.20 APP_URL=http://192.168.1.20:8099/tv \
  docker compose --profile install run --rm install-tv
```

`HOST_IP` è l'indirizzo che la TV raggiunge: dentro la rete bridge Docker l'IP rilevato sarebbe
quello del container, quindi va passato a mano. `APP_URL` è dove risponde il servizio, di solito
`http://<stesso IP>:8099/tv`. `TIMEOUT` (900 secondi) chiude tutto se nessuno installa.

Sulla TV restano gli stessi passi: DNS = `HOST_IP`, browser su `https://vidaahub.com/`, accetta il
certificato, Installa. Il container esce con 0 appena la pagina conferma, e `--rm` lo elimina.

Due cose che fanno fallire l'avvio: la porta 53 già occupata (su Linux desktop la prende
`systemd-resolved`) e `HOST_IP` mancante. Nei log è scritto quale delle due è.

### Icona

`icon.png` è il sorgente 1024×1024, `public/icon.png` è la versione 320×320 che la TV mostra nel
menu app e `public/favicon.png` quella da 32×32. Le prime due il servizio le espone su `/icon.png`
e `/favicon.png`. Dopo aver cambiato l'icona rigenera le derivate:

```bash
ffmpeg -y -i icon.png -vf scale=320:320 public/icon.png
ffmpeg -y -i icon.png -vf scale=32:32 public/favicon.png
```

### A mano (se gli script non ti servono)

1. clona `https://github.com/trialuser/vidaa-appstore`, `pip3 install dnslib`, copia `config.json`
   e aggiungi la voce in `apps` di `index-en.html`:
   ```js
   {category:'my', appid:'vidaa_anime', name:'Anime', url:'http://<ip-nas>:8099/tv', text:'Anime'}
   ```
2. `python3 server.py`, TV → DNS = IP del PC → `https://vidaahub.com/` → Installa.

Se l'installazione rifiuta un URL `http://`, il servizio sa parlare anche HTTPS su una
porta separata (`TLS_PORT`, default 8443). Serve una chiave e un certificato, anche self-signed:
la TV lo accetta una volta.

```bash
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=nas" \
  -keyout certs/nas.key -out certs/nas.crt

docker run -d --name vidaa-stream \
  -p 8099:8099 -p 8443:8443 \
  -e TLS_KEY=/certs/nas.key -e TLS_CERT=/certs/nas.crt \
  -v "$PWD/certs:/certs:ro" -v "$PWD/data:/data" \
  ghcr.io/pixel3design-hub/vidaa-stream:0.8.5
```

Poi installa l'app puntando a `https://<ip>:8443/tv`: con gli script è `APP_URL=https://...`,
con il container di installazione la stessa variabile `APP_URL`. Dentro l'immagine c'è già un
certificato utilizzabile, se non ti serve un CN preciso: `TLS_KEY=/app/installer/vidaahub.key` e
`TLS_CERT=/app/installer/vidaahub.crt`.

## Configurazione (`/config`)

Le impostazioni del player si cambiano da `/config` (collegata da `/`, `/news` e `/tv`), si salvano
in `data/config.json` e la TV le rilegge a ogni caricamento. Si regolano:

- cosa mostrare: `bar` (barra), `time` (tempo `12:34 / 23:40`) o `both`;
- in quale angolo: alto/basso, sinistra/destra;
- visibile o nascosta;
- colore (picker) e trasparenza 0-100%.

C'è un'anteprima nella pagina, e i valori sono normalizzati lato server: colore non valido o
angolo inesistente vengono ignorati, non salvati così come arrivano.

```bash
curl localhost:8099/api/config
curl -X POST localhost:8099/api/config -H 'content-type: application/json' \
  -d '{"player":{"progress":{"mode":"time","corner":"top-right","color":"#ff8800","opacity":55}}}'
```

## Ultime uscite (`/news`)

`/news` mostra gli episodi appena pubblicati, presi dal carosello "Ultime uscite" della home di
AnimeSaturn (`GET /api/news`, fino a 30 voci: titolo, poster, numero episodio). Il pulsante è in
`/` e in `/tv`; da lì un clic porta dritto all'episodio: su `/tv` con
`/tv?series=<slug>&ep=<n>` (parte in streaming se non è scaricato), su `/` apre la scheda serie.

## Indietro e navigazione

Ogni pagina ha `← Indietro` in alto a destra: `/`, `/config`, `/news` e le schermate di `/tv`
(nel player il posto è occupato da `Esci ✕`). Il tasto rosso del telecomando fa la stessa cosa.

## Su una TV Samsung (`/samsung`)

I Tizen di qualche anno hanno un motore più vecchio: niente `?.` né `??`, niente `aspect-ratio`,
`gap`, `grid` o `inset` nel CSS, e `fetch` può mancare. `/tv` quindi lì non parte (si vedono i
pulsanti ma i gestori non vengono mai registrati). C'è una pagina separata, stesso server e stessi
endpoint:

```
http://<host>:8099/samsung
```

Differenze rispetto a `/tv`, tutte per compatibilità:

- JavaScript in stile ES5 (`var`, `function`, nessuna arrow, nessun template literal) e
  `XMLHttpRequest` al posto di `fetch`;
- CSS senza `grid`, `gap`, `aspect-ratio`, `inset`: flex/inline-block e altezze in `vh`;
- Back riconosciuto come `keyCode 10009` (Tizen) oltre a 8/27/461, tasti colorati 403-406;
- HLS: se il browser ha MSE si usa hls.js, altrimenti si prova l'HLS nativo del televisore; se il
  video va in errore si riprova una volta via hls.js;
- un episodio già scaricato si apre dal disco, uno non scaricato parte in streaming (niente
  finestra di scelta come su `/tv`);
- legge `/config` come l'altra pagina: barra o tempo, angolo, colore e trasparenza;
- ha il pulsante Novità e accetta `/samsung?series=<slug>&ep=<n>` da `/news`.

### Streaming su Tizen vecchi

Su Tizen 2.x (firmware 1360 e 1400) l'HLS dentro `<video>` spesso non parte e `canPlayType` risponde
`maybe` anche quando poi fallisce, quindi non ci si può fidare. La pagina prova in ordine, con un
watchdog di 9 secondi per tentativo:

1. hls.js, se c'è `MediaSource`;
2. HLS "nativo" con `application/vnd.apple.mpegurl`;
3. HLS "nativo" con `application/x-mpegURL` (il proxy accetta `&ct=x` per servire quel tipo);
4. nessuno dei tre: **scarica e guarda**. Il NAS mette in coda l'episodio, la pagina mostra la
   percentuale e apre l'MP4 locale appena è pronto.

Il quarto passo è quello che funziona quasi sempre su queste TV: un MP4 H.264/AAC servito con
Range è la cosa più compatibile che esista.

Se una TV non riproduce, `http://<host>:8099/samsung?debug=1` mostra in alto a sinistra cosa vede
il browser: user agent, presenza di `MediaSource`, risposte di `canPlayType`, `readyState`,
`networkState`, codice di errore e tentativo in corso. Con quelle righe si capisce in un colpo se
manca il decoder o se è il flusso a non arrivare.

`tests/samsung-compat.test.mjs` controlla che nella pagina non rientrino sintassi ES6+ o CSS
incompatibili: se qualcuno modifica `/samsung` con le abitudini di `/tv`, i test lo dicono. Lo
stesso file di test copre il parser di `/news` (`tests/news.test.mjs`, con un fixture) e la
configurazione (`tests/config.test.mjs`): valori inventati vengono ignorati, l'opacità è limitata
a 0-100, un file corrotto fa ripartire dai default.


## Log

Il servizio scrive su stdout con un livello scelto da `DEBUG`:

| `DEBUG` | cosa esce |
|---|---|
| `none` | niente (resta solo la riga di avvio) |
| `error` | errori, con il messaggio |
| `warn` (default) | anche gli avvisi: 429 dal sito, download annullati |
| `info` | ogni richiesta HTTP con esito e durata, avvio e fine di ogni download |

```bash
docker run -e DEBUG=info ...        # oppure DEBUG=info nel compose
DEBUG=info node server.mjs          # senza Docker
```

La riga di avvio (`vidaa_stream (node …) log=info`) esce sempre, così nei log del container si
capisce con che livello sta girando. Le richieste vengono loggate a `info` con
`GET /api/search?q=naruto -> 200 120ms`.

## API

| metodo | path | |
|---|---|---|
| GET | `/api/search?q=` | ricerca AnimeSaturn |
| GET | `/api/series?slug=` | episodi del sito |
| GET | `/api/library` | serie + episodi (`ready`, `size`, `watched`, `pos`, `rolling`, `window`, `deleteWatched`); è il JSON che legge la TV |
| GET | `/api/live?slug=&ep=` | sorgente streaming: `{kind: 'hls'\|'mp4', src, expiresAt}` |
| POST | `/api/add` | `{slug, episodes:[1,2]}` aggiunge e mette in coda; con `download:false` aggiunge senza scaricare |
| POST | `/api/download` | `{slug, ep}` singolo episodio |
| POST | `/api/watched` | `{slug, ep}` visto: cancella (se attivo) e sposta la finestra |
| POST | `/api/progress` | `{slug, ep, pos, dur}` posizione di visione; al 90% segna visto |
| POST | `/api/unwatched` | `{slug, ep}` annulla "visto" |
| POST | `/api/settings` | `{slug, window, rolling, deleteWatched}` |
| POST | `/api/remove` | `{slug, ep}` cancella file e voce (annulla il download in corso) |
| GET | `/api/queue` | `[{slug, ep, state, pct, error}]` |
| GET | `/media/<slug>/ep-<n>.mp4` | file, con `Range` per il seek |
| GET | `/p?u=&r=` | proxy HLS/mp4 verso il CDN (host in whitelist) |
| GET | `/hls.js` | hls.js vendorizzato per la pagina TV |
| GET | `/health` | `{ok, node, series}` |
| GET | `/api/config` | configurazione del player |
| POST | `/api/config` | aggiorna la configurazione (campi parziali ok) |
| GET | `/api/news` | ultime uscite dalla home di AnimeSaturn |
| GET | `/config` | pagina di configurazione |
| GET | `/news` | pagina delle ultime uscite |
| GET | `/samsung` | pagina per TV Samsung/Tizen vecchi |

## Come scarica

m3u8 e mp4 diretto passano dallo stesso comando:

```
ffmpeg -headers "Referer: https://play.saturncdn.net/\r\n" -i <src> -c copy -movflags +faststart -f mp4 out.mp4.part
```

Il file resta `.part` fino alla fine, così un download interrotto non compare in libreria. La
percentuale arriva da `-progress pipe:1` (`out_time_us` diviso la durata letta con `ffprobe`).

Le URL di AnimeSaturn scadono (`expiresAt`): `streams.mjs` le tiene in cache e le risolve di nuovo
quando manca meno di un minuto alla scadenza. La coda non memorizza URL — la risoluzione avviene
all'avvio del job, quindi un episodio che aspetta ore non porta con sé un link morto. Se la
transcodifica fallisce (tipico: token scaduto, 403 dal CDN) si riprova una volta con una URL nuova,
poi il job va in `error`.

## Test

```bash
npm test        # node --test
```

## Note

- Se AnimeSaturn cambia markup si tocca solo `animesaturn.mjs`, che è una copia ridotta di
  `anisat_downloader/extension/sites/animesaturn.js`: due punti da aggiornare.
- Su AnimeSaturn le stagioni sono schede separate, quindi "aggiungi stagione" vuol dire aggiungere
  la scheda `…-season-2` al catalogo. La regola dei 50 episodi guarda il totale di quella scheda.
- ffmpeg prende la variante migliore del master, di solito 720p. Se una variante ha audio HE-AAC
  rotto il job finisce in `error`, con l'ultima riga di ffmpeg nel campo `error`.
- Oltre a `deleteWatched` non c'è pulizia automatica: i file restano finché non li cancelli.
