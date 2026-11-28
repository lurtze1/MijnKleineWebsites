// Openbare voorbeeldhuizen als tests. Draaien: node --test verduurzamen-hardenberg/engine.test.js
// De getallen zijn op 28 november 2026 overgenomen uit:
//   MC   Milieu Centraal: de vier voorbeeldhuizen (tussenwoning, hoekwoning, twee-onder-een-kap, vrijstaand) per maatregel,
//        milieucentraal.nl/energie-besparen/isoleren-en-besparen/. De subsidie in die tabellen is voor één maatregel.
//   RVO  de meldcodelijst warmtepompen, rvo.nl/subsidies-financiering/isde/meldcodelijsten/warmtepompen
//   VW   RVO, Voorbeeldwoningen 2022 bestaande bouw: de m² per bouwdeel en de isolatiewaarde van nu
//   CBS  de methode Woningtype: buren tellen in de pandomtrekken van de BAG
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('./engine.js');

const NU = new Date(2026, 10, 28);   // de dag van de controle; de gemeentelijke regeling loopt dan nog
const isde = v => E.bereken(Object.assign({ jaar: 2026 }, v));
const dichtbij = (wij, bron, marge, wat) => assert.ok(Math.abs(wij - bron) <= marge, `${wat}: wij ${wij}, bron ${bron}`);

test('ISDE isolatie: voorbeelden van Milieu Centraal waar de m² bij staan', () => {
  // plat dak: m² en subsidie; MC rondt af op € 50 of € 100
  for (const [m2, mc] of [[51, 800], [55, 900], [59, 1000], [127, 2100]]) dichtbij(isde({ dak: m2 }).isolatie, mc, 50, `plat dak ${m2} m²`);
  // alle ramen van de hoekwoning (22 m²) naar HR++: € 4.700, na subsidie € 4.150
  assert.equal(isde({ hr: 22 }).isolatie, 4700 - 4150);
  // een uitbouw van 16 m² plat dak: € 260, "maar dan moet je ten minste 20 m² dak isoleren", samen met een ander dak mag
  const uitbouw = isde({ dak: 16 });
  assert.equal(uitbouw.isolatie, 0);
  assert.ok(uitbouw.meld.some(m => /te weinig m²/.test(m[1])));
  assert.equal(isde({ dak: 16, zolder: 30 }).regels.find(r => r[0] === 'Dak')[2], 260);
  // "Bij twee maatregelen wordt het subsidiebedrag verdubbeld"
  const twee = isde({ spouw: 38, vloer: 47 });
  assert.equal(twee.dubbel, true);
  assert.equal(twee.isolatie, 2 * (isde({ spouw: 38 }).isolatie + isde({ vloer: 47 }).isolatie));
});

test('ISDE isolatie: bedragen van Milieu Centraal met de m² van de RVO-voorbeeldwoning', () => {
  // MC noemt bij deze tabellen geen m². Met de m² van de voorbeeldwoning 1965-1974 (vrijstaande vloer: 1975-1991) moet het
  // bedrag binnen 10% uitkomen. Volgorde: tussenwoning, hoekwoning, twee-onder-een-kap, vrijstaand.
  const gevallen = [
    ['vloer', 48.30, 260], ['vloer', 50.00, 280], ['vloer', 61.45, 350], ['vloer', 93.00, 500],
    ['dak', 55.60, 850], ['dak', 56.53, 900], ['dak', 61.56, 950], ['dak', 94.50, 1500]];
  for (const [k, m2, mc] of gevallen) dichtbij(isde({ [k]: m2 }).isolatie, mc, 0.1 * mc, `${k} ${m2} m²`);
  // bodemisolatie in de hoekwoning krijgt € 150: dat is 50 m², de vloer van de voorbeeldwoning
  assert.equal(isde({ bodem: 50 }).isolatie, 150);
  // het glasoppervlak volgt uit de HR++-tabel (subsidie gedeeld door € 25); dezelfde huizen met triple glas in nieuwe kozijnen
  for (const [hr, triple] of [[500, 2300], [550, 2400], [600, 2700], [750, 3400]]) dichtbij(isde({ triple: hr / 25 }).isolatie, triple, 100, `triple ${hr / 25} m²`);
});

test('ISDE warmtepomp: toestellen van de RVO-meldcodelijst', () => {
  // [meldcode, subsidiabel vermogen in kW, subsidiebedrag vanaf 1-1-2026]; lucht-water, hybride en volledig elektrisch.
  // De lijst op de site toont het energielabel niet: het bedrag moet de formule zijn, met of zonder de € 200 voor A+++.
  const lijst = [['KA32775', 14, 4375], ['KA32774', 13, 4150], ['KA32773', 11, 3700], ['KA32772', 8, 3025], ['KA32771', 6, 2575],
    ['KA32770', 4, 2125], ['KA32769', 9, 3250], ['KA22462', 24, 6425], ['KA22459', 5, 2350], ['KA22457', 10, 3475]];
  for (const [code, kw, rvo] of lijst) {
    const zonder = isde({ wp: true, kw }).wp, met = isde({ wp: true, kw, appp: true }).wp;
    assert.ok(rvo === zonder || rvo === met, `${code} (${kw} kW): RVO ${rvo}, wij ${zonder} of ${met}`);
  }
  // beide komen voor: 24 kW zonder de bonus, de hybride van 5 kW met
  assert.equal(isde({ wp: true, kw: 24 }).wp, 6425);
  assert.equal(isde({ wp: true, kw: 5, appp: true }).wp, 2350);
});

// VW: soort | bouwjaar midden in de periode | vloer m² | Rc | dichte gevel m² | Rc | hellend dak m² | Rc | plat dak m² | raam m² | U
const VW = `vrij|1960|89.59|0.15|131.12|0.35|84.42|2.50|29.31|28.36|1.8
vrij|1970|112.90|0.17|126.68|0.43|94.50|0.86|24.56|38.08|2.9
vrij|1983|93.00|0.52|126.42|1.30|100.86|1.30|19.60|31.40|2.9
vrij|1998|102.21|2.5|133.30|2.5|116.80|2.5|18.75|39.06|2.9
vrij|2010|110.82|2.5|152.78|2.5|112.15|2.5|21.05|37.72|1.8
vrij|2016|92.80|3.5|176.12|4.5|124.00|6.0|19.51|46.08|1.8
twee|1960|66.58|0.15|87.26|0.35|53.60|0.72|20.73|22.92|1.8
twee|1970|61.45|0.17|91.68|0.43|61.56|0.86|11.06|30.19|2.9
twee|1983|61.40|1.30|94.22|1.30|64.40|1.30|14.80|24.23|2.9
twee|1998|68.95|2.5|103.30|2.5|65.12|2.5|19.02|27.22|2.9
twee|2010|68.08|2.5|109.66|2.5|72.60|2.5|11.70|28.26|1.8
twee|2016|66.06|3.5|93.94|4.5|75.85|6.0|0|21.34|1.8
tussen|1935|48.72|0.15|41.58|0.35|42.58|2.0|14.67|19.30|2.9
tussen|1955|44.21|0.15|39.78|0.35|48.00|0.72|0|19.86|2.9
tussen|1970|48.30|0.17|37.67|0.43|55.60|0.86|0|24.98|2.9
tussen|1983|49.15|0.52|37.86|1.30|58.40|1.30|0|18.17|2.9
tussen|1998|54.04|2.5|46.38|2.5|53.19|2.5|15.14|22.37|1.8
tussen|2010|51.48|2.5|41.11|2.5|61.67|2.5|0|19.80|1.8
tussen|2016|52.30|3.5|42.29|4.5|60.24|6.0|10.15|18.00|1.8
hoek|1935|54.15|0.15|86.72|0.35|50.48|0.22|21.80|21.32|2.9
hoek|1955|46.60|0.15|86.02|0.35|48.15|0.85|12.72|20.10|1.8
hoek|1970|50.00|0.17|87.40|0.43|56.53|0.86|0|26.60|2.9
hoek|1983|50.00|0.52|88.70|1.30|58.46|1.30|0|18.82|2.9
hoek|1998|62.03|2.5|103.60|2.5|58.82|2.5|17.33|23.39|2.9
hoek|2010|56.80|2.5|110.98|2.5|59.38|2.5|10.22|26.93|1.8
hoek|2016|55.70|3.5|95.20|4.5|61.60|6.0|0|19.22|1.8`.split('\n').map(r => {
  const a = r.split('|');
  return { wt: a[0], bj: +a[1], vl: +a[2], rvl: +a[3], gv: +a[4], rgv: +a[5], hd: +a[6], rhd: +a[7], pd: +a[8], gl: +a[9], u: +a[10] };
});
// Van isolatiewaarde naar de keuzes in de schets: een gevel onder Rc 1 is een lege spouw, een dak onder Rc 0,5 is niet
// geïsoleerd en onder Rc 3,5 matig, een vloer onder Rc 1 is niet geïsoleerd, U 2,9 is dubbel glas en U 1,8 is HR++.
const schets = (h, extra) => Object.assign({}, E.A_MEER, {
  bj: h.bj, kl: 8, pv: 0, lb: '?', wt: h.wt, pl: 'elders', hb: true, mon: false, meer: true, bo: false, ba: false, ink: true, vn: 'nat', vw: 'ketel',
  gv: h.rgv < 1 ? 'leeg' : 'gevuld', dk: h.rhd < 0.5 ? 'niet' : h.rhd < 3.5 ? 'matig' : 'goed', vl: h.rvl < 1 ? 'niet' : 'goed', gl: h.u >= 2.9 ? 'dubbel' : 'hr',
  ds: 'schuin', dd: h.rhd >= 0.5 && h.rhd < 3.5 ? Math.round(h.rhd / 0.27) : 0, mg: h.gv, md: h.hd + h.pd, mv: h.vl, mgl: h.gl }, extra);
const huis = (wt, bj) => VW.find(h => h.wt === wt && h.bj === bj);
const stap = (r, begin) => r.stappen.find(x => x.t.startsWith(begin));
const volgorde = r => r.stappen.filter(x => x.w !== 'klaar').map(x => x.t);

test('Advies: de 26 grondgebonden voorbeeldwoningen van RVO', () => {
  for (const h of VW) {
    const s = schets(h), r = E.advies(s, NU), naam = `${h.wt} ${h.bj}`;
    // een lege spouw is altijd de eerste stap
    if (s.gv === 'leeg') assert.deepEqual([r.stappen[0].t, r.stappen[0].w], ['Spouwmuur laten vullen', 'nu'], naam);
    // dubbel glas wacht zolang er iets anders te isoleren valt, en een dak met wat isolatie wacht tot het open gaat
    const nuIsoleren = r.stappen.some(x => x.w === 'nu' && /^(Spouwmuur|Dak isoleren|Vloer)/.test(x.t));
    if (s.gl === 'dubbel' && nuIsoleren) assert.equal(stap(r, 'Glas').w, 'later', naam);
    if (s.dk === 'matig') assert.equal(stap(r, 'Dak bijisoleren').w, 'later', naam);
    // de gemeentelijke regeling: gebouwd vóór 1992 met minstens twee bouwdelen die nog kunnen
    if (h.bj < 1992) assert.equal(r.gem, 'ja', naam);
    // de indicatie telt alleen wat nu wordt aangeraden
    if (r.schat) assert.ok(r.schat.isolatie > 0 && r.schat.regels.every(q => r.stappen.some(x => x.k && E.ISDE[x.k].t === q[0] && x.w !== 'later')), naam);
  }
});

test('Advies: volgorde en bedragen voor drie voorbeeldwoningen', () => {
  // hoekwoning van vóór 1946: niets geïsoleerd, dubbel glas. Het dak komt vóór de vloer.
  const oud = E.advies(schets(huis('hoek', 1935)), NU);
  assert.deepEqual(volgorde(oud).slice(0, 2), ['Spouwmuur laten vullen', 'Dak isoleren']);
  assert.ok(volgorde(oud).indexOf('Dak isoleren') < volgorde(oud).indexOf('Vloer of bodem isoleren'));
  assert.equal(stap(oud, 'Vloer').w, 'gauw');
  assert.equal(stap(oud, 'Glas').w, 'later');
  // drie soorten isolatie: het dubbele tarief over de m² van de voorbeeldwoning
  dichtbij(oud.schat.isolatie, 86.72 * 10.5 + (50.48 + 21.80) * 32.5 + 54.15 * 11, 0.01, 'hoekwoning 1935');

  // tussenwoning 1965-1974: lege spouw, 3 cm in het dak, kale vloer, dubbel glas
  const rij = E.advies(schets(huis('tussen', 1970)), NU);
  assert.deepEqual(volgorde(rij).slice(0, 2), ['Spouwmuur laten vullen', 'Vloer of bodem isoleren']);
  dichtbij(rij.schat.isolatie, 37.67 * 10.5 + 48.30 * 11, 0.01, 'tussenwoning 1970');

  // nieuwbouw van 2015-2018: niets te isoleren
  const nieuw = E.advies(schets(huis('vrij', 2016)), NU);
  assert.equal(stap(nieuw, 'Isolatie').w, 'klaar');
  assert.equal(nieuw.schat, null);
});

test('Advies: wat wacht, schuift de rest niet naar achteren', () => {
  // vrijstaand 1992-2005: alleen dubbel glas en een dak op Rc 2,5. Niets om nu te isoleren, dus zonnepanelen zijn de volgende stap.
  const r = E.advies(schets(huis('vrij', 1998)), NU);
  assert.equal(stap(r, 'Glas').w, 'later');
  assert.equal(stap(r, 'Dak bijisoleren').w, 'later');
  assert.equal(stap(r, 'Zonnepanelen leggen').w, 'nu');
  assert.equal(stap(r, 'Isolatie'), undefined);
  // gaan de pannen er toch af, dan gaat het dak wel mee
  assert.equal(stap(E.advies(schets(huis('vrij', 1998), { dv: true }), NU), 'Dak bijisoleren').w, 'nu');
  // enkel glas wacht niet, en kozijnen die aan vervanging toe zijn ook niet
  assert.equal(stap(E.advies(schets(huis('vrij', 1998), { gl: 'enkel' }), NU), 'Glas').w, 'nu');
  assert.equal(stap(E.advies(schets(huis('vrij', 1998), { kz: 'slecht' }), NU), 'Nieuwe kozijnen').w, 'nu');
});

test('Advies: met de gemeentelijke subsidie loont dubbel glas wel', () => {
  // twee-onder-een-kap 1975-1991: gevel en vloer zijn bij de bouw geïsoleerd; open staan het dak (matig) en het dubbele glas
  const h = huis('twee', 1983);
  const voor = E.advies(schets(h), NU);
  assert.equal(voor.gem, 'ja');
  assert.equal(stap(voor, 'Glas').w, 'nu');
  assert.match(stap(voor, 'Glas').sub, /gemeente/);
  assert.ok(stap(voor, 'Glas').rij.some(q => q[0] === 'Gemeente'));
  // na 30 december 2026 is de regeling voorbij en wacht het glas weer
  const na = E.advies(schets(h), new Date(2027, 0, 15));
  assert.equal(na.gem, 'voorbij');
  assert.equal(stap(na, 'Glas').w, 'later');
});

test('Advies: HR en HR+ tellen als glas dat nog beter kan', () => {
  // de gemeentelijke regeling noemt het vervangen van "enkelglas, oud dubbel glas of HR-glas door minimaal HR++ glas"
  const h = huis('twee', 1983);   // gevel en vloer geïsoleerd, dak matig: met het glas erbij twee bouwdelen
  const voor = E.advies(schets(h, { gl: 'hrplus' }), NU);
  assert.equal(voor.gem, 'ja');
  assert.equal(stap(voor, 'Glas').w, 'nu');
  assert.match(stap(voor, 'Glas').sub, /gemeente/);
  // zonder de gemeentelijke subsidie wacht het, net als gewoon dubbel glas; een eigen besparingscijfer is er niet
  const na = stap(E.advies(schets(h, { gl: 'hrplus' }), new Date(2027, 0, 15)), 'Glas');
  assert.equal(na.w, 'later');
  assert.match(na.sub, /^HR of HR\+ vervangen bespaart weinig/);
  assert.match(na.rij.find(q => q[0] === 'Besparing')[1], /minder op dan de ± 75 m³/);
  // enkel glas ernaast: gewoon nu
  assert.equal(stap(E.advies(schets(h, { gl: 'enkel' }), new Date(2027, 0, 15)), 'Glas').w, 'nu');
  // HR++ is klaar: geen glasstap, en met alleen het dak open geen "ja" meer
  const klaar = E.advies(schets(h, { gl: 'hr' }), NU);
  assert.equal(stap(klaar, 'Glas'), undefined);
  assert.equal(klaar.gem, 'misschien');
});

test('Besparing: bij de zoldervloer het getal van de zoldervloer, niet dat van het dak', () => {
  const zolder = stap(E.advies(schets(huis('tussen', 1955), { dk: 'niet', ds: 'zolder' }), NU), 'Zoldervloer');
  const tekst = zolder.rij.find(q => q[0] === 'Besparing')[1];
  assert.match(tekst, /± 140 m³/);
  assert.doesNotMatch(tekst, /320/);
});

test('Kosten: de tabellen van Milieu Centraal, en de terugverdientijd die we eruit rekenen', () => {
  // kosten min de subsidie voor één maatregel is het bedrag dat Milieu Centraal "netto" noemt
  const netto = k => ['tussen', 'hoek', 'twee', 'vrij'].filter(w => E.KOSTEN[k][w]).map(w => E.KOSTEN[k][w][0] - E.KOSTEN[k][w][1]);
  assert.deepEqual(netto('spouw'), [600, 1350, 1450, 2000]);
  assert.deepEqual(netto('vloer'), [1890, 1960, 2550, 3700]);
  assert.deepEqual(netto('bodem'), [1450]);
  assert.deepEqual(netto('dak'), [5150, 5600, 5550, 8500]);
  assert.deepEqual(netto('zolder'), [2950, 3040, 3230, 5240]);
  assert.deepEqual(netto('hr'), [3900, 4150, 4900, 6250]);
  assert.deepEqual(netto('triple'), [16700, 17600, 19300, 24600]);
  assert.deepEqual(netto('gevelBuiten'), [9200, 21250, 22150, 31400]);
  // die subsidie klopt met onze eigen ISDE-som over het geveloppervlak dat Milieu Centraal noemt (39, 88, 90 en 129 m²)
  for (const [w, m2] of [['tussen', 39], ['hoek', 88], ['twee', 90], ['vrij', 129]]) {
    dichtbij(isde({ spouw: m2 }).isolatie, E.KOSTEN.spouw[w][1], 30, `spouw ${w}`);
    dichtbij(isde({ gevel: m2 }).isolatie, E.KOSTEN.gevelBuiten[w][1], 60, `gevel ${w}`);
  }
  // in het advies, voor de tussenwoning van 1965-1974: kosten, bedrag na subsidie en de jaren
  const r = E.advies(schets(huis('tussen', 1970)), NU);
  const kost = begin => stap(r, begin).rij.find(q => q[0] === 'Kosten')[1];
  assert.match(kost('Spouwmuur'), /€ 800 .*€ 600\. .*± 2,5 jaar/);
  assert.match(kost('Vloer'), /€ 2\.150 .*± 17 jaar/);
  assert.match(kost('Glas'), /€ 4\.400 .*± 44 jaar/);
});

test('Advies: wat alleen bij onderhoud loont, wacht daarop', () => {
  const h = huis('hoek', 1935);
  // een plat dak: de kosten zitten in de dakbedekking, dus pas als die vervangen wordt
  const plat = E.advies(schets(h, { ds: 'plat' }), NU);
  assert.equal(stap(plat, 'Plat dak').w, 'later');
  assert.match(stap(plat, 'Plat dak').rij.find(q => q[0] === 'Kosten')[1], /€ 19\.000 .*dakbedekking/);
  assert.equal(stap(E.advies(schets(h, { ds: 'plat', dv: true }), NU), 'Plat dak').w, 'nu');
  // een gevel zonder spouw: 40% meer besparing dan bij een spouwmuur, maar € 23.000 aan de buitenkant
  const massief = stap(E.advies(schets(h, { gv: 'massief' }), NU), 'Gevel isoleren');
  assert.equal(massief.w, 'later');
  assert.match(massief.rij.find(q => q[0] === 'Besparing')[1], /± 530 m³ .*± 742 m³/);
  assert.match(massief.rij.find(q => q[0] === 'Kosten')[1], /€ 23\.000 .*± 21 jaar/);
});

test('Advies: bij "weet ik niet" een tip op bouwjaar (bouwregels volgens RVO)', () => {
  const tips = bj => Object.fromEntries(stap(E.advies(schets(huis('tussen', 1970), { bj, gv: '?', dk: '?', vl: '?', gl: '?' }), NU), 'Uitzoeken').rij);
  assert.match(tips(1960).Dak, /^Vóór 1965 golden er geen eisen/);
  assert.match(tips(1970).Dak, /^Voor huizen van 1965 tot 1975 golden wel eisen/);
  assert.match(tips(1970).Vloer, /^Tot 1983 hoefde de vloer/);
  assert.match(tips(1970).Glas, /^Tot 1979 was dubbel glas niet verplicht/);
  assert.match(tips(1985).Dak, /Rc 1,3, vanaf 1988 Rc 2,0/);
  assert.match(tips(1985).Vloer, /^Vanaf 1983 is de vloer/);
  assert.match(tips(1985).Glas, /^Vanaf 1979 was dubbel glas in de woonkamer verplicht/);
  assert.match(tips(1998).Dak, /Rc 2,5/);
  assert.match(tips(2014).Dak, /Rc 3,5/);
  assert.match(tips(1998).Bron, /Voorbeeldwoningen 2022 van RVO/);
  // zonder bouwjaar alleen het praktische deel
  assert.match(tips(0).Dak, /^Kijk op zolder/);
  assert.equal(tips(0).Bron, undefined);
});

// een rechthoekig pand met de linkeronderhoek op (x, y), b meter breed en d meter diep
const pand = (x, y, b = 6, d = 9, n = 1) => ({ n, st: 'Pand in gebruik', r: [[[x, y], [x + b, y], [x + b, y + d], [x, y + d], [x, y]]] });

test('Soort woning: buren tellen zoals het CBS', () => {
  const a = pand(0, 0), b = pand(6, 0), c = pand(12, 0), d = pand(18, 0);
  assert.equal(E.gedeeldeLengte(a.r, b.r), 9);
  // een zijmuur die schuin getekend is (van 0 tot 30 cm ernaast): het deel binnen 15 cm telt, de helft van 9 m
  const scheef = { n: 1, st: 'Pand in gebruik', r: [[[6, 0], [12, 0], [12, 9], [6.3, 9], [6, 0]]] };
  assert.ok(Math.abs(E.gedeeldeLengte(a.r, scheef.r) - 4.5) < 0.01);
  assert.equal(E.soortWoning(a, [a, scheef]), 'twee');
  // een pand dat 20 cm verderop staat deelt niets
  assert.equal(E.gedeeldeLengte(a.r, pand(6.2, 0).r), 0);
  assert.equal(E.soortWoning(a, [a, pand(100, 0)]), 'vrij');
  assert.equal(E.soortWoning(a, [a, b]), 'twee');
  assert.deepEqual([a, b, c].map(p => E.soortWoning(p, [a, b, c])), ['hoek', 'tussen', 'hoek']);
  assert.deepEqual([a, b, c, d].map(p => E.soortWoning(p, [a, b, c, d])), ['hoek', 'tussen', 'tussen', 'hoek']);
  // het voorbeeld van het CBS: een garage zonder adres maakt van twee vrijstaande huizen geen twee-onder-een-kap
  assert.equal(E.soortWoning(a, [a, pand(6, 0, 3, 6, 0), pand(9, 0)]), 'vrij');
  // een kier van 10 cm telt als aaneengesloten, 30 cm niet meer
  assert.equal(E.soortWoning(a, [a, pand(6.1, 0)]), 'twee');
  assert.equal(E.soortWoning(a, [a, pand(6.3, 0)]), 'vrij');
  // alleen een hoekpunt of een halve meter gemeen: geen buren
  assert.equal(E.soortWoning(a, [a, pand(6, 9)]), 'vrij');
  assert.equal(E.soortWoning(a, [a, pand(6, 8.5)]), 'vrij');
  // geschakeld via de garage (5 m gedeeld) is voor het CBS een gewone buur
  assert.equal(E.soortWoning(a, [a, pand(6, 4)]), 'twee');
  // een pand dat nog gebouwd wordt telt niet mee
  assert.equal(E.soortWoning(a, [a, Object.assign(pand(6, 0), { st: 'Bouw gestart' })]), 'vrij');
  // linksom of rechtsom getekend maakt niet uit
  const om = pand(6, 0); om.r[0].reverse();
  assert.equal(E.soortWoning(a, [a, om]), 'twee');
});

test('Rekenhulp: 2027, gedeelde maxima, ventilatie en de gemeente', () => {
  // de bedragen van 2027 (Staatscourant 2026, 40906)
  const j27 = v => E.bereken(Object.assign({ jaar: 2027 }, v), NU);
  assert.equal(j27({ spouw: 50 }).isolatie, 50 * 6);
  assert.equal(j27({ hr: 10 }).isolatie, 10 * 30);
  assert.equal(j27({ triple: 10 }).isolatie, 10 * 55);
  assert.equal(j27({ wp: true, kw: 5, appp: true, slim: true }).wp, 1025 + 5 * 120 + 250 + 200);
  // dak en zolder delen 200 m², vloer en bodem 130 m², al het glas 45 m²; het duurste telt eerst
  const m2 = v => isde(v).regels.map(r => r[1].split(' m²')[0]);
  assert.deepEqual(m2({ dak: 150, zolder: 150 }), ['150', '50']);
  assert.deepEqual(m2({ vloer: 100, bodem: 100 }), ['100', '30']);
  assert.deepEqual(m2({ triple: 30, hr: 30 }), ['30', '15']);
  // het minimum geldt voor de groep: 12 m² dak en 12 m² zoldervloer halen samen de 20 m²
  assert.equal(isde({ dak: 12 }).isolatie, 0);
  assert.equal(isde({ dak: 12, zolder: 12 }).isolatie, 2 * 0 + 12 * 16.25 + 12 * 4);
  // ventilatie alleen samen met isolatie
  assert.equal(isde({ vent: true }).vent, 0);
  assert.equal(isde({ vent: true, vloer: 40 }).vent, 400);
  // de gemeente: 100% van de kosten tot € 1.800, tot en met 30 december 2026
  const gem = (v, nu) => E.bereken(Object.assign({ jaar: 2026, hb: true, spouw: 50 }, v), nu);
  assert.equal(gem({ kosten: 3000 }, NU).gemeente, 1800);
  assert.equal(gem({ kosten: 900 }, NU).gemeente, 900);
  assert.equal(gem({ kosten: 3000 }, new Date(2026, 11, 30, 12)).gemeente, 1800);
  const na = gem({ kosten: 3000 }, new Date(2026, 11, 31, 12));
  assert.equal(na.gemeente, 0);
  assert.ok(na.meld.some(m => /vervallen/.test(m[2])));
});

test('Advies: de indicatie is wat de Rekenhulp met dezelfde m² geeft', () => {
  const h = huis('tussen', 1970);
  // spouw 50 m² en enkel glas van 2 m² (onder het minimum van 3 m²): geen tweede maatregel, dus niet dubbel
  const r = E.advies(schets(h, { dk: 'goed', vl: 'goed', gl: 'enkel', mg: 50, mgl: 2 }), NU);
  assert.equal(r.schat.dubbel, false);
  assert.equal(r.schat.isolatie, isde({ spouw: 50, hr: 2 }).isolatie);
  assert.match(stap(r, 'Spouwmuur').rij.find(q => q[0] === 'Indicatie')[1], /50 m² × € 5,25\)\./);
  assert.match(stap(r, 'Glas').rij.find(q => q[0] === 'Indicatie')[1], /Minder dan het minimum van 3 m²/);
  // ook als de tweede soort nog geen maat heeft
  assert.equal(E.advies(schets(h, { dk: 'goed', gl: 'hr', mg: 50, mv: 0 }), NU).schat.dubbel, false);
  // de spouwmuur krijgt het tarief van het jaar waarin hij gevuld wordt
  const spouw = (nu) => stap(E.advies(schets(h, { dk: 'goed', vl: 'goed', gl: 'hr', mg: 50 }), nu), 'Spouwmuur').rij.find(q => q[0] === 'Indicatie')[1];
  assert.match(spouw(NU), /± € 263 ISDE .*Wordt de muur in 2027 gevuld, dan is het ± € 300\./);
  assert.match(spouw(new Date(2027, 2, 1)), /± € 300 ISDE \(50 m² × € 6,00\)\.$/);
  // woningen van 2019 of later krijgen geen ISDE: dan ook geen bedrag
  const nieuw = E.advies(schets(h, { bj: 2020, dk: 'goed', vl: 'goed', gl: 'dubbel', kz: 'slecht', mgl: 20 }), NU);
  assert.equal(nieuw.schat, null);
  assert.ok(nieuw.meld.some(m => /Geen ISDE voor woningen van 2019/.test(m[1])));
});

test('Advies: label, appartement, kozijnen en de regel over de gemeente', () => {
  const h = huis('twee', 1998);   // van na 1992: alleen het label telt voor de gemeente
  const met = extra => E.advies(schets(h, Object.assign({ dk: 'goed', vl: 'niet', gl: 'hr' }, extra)), NU);
  assert.equal(met({ lb: 'E' }).gem, 'ja');
  assert.equal(met({ lb: 'B' }).gem, 'nee');
  assert.equal(met({ lb: '' }).gem, 'nee');          // een label dat niet bestaat is geen D-G
  assert.equal(met({ lb: 'E', vl: 'goed' }).gem, 'klaar');
  assert.equal(met({ lb: 'E', hb: false }).gem, 'nee');
  // appartement: isolatie loopt via de VvE, en geen stap die om een offerte voor een hybride vraagt
  const app = met({ wt: 'app', lb: 'E', kl: 14 });
  assert.equal(app.gem, 'vve');
  assert.equal(app.stappen[0].t, 'Isolatie via de VvE');
  assert.ok(stap(app, 'Verwarming: overleg met de VvE'));
  assert.equal(stap(app, 'Offerte vragen'), undefined);
  // kozijnen die aan vervanging toe zijn gaan voor, ook als het glas alleen boven zit
  assert.equal(stap(met({ gl: 'enkel', gw: 'boven', kz: 'slecht' }), 'Nieuwe kozijnen').w, 'nu');
  assert.equal(stap(met({ gl: 'enkel', gw: 'boven' }), 'Glas').w, 'later');
  // de regel over de gemeente staat bij een stap waar subsidie op kan, niet bij "eerst laten meten"
  const smal = E.advies(schets(huis('hoek', 1935), { sb: 4 }), NU);
  assert.equal(stap(smal, 'Spouwmuur: eerst laten meten').rij.some(q => q[0] === 'Gemeente'), false);
  assert.ok(stap(smal, 'Dak isoleren').rij.some(q => q[0] === 'Gemeente'));
});

test('Advies: de natuurkalender voor de spouwmuur', () => {
  const natuur = maand => stap(E.advies(schets(huis('tussen', 1970)), new Date(2027, maand - 1, 15)), 'Spouwmuur').rij.find(q => q[0] === 'Natuur')[1];
  for (const m of [11, 12, 1, 2]) assert.match(natuur(m), /winterrust/, 'maand ' + m);
  for (const m of [4, 5, 6, 7]) assert.match(natuur(m), /kraamtijd/, 'maand ' + m);
  for (const m of [3, 8, 9, 10]) assert.match(natuur(m), /^Nu kan het/, 'maand ' + m);
});

test('Advies: de bedragen in de teksten zijn die van de tabellen', () => {
  // De teksten noemen de bedragen opnieuw. Verandert een tabel (ISDE, WP) zonder de tekst, dan valt dat hier op.
  const geld = x => '€ ' + x.toLocaleString('nl-NL', { minimumFractionDigits: Number.isInteger(x) ? 0 : 2 });
  const per = (k, jaar) => (typeof E.ISDE[k].e === 'object' ? E.ISDE[k].e[jaar] : E.ISDE[k].e);
  const gevallen = [
    [{}, 'Spouwmuur', 'spouw'], [{ ds: 'schuin', dk: 'niet' }, 'Dak isoleren', 'dak'], [{ ds: 'zolder', dk: 'niet' }, 'Zoldervloer', 'zolder'],
    [{ vh: 50 }, 'Vloer', 'vloer'], [{ vh: 25 }, 'Bodem', 'bodem'], [{ kz: 'goed', gl: 'enkel' }, 'HR++ glas', 'hr'],
    [{ kz: 'slecht' }, 'Nieuwe kozijnen', 'triple'], [{ gv: 'massief' }, 'Gevel isoleren', 'gevel']];
  for (const jaar of [2026, 2027]) for (const [extra, begin, k] of gevallen) {
    const tekst = stap(E.advies(schets(huis('hoek', 1935), extra), new Date(jaar, 8, 1)), begin).rij.find(q => q[0] === 'Subsidie')[1];
    assert.ok(tekst.includes(geld(per(k, jaar)) + ' per m²'), `${begin} ${jaar}: ${geld(per(k, jaar))} staat niet in "${tekst}"`);
    assert.ok(tekst.includes('Minimaal ' + E.ISDE[k].min + ' m²'), `${begin} ${jaar}: minimum`);
    // in 2026 staat het bedrag van 2027 er ook bij
    if (jaar === 2026 && typeof E.ISDE[k].e === 'object') assert.ok(tekst.includes(geld(per(k, 2027))), `${begin}: bedrag 2027`);
  }
  const wp = jaar => stap(E.advies(schets(huis('hoek', 1935), { kl: 14 }), new Date(jaar, 8, 1)), 'Offerte vragen').rij.find(q => q[0] === 'Subsidie')[1];
  for (const w of [E.WP[2026], E.WP[2027]]) assert.ok(wp(2026).includes(geld(w.kw) + ' per kW') && wp(2026).includes('+ ' + geld(w.appp) + ' bij A+++'), 'warmtepomp 2026');
  assert.ok(wp(2026).includes(geld(E.WP[2026].start)) && wp(2026).includes('+ ' + geld(E.WP[2027].slim) + ' voor een slim toestel'));
  assert.ok(wp(2027).includes(geld(E.WP[2027].start) + ' + ' + geld(E.WP[2027].kw) + ' per kW') && !wp(2027).includes(geld(E.WP[2026].kw)));
  // en de tabel met subsidies op de pagina noemt dezelfde bedragen
  const pagina = require('node:fs').readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
  for (const k in E.ISDE) for (const jaar of [2026, 2027]) assert.ok(pagina.includes(geld(per(k, jaar))), `pagina: ${k} ${jaar} ${geld(per(k, jaar))}`);
  for (const b of [E.WP[2026].start, E.WP[2026].kw, E.WP[2027].kw]) assert.ok(pagina.includes(geld(b)), 'pagina: warmtepomp ' + b);
});

test('Opzoeken: maten uit de 3D BAG en het appartement', () => {
  // 80% van begane grond en dak; van de buitenmuur 45% bij een tussenwoning en 60% bij de rest
  const drie = { b3_opp_grond: 60, b3_opp_dak_schuin: 70, b3_opp_dak_plat: 10, b3_opp_buitenmuur: 100 };
  assert.deepEqual(pick(E.matenUitPand(drie, 'tussen')), { vloer: 48, dak: 64, gevel: 45, platDak: false });
  assert.deepEqual(pick(E.matenUitPand(drie, 'hoek')), { vloer: 48, dak: 64, gevel: 60, platDak: false });
  // plat dak vanaf 80% plat
  assert.equal(E.matenUitPand({ b3_opp_dak_schuin: 20, b3_opp_dak_plat: 80 }, 'vrij').platDak, true);
  assert.equal(E.matenUitPand({ b3_opp_dak_schuin: 21, b3_opp_dak_plat: 79 }, 'vrij').platDak, false);
  // wat de 3D BAG niet heeft, blijft leeg
  assert.deepEqual(pick(E.matenUitPand({}, 'vrij')), { vloer: 0, dak: 0, gevel: 0, platDak: false });
  // meer dan één verblijfsobject in het pand: een appartement, wat de buren ook zijn
  assert.equal(E.soortWoning(pand(0, 0, 6, 9, 17), [pand(6, 0)]), 'app');
});
const pick = m => ({ vloer: m.vloer, dak: m.dak, gevel: m.gevel, platDak: m.platDak });

// De lijst met taken: wat je regelt, waar en wanneer. De gang van zaken komt van het aanvraagportaal van de gemeente
// (nip.duurzaambouwloket.nl/hardenberg), de regeling (CVDR714145, artikel 6 tot en met 9) en RVO (ISDE isolatie), 28 november 2026.
const lijst = (extra, nu = NU, h = huis('tussen', 1970)) => E.advies(schets(h, extra), nu).lijst;
const taak = (l, id) => l.find(x => x.id === id);

test('Jouw lijst: de taken in volgorde, met de maten en de datum van dit huis', () => {
  // tussenwoning 1965-1974: lege spouw en kale vloer nu, glas en dak later; ketel van 8 jaar, geen panelen
  const l = lijst();
  assert.deepEqual(l.map(x => x.id), ['loket', 'gem', 'off_spouw_vloer', 'leen_spouw_vloer', 'uitv_spouw_vloer', 'isde_spouw_vloer', 'pv']);
  assert.deepEqual(l.filter(x => x.w !== 'nu').map(x => x.id), ['pv']);
  assert.equal(taak(l, 'gem').wn, 'uiterlijk 30 december 2026 (nog 33 dagen)');
  assert.match(taak(l, 'gem').d, /route voor meer dan één maatregel/);
  assert.equal(taak(l, 'off_spouw_vloer').t, 'Vraag offertes aan: spouwmuur laten vullen (± 38 m²) en vloer of bodem isoleren (± 48 m²)');
  assert.match(taak(l, 'off_spouw_vloer').d, /meldcode .*Natuurvriendelijk Isoleren.*binnen 24 maanden.*ventilatie.*€ 400/);
  assert.match(taak(l, 'leen_spouw_vloer').d, /rente 0%/);
  // 28 november is winterrust: de spouwmuur wacht, de vloer niet
  assert.match(taak(l, 'uitv_spouw_vloer').d, /^De spouwmuur kan pas vanaf maart/);
  assert.equal(taak(l, 'uitv_spouw_vloer').wn, 'zodra het kan');
  // het bedrag is dat van de Rekenhulp voor deze twee maatregelen
  assert.match(taak(l, 'isde_spouw_vloer').d, new RegExp('± € ' + Math.round(isde({ spouw: 37.67, vloer: 48.30 }).isolatie) + ', met het dubbele tarief'));
});

test('Jouw lijst: de route bij de gemeente hangt af van wat je laat doen', () => {
  // één maatregel die het loket kan regelen
  const een = lijst({ vl: 'goed' });
  assert.match(taak(een, 'gem').d, /kan het loket een isolatiebedrijf voor je regelen/);
  assert.equal(taak(een, 'uitv_spouw').wn, 'vanaf maart');
  assert.doesNotMatch(taak(een, 'isde_spouw').d, /dubbele/);
  // triple glas in nieuwe kozijnen regelt het loket niet; zonder tweede bouwdeel is de subsidie niet zeker: eerst het label
  const triple = lijst({ gv: 'gevuld', vl: 'goed', dk: 'goed', gl: 'enkel', kz: 'slecht' });
  assert.deepEqual(triple.map(x => x.id).slice(0, 4), ['loket', 'label', 'gem', 'off_triple']);
  assert.match(taak(triple, 'gem').t, /^Kijk of je de gemeentelijke subsidie krijgt/);
  assert.match(taak(triple, 'gem').d, /Daarna kies je hoe je meedoet/);
  assert.match(taak(triple, 'off_triple').d, /uiterlijk 31 december 2026: dan houd je € 111 per m²/);
  // label D tot en met G bij een huis van 1992 of later: het portaal noemt een bouwjaar dat niet in de regeling staat
  const jong = lijst({ lb: 'E' }, NU, huis('twee', 1998));
  assert.match(taak(jong, 'gem').d, /voor 1992 gebouwd/);
  assert.doesNotMatch(taak(lijst({ lb: 'E' }), 'gem').d, /voor 1992 gebouwd/);
});

test('Jouw lijst: wat niet geldt staat er niet op', () => {
  // na 30 december 2026 is er geen gemeentelijke aanvraag meer, de rest blijft
  const na = lijst({}, new Date(2027, 0, 15));
  assert.deepEqual(na.map(x => x.id), ['loket', 'off_spouw_vloer', 'leen_spouw_vloer', 'uitv_spouw_vloer', 'isde_spouw_vloer', 'pv']);
  assert.doesNotMatch(taak(na, 'uitv_spouw_vloer').d, /portaal/);
  assert.match(taak(na, 'pv').d, /^Salderen is gestopt/);
  // woning van 2019 of later: geen ISDE, dus geen aanvraag en geen meldcode
  const nieuw = lijst({ bj: 2020, gv: 'gevuld', vl: 'goed', dk: 'goed', gl: 'dubbel', kz: 'slecht', lb: 'A' });
  assert.equal(nieuw.some(x => x.id.startsWith('isde')), false);
  assert.doesNotMatch(taak(nieuw, 'off_triple').d, /meldcode|ISDE|31 december/);
  // geen koopwoning in Hardenberg: geen loket van de gemeente en geen gemeentelijke subsidie
  assert.deepEqual(lijst({ hb: false }).map(x => x.id), ['off_spouw_vloer', 'leen_spouw_vloer', 'uitv_spouw_vloer', 'isde_spouw_vloer', 'pv']);
  // appartement: alles loopt via de VvE
  assert.deepEqual(lijst({ wt: 'app' }).map(x => x.id), ['vve']);
  // boven € 60.000 kost lenen rente
  assert.match(taak(lijst({ ink: false }), 'leen_spouw_vloer').d, /4,32 – 4,77%/);
});

test('Jouw lijst: uitzoeken, monument, en wat er na de isolatie komt', () => {
  // wat je niet weet eerst uitzoeken; een monument begint bij de gemeente
  const vaag = lijst({ dk: '?', gl: '?', mon: true });
  assert.deepEqual(vaag.map(x => x.id).slice(0, 3), ['mon', 'loket', 'uitzoek']);
  assert.equal(taak(vaag, 'uitzoek').t, 'Zoek uit wat er al geïsoleerd is: het dak, het glas');
  // drie maatregelen: de derde komt daarna
  const drie = lijst({}, NU, huis('hoek', 1935));
  assert.equal(taak(drie, 'straks_vloer').t, 'Plan daarna: vloer of bodem isoleren');
  assert.equal(taak(drie, 'straks_vloer').w, 'straks');
  assert.match(taak(drie, 'off_spouw_dak').d, /Kies voor de spouwmuur en het dak een bedrijf/);
  // alles geïsoleerd: de panelen en de oude ketel zijn dan voor nu
  const klaar = lijst({ kl: 14 }, NU, huis('vrij', 2016));
  assert.deepEqual(klaar.map(x => [x.id, x.w]), [['loket', 'nu'], ['pv', 'nu'], ['ketel', 'nu']]);
  assert.match(taak(klaar, 'ketel').d, /14 jaar.*meldcode.*40 dB.*31 december 2026/);
  // liggen de panelen er al, dan is de boiler de volgende; met een warmtenet in beeld eerst navragen
  const zon = lijst({ kl: 14, pv: 10, pl: 'balkbrug' }, NU, huis('vrij', 2016));
  assert.deepEqual(zon.map(x => x.id), ['loket', 'boiler', 'ketel']);
  assert.match(taak(zon, 'ketel').d, /warmtenet/);
  // niets meer te doen: geen lijst
  assert.deepEqual(lijst({ pv: 10, bo: true, ba: true, vw: 'hybride', vn: 'co2' }, NU, huis('vrij', 2016)), []);
});

test('Jouw lijst: de links zijn links die ook op de pagina staan', () => {
  // een nieuwe link in de lijst moet eerst op de pagina staan, bij de bronnen die daar zijn nagelopen
  const pagina = require('node:fs').readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8');
  const alle = [lijst(), lijst({ gv: 'gevuld', vl: 'goed', dk: 'goed', gl: 'enkel', kz: 'slecht' }), lijst({ dk: '?', mon: true }), lijst({ kl: 14, pv: 10 }, NU, huis('vrij', 2016)), lijst({ wt: 'app' })].flat();
  const links = new Set(alle.flatMap(x => (x.d + ' ' + x.waar).match(/href="[^"]+"/g) || []));
  assert.ok(links.size >= 7, 'verwacht minstens zeven verschillende links, gevonden ' + links.size);
  for (const l of links) assert.ok(pagina.includes(l), l + ' staat niet op de pagina');
  // en de vinkjes kunnen in de link: een id heeft alleen kleine letters, cijfers en lage streepjes
  for (const x of alle) assert.match(x.id, /^[a-z0-9_]+$/);
});

test('De pagina laadt deze versie van engine.js', () => {
  // Cloudflare laat browsers een .js-bestand vier uur bewaren, terwijl de pagina zelf altijd vers is. Zonder versie in de
  // scripttag draait een nieuwe pagina dan met een oude engine.js en loopt hij vast. Na een wijziging in engine.js: neem de
  // regel uit de melding hieronder over in index.html.
  const fs = require('node:fs'), pad = require('node:path'), crypto = require('node:crypto');
  const tekst = f => fs.readFileSync(pad.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n');
  const tag = `<script src="engine.js?v=${crypto.createHash('sha256').update(tekst('engine.js')).digest('hex').slice(0, 8)}"></script>`;
  assert.ok(tekst('index.html').includes(tag), 'zet in index.html: ' + tag);
});
