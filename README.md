# Mijn kleine websites

Losse, kleine websites. Elke map is één site met een eigen `index.html`, zonder build-stap of dependencies. De startpagina (`index.html` in de root) linkt naar alle sites.

| Site | Wat het is |
|---|---|
| [`uwv-rekenhulp/`](uwv-rekenhulp/) | Rekenhulp voor de WIA (WGA/IVA) en Ziektewet. Hoe dicht zit je bij de 65%-grens, wat krijg je per maand bij werken naast je uitkering, en hoe zitten no-riskpolis en doelgroepregister in elkaar. Met uitleg bij elk veld en bronnen in `docs/research/`. Rekentests: `node --test uwv-rekenhulp/engine.test.js`. |
| [`verduurzamen-hardenberg/`](verduurzamen-hardenberg/) | Huis verduurzamen in de gemeente Hardenberg: stappenplan (isoleren → zonnepanelen → eigen stroom zelf gebruiken → hybride → batterij), subsidies (gemeente + ISDE), leningen (Warmtefonds), een rekenhulp voor de subsidiebedragen, de regels die eraan komen en een tab "Mijn situatie" waar je je huis schetst en de volgende stap krijgt, met een lijst om af te vinken: wat je regelt, waar en wanneer. Die tab kan op verzoek bouwjaar, plaats, soort woning en maten opzoeken bij PDOK (BAG) en de 3D BAG, en het energielabel via de eigen API bij RVO (zie [Energielabel opzoeken](#energielabel-opzoeken)); dat is het enige wat de pagina zelf naar buiten stuurt. Stand november 2026, met bronnen per onderdeel. De rekenregels en het advies staan in `engine.js`; de tests rekenen ze na met openbare voorbeeldhuizen (Milieu Centraal, RVO, CBS): `node --test verduurzamen-hardenberg/engine.test.js`. Verandert `engine.js`, dan verandert de versie in de scripttag van `index.html` mee (anders draait een nieuwe pagina met een oude `engine.js` uit de browsercache); de test zegt welke regel er hoort. |
| [`rekentrainer/`](rekentrainer/) | Oefenen voor het rekenexamen 3F (mbo). Steeds nieuwe sommen in de vier examendomeinen (getallen, verhoudingen, meten & meetkunde, verbanden), met uitleg per stap en een onderwerpkiezer. |

## Gedeelde stijl

Alle sites laden `shared/site.css` (de look: smalle kolom, topbalk, gekleurd vak, kopbalken, meldingen, formulieren). In het `<style>`-blok van een site staat alleen wat die site zelf nodig heeft, zoals de kleur per tab. Iets aan de look veranderen doe je dus in `shared/site.css`.

## Zelf draaien

De sites verwijzen naar `../shared/site.css`, dus serveer de **root** van de repo, niet een losse map:

```bash
npx serve .
```

Een `index.html` direct in de browser openen werkt ook. Voor accounts en bewaren heb je de API nodig:

```bash
cd api && npm install && node dev.js     # http://localhost:8088, met een wegwerp-database en een uitnodigingscode
```

## Accounts en bewaren

In de UWV-rekenhulp en bij verduurzamen kun je een berekening bewaren onder een naam en later terughalen. Dat loopt via `account/` (inloggen, account maken, twee-factor, beheer), `shared/account.js` (versleuteling in de browser) en `api/` (een kleine Node-server met een SQLite-database).

Het uitgangspunt: **de server kan de gegevens niet lezen.**

- De browser leidt uit het wachtwoord een sleutel af (PBKDF2, 600.000 rondes) en versleutelt elke berekening met AES-256-GCM. De server bewaart alleen die blokken en weet niet eens bij welke rekenhulp ze horen.
- Het wachtwoord wordt nooit verstuurd. De server krijgt een afgeleide inlogwaarde en bewaart daar een Argon2id-hash van.
- Geen e-mailadres. De gebruikersnaam staat alleen als HMAC in de database. Er worden geen IP-adressen bewaard of gelogd.
- Wachtwoord kwijt = gegevens kwijt, tenzij je de herstelcode nog hebt die je bij het aanmaken krijgt.
- Twee-factor is TOTP (authenticator-app) met 8 eenmalige reservecodes.
- Het databasebestand is daarbovenop versleuteld met SQLCipher. Die sleutel staat op dezelfde server (`/opt/stacks/.kleinewebsites/env`), dus dat helpt alleen tegen een gestolen bestand of back-up.
- SQLite kent geen database-gebruikers. In plaats daarvan draait de API als gewone gebruiker in een container zonder schrijfbaar bestandssysteem of extra rechten, en staat de database op een eigen volume buiten de webmap, zonder poort naar buiten.

Beheer, op de server in `/opt/stacks/rekenen`:

```bash
docker compose exec api node cli.js uitnodiging      # code voor één nieuw account
docker compose exec api node cli.js uitnodiging 5    # code die 5 keer werkt
docker compose exec api node cli.js stats            # aantallen; meer valt er niet te zien
```

Twee dingen om te bewaren buiten de server:

- **`/opt/stacks/.kleinewebsites/env`** (`DB_KEY`, `SERVER_SECRET`). `deploy/pull.sh` maakt hem de eerste keer aan, buiten de webmap van nginx. Zonder `DB_KEY` is de database onleesbaar; zonder `SERVER_SECRET` kan niemand meer inloggen.
- **De database**: volume `rekenen_data`, met elke dag een versleutelde kopie in `backup/` (de laatste 7). Die kopieën staan op dezelfde schijf; kopieer ze af en toe ergens anders heen.

Tests: `node --test api/app.test.js` (draait de echte API met dezelfde cryptocode als de browser).

## Energielabel opzoeken

Bij verduurzamen kan "adres opzoeken" ook het energielabel invullen. Dat staat bij RVO in EP-Online, en daar kan een browser niet rechtstreeks bij: er is een persoonlijke sleutel voor nodig. De API geeft het daarom door (`POST /api/energielabel`, met het BAG-nummer van het adres in de body, zodat het in geen URL en dus in geen log staat): het nummer gaat naar RVO, en het label, de registratiedatum en de geldigheid komen terug. Er wordt niets bewaard. Omdat de sleutel persoonlijk is, is het begrensd: 30 keer per 5 minuten per bezoeker en 300 keer per uur voor alle bezoekers samen.

Zonder sleutel staat dit uit (`/api/health` zegt dat erbij) en verwijst de pagina naar ep-online.nl. Aanzetten:

1. Vraag een gratis sleutel aan op [apikey.ep-online.nl](https://apikey.ep-online.nl). De sleutel is persoonlijk en mag niet gedeeld worden; een sleutel die een jaar niet gebruikt is, vervalt.
2. Zet `EP_ONLINE_KEY=<sleutel>` in `/opt/stacks/.kleinewebsites/env`.
3. Maak de container opnieuw aan, in `/opt/stacks/rekenen`: `docker compose up -d --force-recreate api`.

Lokaal uitproberen kan met dezelfde variabele: `EP_ONLINE_KEY=<sleutel> node dev.js`.

## Online zetten

Online zetten is **pushen naar `main`**. De server kijkt elke minuut of `main` veranderd is en rolt dan zelf uit. Wil je niet op de timer wachten, of eerst de rekentests draaien:

```powershell
.\deploy.ps1
```

Hoe het op de server zit:

- De Dockge-stack `/opt/stacks/rekenen` is een git-clone van deze repo; `compose.yaml` in de root is dus de stack (nginx op poort 8088, daarachter de Cloudflare-tunnel).
- `deploy/kleinewebsites-pull.timer` start elke minuut `deploy/pull.sh`: `git fetch`, en bij een nieuwe commit `git reset --hard origin/main`, `docker compose up -d --build` en nginx herladen. Log: `journalctl -u kleinewebsites-pull.service`.
- `deploy/nginx/default.conf` is de nginx-configuratie. De webroot is de hele repo; `.git`, `.env`, `deploy/`, de broncode in `api/` en tests worden niet geserveerd. `/api/` gaat door naar de api-container.
- Server opnieuw inrichten: `deploy/setup-server.sh` (eenmalig).

Een nieuwe site toevoegen: map maken, `../shared/site.css` laden en een vak op de startpagina zetten.
