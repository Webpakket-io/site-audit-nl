# site-audit-nl

Technische SEO-audit voor een hele website, vanaf de command line. Je geeft een URL op: de tool vindt alle pagina's (robots.txt, sitemaps of een crawl), controleert per pagina en voor de hele site de technische SEO-basis, meet optioneel de snelheid met Lighthouse en geeft een samenvatting in de terminal plus een rapport in HTML, JSON of Markdown.

Gemaakt door [WebPakket.io](https://webpakket.io) voor webbureaus, freelancers en ontwikkelaars, in Nederland en daarbuiten. Rapporten zijn er in het Nederlands (standaard) en het Engels.

[English version of this README](README.md)

## Snel aan de slag

Nodig: Node.js 20 of hoger.

```bash
npx site-audit-nl https://voorbeeld.nl
npx site-audit-nl https://voorbeeld.nl --format html --out rapport.html
npx site-audit-nl https://voorbeeld.nl --lighthouse --lighthouse-pages 3
npx site-audit-nl https://voorbeeld.nl --lang en --fail-on error
```

Voorbeelduitvoer (gedraaid tegen `https://webpakket.io` op 30 november 2026, dat doorstuurt naar `www.webpakket.nl`):

```
site-audit-nl 0.1.0  https://www.webpakket.nl/
Score: 86/100   Pagina's: 85   Fouten: 0   Waarschuwingen: 12   Info: 10
Bron: sitemap (1)   robots.txt: aanwezig

Top 10 problemen
  !  8  Waarschuwing Titel te kort of te lang (30 tot 60 tekens)
  !  3  Waarschuwing Meta description te kort of te lang (70 tot 160 tekens)
  !  1  Waarschuwing Afbeeldingen zonder width/height
  i 10  Info         Afbeeldingen met lege alt (decoratief)

Lighthouse (mobiel)
  https://www.webpakket.nl/
    P 100  A 100  BP 100  SEO 100   LCP 1.1 s  CLS 0  TBT 5 ms  878 KB
  https://www.webpakket.nl/wat-we-doen
    P 100  A 93  BP 100  SEO 100   LCP 1.1 s  CLS 0.001  TBT 9 ms  937 KB
```

## Opties

| Optie | Standaard | Omschrijving |
|---|---|---|
| `--format <html\|json\|md>` | geen | Rapportformaat. Zonder `--out` gaat het rapport naar stdout en de samenvatting naar stderr. |
| `--out <bestand>` | geen | Rapport opslaan. Zonder `--format` volgt het formaat uit de extensie (`.html`, `.json`, `.md`). |
| `--lang <nl\|en>` | `nl` | Taal van samenvatting en rapport. |
| `--max-pages <n>` | `200` | Maximaal aantal pagina's. |
| `--concurrency <n>` | `4` | Maximaal aantal gelijktijdige requests. |
| `--delay <ms>` | `100` | Minimale pauze tussen requests naar dezelfde host. |
| `--timeout <seconden>` | `15` | Time-out per request. |
| `--check-links` | uit | Interne links controleren op 4xx en 5xx (HEAD, val terug op GET). |
| `--ignore-robots` | uit | `Disallow`-regels uit robots.txt negeren. |
| `--allow-private` | uit | Privé- en lokale IP-adressen toestaan (zie Veiligheid). |
| `--lighthouse` | uit | Lighthouse (mobiel) draaien op de homepage en een paar andere pagina's. |
| `--lighthouse-pages <n>` | `5` | Aantal pagina's naast de homepage voor Lighthouse. |
| `--fail-on <error\|warning>` | geen | Exitcode 1 als er problemen van dit niveau (of erger) zijn. |
| `--quiet` | uit | Geen voortgang tonen. |
| `-h, --help` / `-v, --version` | | Hulp en versie. |

Exitcodes: `0` klaar, `1` problemen op het niveau van `--fail-on`, `2` ongeldige opties of de site is niet bereikbaar.

## Wat er gecontroleerd wordt

### Pagina's vinden

1. Leest `robots.txt` en haalt daaruit de `Sitemap:`-regels.
2. Geen sitemap in robots.txt: probeert `/sitemap.xml`, `/sitemap_index.xml` en `/wp-sitemap.xml`.
3. Volgt sitemap-indexen (geneste sitemaps, tot 3 niveaus en 50 bestanden) en leest `.xml.gz`.
4. Helemaal geen sitemap: crawlt vanaf de homepage de interne links (zelfde host, `www.` telt niet mee), tot `--max-pages`.
5. Respecteert `Disallow`-regels voor `*` (of voor `site-audit-nl` als robots.txt die noemt). Uit te zetten met `--ignore-robots`.

### Per pagina

| Controle | Niveau |
|---|---|
| HTTP-status 4xx of 5xx, of pagina niet bereikbaar | error |
| Redirectketen met meer dan 1 redirect | warning |
| `<title>` ontbreekt | error |
| `<title>` korter dan 30 of langer dan 60 tekens | warning |
| Meta description ontbreekt, of korter dan 70 of langer dan 160 tekens | warning |
| Geen `<h1>` of meer dan één `<h1>` | warning |
| Canonical ontbreekt, is relatief, of er zijn meerdere verschillende | warning |
| Canonical wijst naar een andere URL | info |
| Canonical wijst naar een URL die geen 200 geeft | error |
| `<html lang>` of `<meta name="viewport">` ontbreekt | warning |
| `noindex` in meta robots of `X-Robots-Tag` | info (vaak bewust) |
| `og:title`, `og:description` of `og:image` ontbreekt | warning |
| Twitter card ontbreekt | info |
| Ongeldige JSON in een JSON-LD-blok (gevonden `@type`'s staan per pagina in het rapport) | error |
| Afbeeldingen zonder `alt`-attribuut | warning |
| Afbeeldingen met lege `alt` (decoratief, apart geteld) | info |
| Afbeeldingen zonder `width`/`height` (tenzij de maat via inline CSS of een Next.js fill-afbeelding komt) | warning |
| Afbeeldingen van een ander domein, met het domein erbij | info |
| Mixed content: `http://`-bronnen op een `https://`-pagina | error |
| Kapotte interne links (alleen met `--check-links`) | error |

### Hele site

| Controle | Niveau |
|---|---|
| robots.txt ontbreekt / verwijst niet naar een sitemap | warning |
| Geen geldige sitemap gevonden | warning |
| Sitemap ongeldig of niet bereikbaar | error |
| URL in de sitemap geeft geen 200 (een redirect telt ook) | warning |
| Site niet bereikbaar via https / http stuurt niet door naar https | error |
| `www` en zonder `www` komen niet uit op dezelfde variant | warning |
| Een niet-bestaande URL geeft 200 ("soft 404") | error |
| Dubbele titels en dubbele meta descriptions (noindex-pagina's tellen niet mee) | warning |
| Geen favicon (`<link rel="icon">` op de homepage of `/favicon.ico`) | warning |

### Snelheid (optioneel)

`--lighthouse` draait Lighthouse met de standaard mobiele instellingen op de homepage plus maximaal `--lighthouse-pages` andere pagina's, één voor één. Per pagina krijg je de scores voor Performance, Accessibility, Best Practices en SEO, plus LCP, CLS, TBT en de totale paginagrootte. Chrome wordt gevonden via chrome-launcher, of stel `CHROME_PATH` in.

Lighthouse en chrome-launcher zijn groot en daarom **optioneel**: ze worden niet met de tool mee geinstalleerd. Zonder die pakketten werkt alles behalve `--lighthouse`, en het rapport legt uit hoe je ze toevoegt:

```bash
npm install lighthouse chrome-launcher
```

of in één keer via npx:

```bash
npx -p site-audit-nl -p lighthouse -p chrome-launcher site-audit-nl https://voorbeeld.nl --lighthouse
```

Lighthouse telt niet mee in de score.

## Score

De score loopt van 0 tot 100:

1. Begin bij 100.
2. Elke **error** kost 5 punten, met een maximum van **15 punten per controle**.
3. Elke **warning** kost 2 punten, met een maximum van **6 punten per controle**.
4. **Info** kost niets.
5. De uitkomst is nooit lager dan 0.

"Per controle" betekent per soort probleem, zoals `title-length` of `img-alt-missing`. Elk voorkomen telt mee (één melding per pagina, of per sitemap-URL of dubbele groep bij sitecontroles), maar door het maximum bepaalt één terugkerend probleem op 200 pagina's de score niet in zijn eentje. Voorbeeld: 200 pagina's zonder meta description kosten 6 punten (niet 400); komen er 50 pagina's met ongeldige JSON-LD bij, dan gaat er nog 15 af en is de score 79.

Het HTML- en JSON-rapport tonen de aftrek per controle.

## Rapporten

- **Terminal**: score, aantal pagina's, fouten, waarschuwingen en info, en de top 10 problemen met aantallen.
- **HTML**: één zelfstandig bestand (geen externe bronnen), licht en donker thema (volgt het systeem, met een knop om te wisselen), het overzicht bovenaan en daaronder per controle de pagina's waar het misgaat. Alle waarden uit de gecontroleerde site worden ge-escaped en alleen `http(s)`-URL's worden een link.
- **JSON**: een vast schema met versienummer, beschreven in [docs/schema.md](docs/schema.md).
- **Markdown**: dezelfde inhoud als het HTML-rapport, handig voor tickets en pull requests.

## Gebruik in CI

```yaml
- run: npx site-audit-nl https://staging.voorbeeld.nl --fail-on error --format json --out seo.json
```

`--fail-on error` stopt met exitcode 1 bij minstens één fout, `--fail-on warning` bij minstens één fout of waarschuwing.

## Netjes en veilig crawlen

- Maximaal `--concurrency` gelijktijdige requests (standaard 4) en een korte pauze per host (`--delay`, standaard 100 ms).
- Time-out per request (standaard 15 seconden) en maximaal 5 MB per respons.
- User-Agent: `site-audit-nl/<versie> (+https://github.com/Webpakket-io/site-audit-nl)`.
- Standaard weigert de tool privé- en lokale IP-adressen (loopback, 10/8, 172.16/12, 192.168/16, link-local inclusief cloud-metadata-adressen, CGNAT, IPv6 unique local en link-local). Dat wordt na de DNS-lookup gecontroleerd voor elk request en elke redirect, zodat je niet per ongeluk een intern netwerk scant. Gebruik `--allow-private` voor lokale ontwikkelsites.

## Gebruik vanuit code

```js
import { runAudit } from 'site-audit-nl';

const result = await runAudit('https://voorbeeld.nl', { lang: 'nl', maxPages: 50 });
console.log(result.score, result.summary.checks);
```

Het resultaat heeft dezelfde structuur als het JSON-rapport.

## Ontwikkelen

```bash
npm install
npm test
npm run lint
```

De tests gebruiken `node:test` tegen een lokale testserver met kleine fixture-sites in `test/fixtures`. Ze komen nooit aan echte websites. Zie [CONTRIBUTING.md](CONTRIBUTING.md).

## Licentie

[MIT](LICENSE), copyright WebPakket.io.
