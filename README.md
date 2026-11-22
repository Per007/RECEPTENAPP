# Mijn Recepten

Live: https://mijn-recepten.receptenapp.workers.dev

Een eenvoudige receptenapp voor ouderen. Recepten staan in een *receptenboek* op
Cloudflare en zijn op elk gekoppeld apparaat te lezen en te wijzigen. Lezen werkt ook
zonder internet; wijzigen vraagt internet.

## Hoe het werkt

- **Koppelen zonder account.** Het eerste apparaat maakt een receptenboek en krijgt een
  code zoals `KOEK-4827-TAART`. Een ander apparaat typt die code in of scant de QR-code
  (Instellingen → Ander apparaat koppelen). Wie de code heeft, kan alles lezen en wijzigen.
- **Server is de waarheid.** Elke wijziging gaat eerst naar de server. Het apparaat houdt
  een kopie bij (IndexedDB) om te tonen, ook offline.
- **Techniek.** SvelteKit (statische SPA + PWA) in `src/`, een Cloudflare Worker in
  `worker/` voor alles onder `/api/`, en een D1-database (schema in `migrations/`).

Ontwerp en bouwplan staan in `docs/superpowers/`.

## Lokaal draaien

```sh
npm install --legacy-peer-deps
npm run dev:worker     # bouwt de app en start Worker + database lokaal op http://localhost:8787
```

`npm run dev` start alleen de schermen (zonder server); bewaren werkt dan niet.

## Testen

```sh
npm test -- --run      # app
npm run test:worker    # Worker en database
npm run check          # typen in de app
npm run check:worker   # typen in de Worker
```

## Publiceren

Eenmalig: `npx wrangler login`, daarna `npx wrangler d1 create mijn-recepten` en het
getoonde `database_id` in `wrangler.jsonc` zetten.

Daarna, bij elke nieuwe versie:

```sh
npm run deploy
```

## Recepten zoeken met AI (GreenPT)

De app kan echte recepten zoeken op een lijstje receptsites en ze importeren. Ze krijgen
een "AI"-label en een link naar de bron. Aanzetten per apparaat: Instellingen → Recepten
zoeken met AI. De bronnenlijst pas je daar ook aan. Niet elke site werkt: AH (ah.nl) en
Smulweb blokkeren het ophalen van hun pagina's.

De server heeft daarvoor een GreenPT-sleutel nodig (aanmaken op
<https://account.greenpt.ai/api/keys>). De sleutel staat nooit in de app of in git:

- **Online:** eenmalig `npx wrangler secret put GREENPT_API_KEY` en de sleutel plakken.
  Direct actief, opnieuw publiceren is niet nodig.
- **Lokaal** (`npm run dev:worker`): maak in de projectmap een bestand `.dev.vars` met
  `GREENPT_API_KEY=jouw-sleutel`. Dit bestand staat in `.gitignore`.

Zonder sleutel meldt Instellingen dat AI-zoeken op de server niet beschikbaar is. Per
receptenboek mogen er 10 AI-verzoeken per minuut gedaan worden.

### Foto's van gerechten zoeken

Met dezelfde schakelaar verschijnt bij een recept (en bij nieuw/bewerken) de knop **Zoek foto
online**. De server kijkt op de bronpagina van het recept en zoekt via GreenPT op de
bronnenlijst; per pagina neemt hij de foto uit de receptgegevens (of de deelafbeelding). Je
kiest er één, de app verkleint hem en bewaart hem als gewone receptfoto. Bij importeren via
"Zoek met AI" kan de foto van de receptpagina meteen mee. De server haalt alleen foto's op die
hij zelf vond (ondertekende url's). De foto's zijn van de receptsites: alleen voor eigen gebruik.

## Code kwijt?

Zolang er nog één gekoppeld apparaat is: Instellingen → Ander apparaat koppelen toont de
code. Is er geen gekoppeld apparaat meer, dan is het receptenboek vanuit de app niet meer
te bereiken. De gegevens staan nog wel in de D1-database (Cloudflare-dashboard → D1 →
`mijn-recepten`), maar de code zelf is daar niet leesbaar opgeslagen.
