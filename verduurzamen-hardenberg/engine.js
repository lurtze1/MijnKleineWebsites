// Rekenregels en advieslogica van "Huis verduurzamen in Hardenberg". Het scherm staat in index.html; de teksten van het advies staan
// hier, met hun links (go). In de browser zijn dit gewone globale namen; node --test verduurzamen-hardenberg/engine.test.js rekent
// ze na met openbare voorbeeldhuizen.
const nl = (x, d) => x.toLocaleString("nl-NL", {minimumFractionDigits:d, maximumFractionDigits:d});
const eur = x => "€ " + nl(Math.round(x), 0);
const kort = x => nl(x, 1).replace(",0", "");   // hooguit één decimaal: 12,5 maar 12
const nogDagen = d => "nog " + d + (d === 1 ? " dag" : " dagen");

// ---------- regels als data ----------
const ISDE = {
  // €/m² bij één maatregel; verdubbelt bij 2+ maatregelen of combinatie met warmtepomp/zonneboiler
  spouw:{t:"Spouwmuur",e:{2026:5.25,2027:6},min:10,max:170,g:"spouw"}, // € 6 bij uitvoering vanaf 1-1-2027: de datum van uitvoering telt, niet de offerte
  gevel:{t:"Gevel",e:20.25,min:10,max:170,g:"gevel"},
  dak:{t:"Dak",e:16.25,min:20,max:200,g:"dak"},
  zolder:{t:"Zolder-/vlieringvloer",e:4,min:20,max:130,g:"dak"},
  vloer:{t:"Vloer",e:5.5,min:20,max:130,g:"vloer"},
  bodem:{t:"Bodem",e:3,min:20,max:130,g:"vloer"},
  // triple vóór HR++: het gedeelde maximum van 45 m² glas gaat eerst naar het hoogste tarief
  triple:{t:"Triple glas in nieuw kozijn",e:{2026:111,2027:55},min:3,max:45,g:"glas"},
  hr:{t:"HR++ glas",e:{2026:25,2027:30},min:3,max:45,g:"glas"},
};
// dak+zolder, vloer+bodem en al het glas delen één maximum (art. 4.5.4); het duurste onderdeel staat in ISDE steeds eerst
const GROEP = {dak:[200,"voor dak en zolder samen"], vloer:[130,"voor vloer en bodem samen"], glas:[45,"glas in totaal"]};
const WP = {2026:{start:1025,kw:225,appp:200,slim:0}, 2027:{start:1025,kw:120,appp:250,slim:200}};
const VENT = 400, ZB = [300,1750], GEMEENTE_MAX = 1800, GEMEENTE_EIND = new Date(2026,11,30,23,59,59); // de regeling vervalt óp 31 december: 30 december is de laatste dag

// v: de invoer van de Rekenhulp; nu: de datum (bepaalt of de gemeentelijke regeling nog loopt)
function bereken(v, nu = new Date()){
  const jaar = v.jaar === 2027 ? 2027 : 2026;
  const m2 = {}, groep = {};
  for (const k in ISDE){ m2[k] = Math.max(0, v[k] || 0); groep[ISDE[k].g] = (groep[ISDE[k].g] || 0) + m2[k]; }
  // het minimum geldt per groep (dak+zolder, vloer+bodem, al het glas samen)
  const telt = k => m2[k] > 0 && groep[ISDE[k].g] >= ISDE[k].min;
  const groepen = new Set(Object.keys(ISDE).filter(telt).map(k => ISDE[k].g));
  const dubbel = groepen.size >= 2 || (groepen.size >= 1 && !!(v.wp || v.zb));
  const regels = [], meld = [];
  let isolatie = 0; const over = {dak:GROEP.dak[0], vloer:GROEP.vloer[0], glas:GROEP.glas[0]};
  for (const k in ISDE){
    if (!m2[k]) continue;
    const r = ISDE[k];
    if (!telt(k)){ meld.push(["warn", r.t + ": te weinig m²", "Minimaal " + r.min + " m² nodig voor ISDE."]); continue; }
    const eigen = Math.min(m2[k], r.max); let opp = eigen;
    if (r.g in over){ opp = Math.min(opp, over[r.g]); over[r.g] -= opp; }
    if (opp < m2[k]) meld.push(["warn", r.t + ": maximum bereikt", opp < eigen || r.g === "glas" ? "ISDE vergoedt maximaal " + GROEP[r.g][0] + " m² " + GROEP[r.g][1] + "; er is gerekend met " + kort(opp) + " m²." : "ISDE vergoedt maximaal " + r.max + " m²; daarmee is gerekend."]);
    if (!opp) continue;
    const tarief = (typeof r.e === "object" ? r.e[jaar] : r.e) * (dubbel ? 2 : 1);
    const b = opp * tarief; isolatie += b;
    regels.push([r.t, kort(opp) + " m² × € " + nl(tarief, 2), b]);
    if (k === "spouw" && jaar === 2026) meld.push(["ok", "Spouwmuur: € 6 bij uitvoering in 2027", "Hier is met € 5,25 per m² gerekend. Wordt de spouwmuur op of na 1 januari 2027 gevuld, dan is het € 6 (bij twee maatregelen € 12), ook als de offerte uit 2026 is."]);
  }
  let vent = 0, wp = 0;
  if (v.vent){
    if (groepen.size) { vent = VENT; regels.push(["Ventilatie", "vast bedrag", vent]); }
    else meld.push(["warn", "Ventilatie zonder isolatie", "De € 400 krijg je alleen samen met een isolatiemaatregel."]);
  }
  if (v.wp){
    const w = WP[jaar], kw = v.kw > 0 ? Math.min(v.kw, 70) : 5;
    if (v.kw > 70) meld.push(["warn", "Vermogen boven 70 kW", "Deze formule geldt tot en met 70 kW; daarmee is gerekend. Daarboven gelden andere bedragen."]);
    if (!(v.kw > 0)) meld.push(["warn", "Vermogen niet ingevuld", "Gerekend met 5 kW. Gebruik het subsidiabele vermogen van de meldcodelijst van RVO; dat wijkt soms af van het typeplaatje."]);
    wp = w.start + kw * w.kw + (v.appp ? w.appp : 0) + (v.slim ? w.slim : 0);
    regels.push(["Warmtepomp " + kort(kw) + " kW", "€ " + nl(w.start, 0) + " + " + kort(kw) + " × € " + w.kw + (v.appp ? " + € " + w.appp : "") + (v.slim && w.slim ? " + € " + w.slim : ""), wp]);
    if (v.slim && !w.slim) meld.push(["warn", "Slim-bonus bestaat pas in 2027", "In 2026 krijg je geen extra bedrag voor een slimme warmtepomp."]);
  }
  const isde = isolatie + vent + wp;
  let gemeente = 0;
  if (v.hb && groepen.size){
    if (nu > GEMEENTE_EIND) meld.push(["warn", "Gemeentelijke subsidie niet meegerekend", "De regeling is op 31 december 2026 vervallen. Vraag het Energieloket (085 023 22 22) naar een vervolg."]);
    else if (jaar === 2027) meld.push(["no", "Gemeentelijke subsidie niet meegerekend", "De regeling vervalt op 31 december 2026. Vraag hem uiterlijk 30 december aan; uitvoeren mag daarna 12 maanden."]);
    else if (!(v.kosten > 0)) meld.push(["warn", "Vul de kosten in", "De gemeente vergoedt 100% van de isolatiekosten tot € 1.800. Zonder bedrag kan dit niet worden meegerekend."]);
    else gemeente = Math.min(GEMEENTE_MAX, v.kosten);
  } else if (v.hb && v.kosten > 0 && jaar === 2026) {
    meld.push(["warn", "Gemeentelijke subsidie niet meegerekend", "Vul de m² in van wat je laat isoleren. De gemeente hanteert dezelfde minimumoppervlakten als de ISDE."]);
  }
  if (dubbel) meld.push(["ok", "Isolatiesubsidie verdubbeld", groepen.size >= 2 ? "Je doet twee of meer isolatiemaatregelen. Ze moeten binnen 24 maanden na elkaar uitgevoerd zijn." : "Eén isolatiemaatregel plus warmtepomp of zonneboiler binnen 24 maanden telt ook."]);
  else if (groepen.size === 1) meld.push(["warn", "Eén maatregel erbij verdubbelt dit", "Met een tweede isolatiemaatregel (of een warmtepomp/zonneboiler) binnen 24 maanden wordt de isolatiesubsidie " + eur(isolatie * 2) + " in plaats van " + eur(isolatie) + "."]);
  if (v.zb) meld.push(["ok", "Zonneboiler", "Daar komt nog gemiddeld " + eur(ZB[0]) + " tot " + eur(ZB[1]) + " ISDE bij, afhankelijk van collector en vat. Niet in het totaal opgenomen."]);
  if (v.kosten > 0 && isolatie + gemeente > v.kosten) meld.push(["warn", "Subsidie samen hoger dan de kosten", "De gemeente vergoedt nooit meer dan de factuur, en volgens het aanvraagportaal krijg je nooit meer subsidie dan je zelf hebt betaald. Komen de ISDE en de gemeentelijke subsidie samen boven de kosten (" + eur(v.kosten) + ") uit, reken dan niet op beide bedragen volledig; vraag het na bij het Energieloket."]);
  meld.push(v.ink ? ["ok", "Lenen tegen 0%", "Met een verzamelinkomen onder € 60.000 leen je de rest renteloos bij het Warmtefonds (€ 1.000 – € 29.000)."]
                  : ["warn", "Lenen kost rente", "Boven € 60.000 verzamelinkomen rekent het Warmtefonds een vaste rente van 4,32 – 4,77% (27 november 2026)."]);
  return {regels, isolatie, vent, wp, isde, gemeente, totaal: isde + gemeente, dubbel, meld};
}

// de extra vragen achter "Ik weet meer", met de waarde die geldt zolang dat vinkje uit staat
const A_MEER = {sb:0, mg:0, dd:0, md:0, vh:0, mv:0, mgl:0, gas:0, ds:"?", vs:"?", gw:"?", kz:"?", af:"?", fa:"?", dv:false};
// gemiddelde besparing in m³ gas per jaar voor de vier voorbeeldhuizen van Milieu Centraal (november 2026).
// spouw, vloer, dak en zolder: van geen naar goede isolatie; het dak met een zolder die deels verwarmd wordt, de zoldervloer
// met een onverwarmde, afgesloten zolder. bodem geeft Milieu Centraal alleen voor de hoekwoning. dakMatig: een schuin dak met
// ± 5 cm verbeteren. glasEnkel en glasDubbel: al het glas in huis vervangen door HR++. gevelBuiten: isolatie aan de buitenkant
// van een woning met spouwmuur; voor muren zonder spouw rekent Milieu Centraal zo'n 40% meer (GEVEL_MASSIEF).
const BESPAAR = {
  spouw:{tussen:180, hoek:400, twee:400, vrij:600}, vloer:{tussen:80, hoek:130, twee:170, vrij:250}, bodem:{hoek:100},
  dak:{tussen:320, hoek:340, twee:360, vrij:550}, zolder:{tussen:140, hoek:150, twee:150, vrij:240}, dakMatig:{tussen:65, hoek:70, twee:75, vrij:120},
  glasEnkel:{tussen:250, hoek:260, twee:290, vrij:370}, glasDubbel:{tussen:65, hoek:70, twee:75, vrij:100},
  gevelBuiten:{tussen:240, hoek:530, twee:550, vrij:800}};
const GEVEL_MASSIEF = 1.4;
// wat de maatregel bij die voorbeeldhuizen kost: [kosten vóór subsidie, de ISDE voor één maatregel waarmee Milieu Centraal rekent]
// (november 2026). platDak is inclusief nieuwe dakbedekking, triple inclusief nieuwe kozijnen, gevelBuiten is isolatie aan de buitenkant.
const KOSTEN = {
  spouw:{tussen:[800,200], hoek:[1800,450], twee:[1900,450], vrij:[2700,700]},
  vloer:{tussen:[2150,260], hoek:[2240,280], twee:[2900,350], vrij:[4200,500]}, bodem:{hoek:[1600,150]},
  dak:{tussen:[6000,850], hoek:[6500,900], twee:[6500,950], vrij:[10000,1500]},
  zolder:{tussen:[3100,150], hoek:[3200,160], twee:[3400,170], vrij:[5500,260]},
  platDak:{tussen:[17000,800], hoek:[19000,900], twee:[20000,1000], vrij:[40000,2100]},
  hr:{tussen:[4400,500], hoek:[4700,550], twee:[5500,600], vrij:[7000,750]},
  triple:{tussen:[19000,2300], hoek:[20000,2400], twee:[22000,2700], vrij:[28000,3400]},
  gevelBuiten:{tussen:[10000,800], hoek:[23000,1750], twee:[24000,1850], vrij:[34000,2600]}};
const WONING = {tussen:"tussenwoning", hoek:"hoekwoning", twee:"twee-onder-een-kap", vrij:"vrijstaande woning"};
const GASPRIJS = 1.37, GAS_GEMIDDELD = 1040;   // de gasprijs waarmee Milieu Centraal rekent; het gemiddelde verbruik volgens de Consumentenbond
const go = (t, tekst) => `<span class="lnk" data-go="${t}" tabindex="0">${tekst}</span>`;

// s: de schets; nu: de datum (bepaalt de natuurkalender en de termijnen). Geeft de stappen in volgorde van aanpak.
function advies(s, nu){
  const maand = nu.getMonth() + 1, in2026 = nu.getFullYear() <= 2026;
  const dagen = Math.ceil((GEMEENTE_EIND - nu) / 864e5);
  const app = s.wt === "app", tel = o => Object.values(o).filter(Boolean).length;
  // de vier bouwdelen van de gemeentelijke regeling: gevel, dak/zolder, vloer/bodem en glas. Bij glas noemt de regeling het
  // vervangen van "enkelglas, oud dubbel glas of HR-glas door minimaal HR++ glas": HR en HR+ tellen dus ook als open
  const open = {gevel: s.gv === "leeg" || s.gv === "massief", dak: s.dk === "niet" || s.dk === "matig", vloer: s.vl === "niet", glas: s.gl === "enkel" || s.gl === "dubbel" || s.gl === "hrplus"};
  const vraag = {gevel: s.gv === "?", dak: s.dk === "?", vloer: s.vl === "?", glas: s.gl === "?"};
  const nOpen = tel(open), nVraag = tel(vraag), oud = s.bj > 0 && s.bj < 1992, labelDG = ["D","E","F","G"].includes(s.lb);

  // gemeentelijke isolatiesubsidie: grondgebonden koopwoning met label D–G, of van vóór 1992 met minstens twee te isoleren bouwdelen
  let gem;
  if (!s.hb) gem = "nee";
  else if (app) gem = labelDG || oud || !s.bj ? "vve" : "nee";   // VvE-regeling: label D–G, of van vóór 1992
  else if (dagen < 1) gem = "voorbij";
  else if (labelDG) gem = nOpen ? "ja" : nVraag ? "misschien" : "klaar";
  else if (oud && nOpen >= 2) gem = "ja";
  else if (((oud || !s.bj) && nOpen + nVraag >= 2) || (s.lb === "?" && nOpen + nVraag >= 1)) gem = "misschien";
  else gem = "nee";

  // natuurkalender: spouwmuur niet in de winterrust (nov–feb) of de kraamtijd (apr–jul), tenzij op tijd natuurvrij gemaakt
  const winter = maand >= 11 || maand <= 2, kraam = maand >= 4 && maand <= 7;
  const bedrijf = " Kies een bedrijf dat natuurvriendelijk isoleert" + (s.pl === "buiten" ? "; in het buitengebied vraag je eerst de gemeente welke regels gelden." : ".");
  const natuurSpouw = (winter ? "Het is nu winterrust voor vleermuizen: de spouw vullen kan alleen als de muur vóór 1 november natuurvrij is gemaakt. Reken dus op uitvoering vanaf maart; de offerte en de subsidieaanvraag kunnen nu al."
    : kraam ? "Het is nu kraamtijd voor vleermuizen: de spouw vullen kan alleen als de muur vóór 1 april natuurvrij is gemaakt, anders vanaf 1 augustus."
    : "Nu kan het: het is geen winterrust (november tot en met februari) en geen kraamtijd (april tot en met juli).") + bedrijf;
  const natuurDak = "Onder het dak verblijven vaak beschermde vogels en vleermuizen; er zijn perioden waarin het niet mag en er gelden extra voorwaarden." + bedrijf;
  // hoe: waar de besparing voor geldt; extra: een zin erachter
  const bespaar = (k, hoe, extra) => BESPAAR[k][s.wt] ? [["Besparing", "Gemiddeld ± " + nl(BESPAAR[k][s.wt], 0) + " m³ gas per jaar voor een " + WONING[s.wt] + " (± " + eur(BESPAAR[k][s.wt] * GASPRIJS) + " bij € " + nl(GASPRIJS, 2) + " per m³), " + (hoe || "van geen naar goede isolatie") + ". " + (extra || "") + "Bron: Milieu Centraal."]] : [];
  // kosten van het voorbeeldhuis en, met besp erbij, een terugverdientijd: de kosten na subsidie gedeeld door de besparing per jaar
  // (keer: als de besparing voor dit huis een factor hoger is). Dat laatste is een eigen rekensom, geen cijfer van Milieu Centraal.
  const jaren = x => x < 5 ? kort(Math.round(x * 2) / 2) : nl(Math.round(x), 0);
  const kosten = (k, besp, wat, keer) => {
    const c = KOSTEN[k][s.wt]; if (!c) return [];
    const netto = c[0] - c[1], perJaar = besp && BESPAAR[besp][s.wt] ? BESPAAR[besp][s.wt] * (keer || 1) * GASPRIJS : 0;
    return [["Kosten", "Gemiddeld " + eur(c[0]) + " voor een " + WONING[s.wt] + (wat ? " (" + wat + ")" : "") + "; na de ISDE voor één maatregel " + eur(netto) + "." + (perJaar ? " Met de besparing hierboven is dat in ± " + jaren(netto / perJaar) + " jaar terugverdiend (eigen rekensom)." : "") + " Bron: Milieu Centraal."]];
  };

  // isolatie, in de volgorde van de voorbeeldhuizen van Milieu Centraal: de spouwmuur verdient zich het snelst terug, daarna
  // komt het dak (dat bespaart het meeste gas), dan de vloer en het enkel glas. k is de ISDE-maatregel (voor de indicatie in euro's),
  // m2 de maat uit "Ik weet meer", laat: wel een open bouwdeel, maar niet iets om nu mee te beginnen
  const iso = [];
  if (!app){
    if (s.gv === "leeg"){
      if (s.sb > 0 && s.sb < 4.5) iso.push({t:"Spouwmuur: eerst laten meten", sub:"Een spouw van " + kort(s.sb) + " cm is waarschijnlijk te smal voor subsidie", rij:[["Subsidie","De ISDE en de gemeente vragen Rd 1,1. Vijf centimeter isolatie geeft gemiddeld Rd 1,2 (Milieu Centraal); met " + kort(s.sb) + " cm haal je dat waarschijnlijk niet. Vullen kan nog steeds zinvol zijn, maar reken dan niet op subsidie. Laat het isolatiebedrijf de spouw meten."],["Natuur", natuurSpouw]]});
      else iso.push({k:"spouw", m2:s.mg, t:"Spouwmuur laten vullen", sub:"Meestal de maatregel die zich het snelst terugverdient", rij:[["Subsidie", in2026 ? "ISDE € 5,25 per m², of € 6 als de muur in 2027 wordt gevuld. Minimaal 10 m²." : "ISDE € 6 per m². Minimaal 10 m²."],["Natuur", natuurSpouw]].concat(bespaar("spouw"), kosten("spouw", "spouw"))});
    }
    if (s.dk === "niet"){
      if (s.ds === "zolder") iso.push({k:"zolder", m2:s.md, t:"Zoldervloer isoleren", sub:"Goedkoper dan het dak isoleren, en bij een onverwarmde zolder bespaart het evenveel", rij:[["Subsidie","ISDE € 4 per m² zoldervloer. Minimaal 20 m². De zolder moet onverwarmd blijven; het werkt alleen als je hem kunt afsluiten met een luik of deur."]].concat(bespaar("zolder", "van geen naar goede isolatie, bij een zolder die onverwarmd en afgesloten is"), kosten("zolder", "zolder"))});
      // de kosten zitten vooral in de nieuwe dakbedekking (Milieu Centraal): alleen nu als die toch vervangen wordt
      else if (s.ds === "plat") iso.push({k:"dak", m2:s.md, laat:!s.dv, t:"Plat dak isoleren", sub: s.dv ? "De dakbedekking wordt toch vervangen: laat de isolatie er dan bovenop leggen" : "Het beste als de dakbedekking toch vervangen wordt: isolatie bovenop", rij:[["Subsidie","ISDE € 16,25 per m². Minimaal 20 m²."],["Natuur", natuurDak]].concat(kosten("platDak", null, "met nieuwe dakbedekking; de isolatie zelf is daar ongeveer een kwart van"))});
      else iso.push({k:"dak", m2:s.md, t: s.ds === "schuin" ? "Dak isoleren" : "Dak of zoldervloer isoleren", sub: s.dv ? "De pannen gaan er toch af: laat het dan van buitenaf doen" : "Warmte stijgt: een ongeïsoleerd dak is een groot lek",
        rij:[["Subsidie", s.ds === "schuin" ? "ISDE € 16,25 per m² dak. Minimaal 20 m²." : "ISDE € 16,25 per m² dak, of € 4 per m² zoldervloer als de zolder onverwarmd blijft. Minimaal 20 m²."]].concat(s.dv ? [["Hoe","Van buitenaf, tegelijk met de nieuwe pannen: dan loopt de isolatie door over de balken en verlies je binnen geen ruimte."]] : [], [["Natuur", natuurDak]], bespaar("dak", "", s.ds === "schuin" || !BESPAAR.zolder[s.wt] ? "" : "Blijft de zolder onverwarmd en afgesloten, dan is het ± " + nl(BESPAAR.zolder[s.wt], 0) + " m³. "), kosten("dak", "dak", "schuin dak"))});
    }
    if (s.vl === "niet"){
      if (s.vs === "geen") iso.push({laat:true, t:"Vloer isoleren: alleen bij een nieuwe vloer", sub:"Zonder kruipruimte kan het alleen bovenop de vloer, of als de vloer toch vervangen wordt", rij:[["Subsidie","ISDE € 5,50 per m² als een bedrijf het bij de verbouwing doet. Minimaal 20 m²."]]});
      else if (s.vh > 0 && s.vh < 35) iso.push({k:"bodem", m2:s.mv, t:"Bodem van de kruipruimte isoleren", sub:"Kruipruimte van " + kort(s.vh) + " cm: te laag om tegen de onderkant van de vloer te werken", rij:[["Subsidie","ISDE € 3 per m² voor bodemisolatie. Minimaal 20 m². Voor isolatie tegen de vloer zelf is ongeveer 35 cm onder de balken nodig (Milieu Centraal)."]].concat(bespaar("bodem"), kosten("bodem", "bodem"))});
      else iso.push({k:"vloer", m2:s.mv, t: s.vh >= 35 ? "Vloer isoleren tegen de onderkant" : "Vloer of bodem isoleren", sub: s.vh >= 35 ? "Kruipruimte van " + kort(s.vh) + " cm: hoog genoeg, en het kan in de regel het hele jaar" : "Kan in de regel het hele jaar, ook nu", rij:[["Subsidie", s.vh >= 35 ? "ISDE € 5,50 per m². Minimaal 20 m²." : "ISDE € 5,50 per m² voor de vloer of € 3 per m² voor de bodem van de kruipruimte. Minimaal 20 m²."]].concat(bespaar("vloer"), kosten("vloer", "vloer"))});
    }
    if (open.glas){
      const termijn = in2026 ? [["Termijn","Teken de offerte voor triple glas in nieuwe kozijnen uiterlijk 31 december 2026: dan houd je € 111 per m², ook bij plaatsing in 2027."]] : [];
      const g = s.kz === "slecht" ? {k:"triple", t:"Nieuwe kozijnen met triple glas", sub:"De kozijnen zijn aan vervanging toe: neem dan meteen triple glas", rij:[["Subsidie", in2026 ? "ISDE € 111 per m² voor triple glas in nieuwe kozijnen (2027: € 55). Minimaal 3 m²." : "ISDE € 55 per m² voor triple glas in nieuwe kozijnen. Minimaal 3 m²."]].concat(termijn)}
        : s.kz === "goed" ? {k:"hr", t:"HR++ glas in de bestaande kozijnen", sub:"De kozijnen zijn nog goed: alleen het glas vervangen", rij:[["Subsidie", (in2026 ? "ISDE € 25 per m² voor HR++ (2027: € 30)." : "ISDE € 30 per m² voor HR++.") + " Minimaal 3 m². Triple glas in bestaande kozijnen krijgt hetzelfde bedrag als HR++."]]}
        : {k:"hr", t:"Glas vervangen door HR++ of triple", sub: s.gl === "enkel" ? "Begin met het enkel glas; kan het hele jaar" : "Kan het hele jaar", rij:[["Subsidie", in2026 ? "ISDE € 25 per m² voor HR++ (2027: € 30) en € 111 per m² voor triple glas in nieuwe kozijnen (2027: € 55). Minimaal 3 m²." : "ISDE € 30 per m² voor HR++ en € 55 per m² voor triple glas in nieuwe kozijnen. Minimaal 3 m²."]].concat(termijn)};
      g.m2 = s.mgl;
      const enkel = s.gl === "enkel", hrplus = s.gl === "hrplus";
      // voor HR en HR+ geeft Milieu Centraal geen eigen cijfer: het is minder dan bij gewoon dubbel glas
      if (g.k === "hr") g.rij = g.rij.concat(!hrplus ? bespaar(enkel ? "glasEnkel" : "glasDubbel", "als je in het hele huis " + (enkel ? "enkel" : "dubbel") + " glas vervangt door HR++")
        : BESPAAR.glasDubbel[s.wt] ? [["Besparing","HR en HR+ isoleren al beter dan gewoon dubbel glas. Vervangen door HR++ levert daardoor minder op dan de ± " + nl(BESPAAR.glasDubbel[s.wt], 0) + " m³ gas per jaar die Milieu Centraal voor gewoon dubbel glas in een " + WONING[s.wt] + " rekent."]] : [], kosten("hr", hrplus ? null : enkel ? "glasEnkel" : "glasDubbel", "alle ramen"));
      else g.rij = g.rij.concat(kosten("triple", null, "alle ramen, met de kozijnen"));
      // kozijnen die aan vervanging toe zijn: nu. Anders wacht glas dat alleen boven zit, en dubbel glas (of HR, HR+) overal:
      // volgens de voorbeeldhuizen de maatregel die zich het langzaamst terugverdient
      if (s.kz !== "slecht"){
        if (s.gw === "boven"){ g.laat = g.metGemeente = true; g.sub = "Alleen in slaapkamers of op zolder: minder dringend, daar stook je weinig"; }
        else if (!enkel){ g.laat = g.metGemeente = true; g.sub = (hrplus ? "HR of HR+ vervangen" : "Dubbel glas vervangen") + " bespaart weinig: doe het als het glas of de kozijnen toch aan vervanging toe zijn"; }
        else if (s.gw === "woon") g.sub = "Begin in de woonruimtes: daar stook je het meest";
      }
      iso.push(g);
    }
    // zonder spouw is het ingrijpend en duur (Milieu Centraal: buitengevelisolatie € 10.000 tot € 34.000): iets voor groot onderhoud of een verbouwing
    if (s.gv === "massief") iso.push({k:"gevel", m2:s.mg, laat:true, t:"Gevel isoleren aan de binnen- of buitenkant", sub:"Zonder spouw is dit ingrijpend: het beste bij groot onderhoud aan de gevel of een verbouwing", rij:[["Subsidie","ISDE € 20,25 per m². Minimaal 10 m²."],["Natuur","Bij isolatie aan de buitenkant spelen de regels voor vleermuizen en vogels ook; vraag het isolatiebedrijf."]]
      .concat(BESPAAR.gevelBuiten[s.wt] ? [["Besparing","Voor isolatie aan de buitenkant rekent Milieu Centraal gemiddeld ± " + nl(BESPAAR.gevelBuiten[s.wt], 0) + " m³ gas per jaar bij een " + WONING[s.wt] + " met spouwmuur, en zo'n 40% meer bij muren zonder spouw: ± " + nl(BESPAAR.gevelBuiten[s.wt] * GEVEL_MASSIEF, 0) + " m³ (± " + eur(BESPAAR.gevelBuiten[s.wt] * GEVEL_MASSIEF * GASPRIJS) + " bij € " + nl(GASPRIJS, 2) + " per m³)."]] : [],
        kosten("gevelBuiten", "gevelBuiten", "aan de buitenkant", GEVEL_MASSIEF))});
    if (s.dk === "matig"){
      // bijisoleren levert weinig op (Milieu Centraal: ± 65 tot 120 m³ per jaar bij 5 cm): alleen nu als het dak toch open gaat
      const dik = s.dd >= 13;
      iso.push({k:"dak", m2:s.md, laat:dik || !s.dv, t:"Dak bijisoleren", sub: dik ? "Met " + kort(s.dd) + " cm zit je waarschijnlijk al rond Rd 3,5: hier valt weinig te winnen" : s.dv ? "De pannen gaan er toch af: neem het dan mee, van buitenaf" : "Minder dringend: doe dit als het dak toch open moet",
        rij:[["Subsidie","ISDE € 16,25 per m², maar alleen als de nieuwe laag zelf Rd 3,5 haalt. Minimaal 20 m²."]].concat(s.dd > 0 ? [["Nu","± " + kort(s.dd) + " cm is bij glas- of steenwol ongeveer Rd " + nl(s.dd * 0.27, 1) + ". Rd 3,5 is ± 13 cm wol of 8 à 9 cm PIR."]] : [], [["Natuur", natuurDak]], dik || s.ds === "plat" || s.ds === "zolder" ? [] : bespaar("dakMatig", "als er nu ± 5 cm isolatie in een schuin dak zit"))});
    }
  }
  // de gemeente vergoedt tot en met 30 december 2026 alle kosten tot € 1.800: is er verder niets om nu te isoleren, dan loont het glas dat anders zou wachten wel
  if (gem === "ja" && !iso.some(x => x.k && !x.laat)){
    const kans = iso.find(x => x.laat && x.metGemeente);
    if (kans){ kans.laat = false; kans.sub = "Bespaart weinig, maar de gemeente vergoedt nu alle kosten tot € 1.800: dan is het wel de moeite waard"; }
  }
  const eerst = iso.filter(x => !x.laat), later = iso.filter(x => x.laat);
  eerst.forEach((x, i) => x.w = i < 2 ? "nu" : "gauw");
  later.forEach(x => x.w = "later");
  if (gem === "ja"){
    const doel = eerst.find(x => x.k) || later.find(x => x.k);
    if (doel) doel.rij.push(["Gemeente", (doel.laat ? "Je komt hiervoor wel in aanmerking: tot" : "Tot") + " € 1.800 voor al je isolatie samen, bovenop de ISDE. Start de aanvraag uiterlijk 30 december 2026; uitvoeren mag tot 12 maanden na de toekenning."]);
  }
  const isoRust = !app && !eerst.length && !nVraag;   // niets om nu aan de isolatie te doen: dan schuiven de latere stappen op naar "nu"

  // indicatie in euro's met dezelfde rekenregels als de Rekenhulp, voor de aangeraden maatregelen waarvan de maat bekend is
  const maten = {}, soorten = eerst.filter(x => x.k).length;
  eerst.forEach(x => { if (x.k && x.m2 > 0) maten[x.k] = (maten[x.k] || 0) + x.m2; });
  let schat = null;
  if (Object.keys(maten).length && !(s.bj >= 2019)){   // woningen van 2019 of later krijgen geen ISDE
    schat = bereken(Object.assign({jaar: in2026 ? 2026 : 2027}, maten), nu);
    eerst.forEach(x => {
      if (!x.k || !(x.m2 > 0)) return;
      const regel = schat.regels.find(q => q[0] === ISDE[x.k].t);
      // de spouwmuur krijgt het tarief van het jaar waarin hij gevuld wordt: in 2026 het bedrag van 2027 erbij
      const in2027 = regel && x.k === "spouw" && in2026 ? " Wordt de muur in 2027 gevuld, dan is het ± " + eur(regel[2] * ISDE.spouw.e[2027] / ISDE.spouw.e[2026]) + "." : "";
      x.rij.push(["Indicatie", regel ? "± " + eur(regel[2]) + " ISDE (" + regel[1] + (schat.dubbel ? "; het dubbele tarief, omdat je meer dan één soort isolatie doet" : "") + ")." + in2027 : "Minder dan het minimum van " + ISDE[x.k].min + " m²: daarvoor is er geen ISDE."]);
    });
  }

  const st = [];
  if (app) st.push({t:"Isolatie via de VvE", sub:"Gevel, dak, vloer en vaak ook het glas zijn van de VvE", w: nOpen || nVraag ? "nu" : "klaar", rij:[["Subsidie","Voor koopappartementen met energielabel D–G of van vóór 1992 is er de Hardenbergse VvE-regeling: 100% van de kosten tot € 1.800 per appartement, tot 31 december 2027. Volgens de gemeente vraagt de VvE aan."],["Lenen","Kleine VvE's (2 tot 7 appartementen) kunnen bij de gemeente een stimuleringslening krijgen."]]});
  eerst.concat(later).forEach(x => st.push(x));
  if (!app && nVraag){
    const tips = [];
    if (vraag.gevel) tips.push(["Buitenmuren", (!s.bj ? "" : s.bj < 1920 ? "Huizen van vóór 1920 hebben vaak geen spouw. " : s.bj < 1975 ? "Tot 1975 werd de spouw bij de bouw niet standaard gevuld; bij huizen uit deze tijd is hij vaak nog leeg. " : "Vanaf 1975 is de spouw bij de bouw meestal al gevuld. ") + "Een isolatiebedrijf of de energiecoach kan in de spouw kijken."]);
    // wat de bouwregels van toen eisten (RVO, Voorbeeldwoningen 2022): 1975 dak en gevel Rc 1,3, 1979 dubbel glas in de woonkamer,
    // 1983 vloer Rc 1,3, 1988 dak en gevel Rc 2,0, 1992 alles Rc 2,5, 2012 alles Rc 3,5
    if (vraag.dak) tips.push(["Dak", (!s.bj ? "" : s.bj < 1965 ? "Vóór 1965 golden er geen eisen voor isolatie: ligt er iets, dan is dat later aangebracht. " : s.bj < 1975 ? "Voor huizen van 1965 tot 1975 golden wel eisen, maar naar de maatstaven van nu zijn ze niet goed geïsoleerd. " : s.bj < 1992 ? "Van 1975 tot 1992 werd het dak bij de bouw dun geïsoleerd (Rc 1,3, vanaf 1988 Rc 2,0): dat is \"matig\". " : s.bj < 2012 ? "Vanaf 1992 is het dak bij de bouw geïsoleerd tot Rc 2,5: kies \"goed\". " : "Vanaf 2012 is het dak bij de bouw geïsoleerd tot Rc 3,5 of meer: kies \"goed\". ") + "Kijk op zolder tussen de balken of achter het beschot of er isolatie zit en hoe dik die is."]);
    if (vraag.vloer) tips.push(["Vloer", (!s.bj ? "" : s.bj < 1983 ? "Tot 1983 hoefde de vloer bij de bouw niet geïsoleerd te worden: is er later niets aan gedaan, dan is hij kaal. " : "Vanaf 1983 is de vloer bij de bouw geïsoleerd (eerst Rc 1,3, vanaf 1992 Rc 2,5). ") + "Kijk door het kruipluik of er iets tegen de onderkant van de vloer zit of op de bodem ligt."]);
    if (vraag.glas) tips.push(["Glas", (!s.bj ? "" : s.bj < 1979 ? "Tot 1979 was dubbel glas niet verplicht: het eerste glas kan enkel glas zijn. " : s.bj < 1992 ? "Vanaf 1979 was dubbel glas in de woonkamer verplicht. " : "Huizen van 1992 en later hebben geen enkel glas meer; bij huizen tot 2005 is ongeveer de helft van het glas HR-glas of beter en de rest gewoon dubbel glas. ") + "Op de aluminium strip tussen de glasplaten staat een code met hr, hr+ of hr++. Staat er niets bij, dan is het waarschijnlijk gewoon dubbel glas."]);
    if (s.bj && (vraag.dak || vraag.vloer || vraag.glas)) tips.push(["Bron","De bouwjaren hierboven komen uit de Voorbeeldwoningen 2022 van RVO. Ze zeggen wat er bij de bouw moest; wat er later is verbeterd zie je alleen in het huis zelf."]);
    tips.push(["Hulp","De gratis energiecoach loopt het met je na. Het energielabel van je huis staat op ep-online.nl."]);
    st.push({t:"Uitzoeken wat er al geïsoleerd is", sub: nVraag + (nVraag === 1 ? " bouwdeel staat" : " bouwdelen staan") + " nog op \"weet ik niet\"", w:"zoek", rij:tips});
  }
  if (isoRust && !later.length) st.push({t:"Isolatie", sub:"Volgens je schets op orde", w:"klaar", rij:[]});

  if (s.vn === "co2") st.push({t:"Ventilatie", sub:"CO₂-gestuurd of WTW: op orde", w:"klaar", rij:[]});
  else if (!app) st.push({t:"Ventilatie verbeteren", sub: eerst.length ? "Neem dit mee met de isolatie" : s.vn === "?" ? "Kijk of er een ventilatiebox hangt, vaak op zolder" : "Zonder nieuwe isolatie is hier geen subsidie voor", w: eerst.length ? "nu" : "later", rij:[["Waarom","Een goed geïsoleerd huis moet actief ventileren, anders krijg je vocht en schimmel."],["Subsidie","ISDE € 400 voor CO₂-gestuurde ventilatie of WTW, maar alleen samen met een isolatiemaatregel en aangevraagd binnen 24 maanden daarna."]]});

  if (!app){
    if (s.pv > 0) st.push({t:"Zonnepanelen", sub: s.pv + (s.pv === 1 ? " paneel: ligt er al" : " panelen: liggen er al"), w:"klaar", rij:[]});
    else st.push({t:"Zonnepanelen leggen", sub:"Kan tegelijk met de isolatie", w: isoRust ? "nu" : "gauw", rij:[["Subsidie","Geen, wel 0% btw. Het Warmtefonds financiert ze."],["Hoeveel","Salderen stopt op 1 januari 2027. Stem het aantal panelen af op wat je zelf overdag kunt gebruiken, en vraag een berekening zonder saldering."]].concat(open.dak && s.ds !== "zolder" ? [["Volgorde","Wordt het dak van buitenaf geïsoleerd, doe dat dan eerst."]] : [])});

    const waarom = "Vanaf 1 januari 2027 is teruggeleverde stroom nog maar een paar cent waard, en stroom die je zelf gebruikt het volle tarief.";
    if (s.bo) st.push({t:"Zonnestroom zelf gebruiken", sub:"Boiler of sturing: geregeld", w:"klaar", rij:[]});
    else if (s.vw === "wp") st.push({t:"Verbruik naar de zon schuiven", sub:"Laat de warmtepomp overdag warm water maken", w: s.pv > 0 ? "gauw" : "later", rij:[["Waarom", waarom]]});
    else st.push({t:"Zonnestroom zelf gebruiken: boiler met slimme sturing", sub: s.pv > 0 ? "Warm water op je eigen overschot in plaats van op gas" : "Pas zinvol als er zonnepanelen liggen", w: s.pv > 0 ? (isoRust ? "nu" : "gauw") : "later", rij:[["Waarom", waarom + " Een elektrische boiler die opwarmt op je overschot maakt er warm water van; de cv-ketel hoeft dan in de zomer nauwelijks aan."],["Subsidie","Geen. Uitleg en prijzen onder " + go("ardo","Zonnestroom zelf gebruiken") + "."]]});
  }

  if (s.vw === "hybride") st.push({t:"Verwarming", sub:"Hybride warmtepomp: ligt er al", w:"klaar", rij:[]});
  else if (s.vw === "wp") st.push({t:"Verwarming", sub:"Volledig elektrische warmtepomp: klaar", w:"klaar", rij:[]});
  else if (s.vw === "anders") st.push({t:"Verwarming", sub:"Geen cv-ketel op gas: vraag het Energieloket wat bij jouw installatie past", w:"later", rij:[]});
  else {
    const oudK = s.kl >= 12;
    const afgifte = s.af === "lt" ? " Met vloerverwarming of lagetemperatuurradiatoren is het huis geschikt voor volledig elektrisch; vraag dan beide offertes." : s.af === "rad" ? " Met gewone radiatoren is een hybride de logische eerste stap." : s.bj >= 1992 ? " Bij een goed geïsoleerd huis van 1992 of later kan volledig elektrisch ook; vraag dan beide offertes." : "";
    const fase = s.fa === "1" ? " Je hebt nu 1 fase: voor een hybride is dat meestal genoeg, voor volledig elektrisch is 3×25 A nodig; vraag die vroeg aan." : s.fa === "3" ? " Je hebt al 3 fasen: de aansluiting is geen belemmering." : " Voor volledig elektrisch is soms een zwaardere aansluiting (3×25 A) nodig; vraag die vroeg aan.";
    const rij = [["Wat", app ? "Appartementen vallen voorlopig buiten de hybride-norm; overleg met de VvE wat er kan." : "Als de ketel aan vervanging toe is: een hybride warmtepomp." + afgifte + " Een werkende ketel mag blijven."],
      ["Besparing","Een hybride warmtepomp bespaart gemiddeld 65% van het gas voor verwarming (Milieu Centraal, aangehaald door het kabinet)."],
      ["Subsidie", in2026 ? "ISDE 2026: € 1.025 + € 225 per kW, + € 200 bij A+++. Vanaf 2027: € 120 per kW, + € 250 bij A+++ en + € 200 voor een slim toestel. Een offerte die uiterlijk 31 december 2026 getekend is houdt de bedragen van 2026." : "ISDE: € 1.025 + € 120 per kW, + € 250 bij A+++ en + € 200 voor een slim toestel."],
      ["Regels","Het kabinet wil dat vanaf 2029 bij vervanging van de ketel een slimme hybride warmtepomp (of volledig elektrisch) de norm is. Dat is nog geen wet."]];
    if (nOpen && !app) rij.push(["Combineren","Komt de warmtepomp binnen 24 maanden na een isolatiemaatregel, dan verdubbelt de ISDE voor die isolatie."]);
    rij.push(["Praktisch","De buitenunit mag op de erfgrens met de buren niet meer dan 40 dB maken." + fase]);
    st.push({t: app ? "Verwarming: overleg met de VvE" : oudK ? "Offerte vragen voor een hybride warmtepomp" : "Verwarming: ketel laten uitdienen",
      sub: !s.kl ? "Vul de leeftijd van de ketel in voor een scherper advies" : s.kl < 10 ? "Ketel van " + s.kl + " jaar: laten zitten" : !oudK ? "Ketel van " + s.kl + " jaar: alvast rondkijken" : "Ketel van " + s.kl + " jaar: regel het vóór hij stukgaat, dan hoef je niet in de kou te kiezen",
      w: oudK ? (isoRust ? "nu" : "gauw") : "later", rij});
  }

  if (!app) st.push(s.ba ? {t:"Thuisbatterij", sub:"Staat er al; meld hem aan op energieleveren.nl als dat nog niet is gebeurd", w:"klaar", rij:[]}
    : {t:"Thuisbatterij", sub:"Pas als al het andere gedaan is", w:"later", rij:[["Subsidie","Geen, en 21% btw."],["Waarom laatst","Schuif eerst verbruik naar de zon (boiler, wasmachine, vaatwasser overdag). Wat er dan nog over is bepaalt of een batterij uit kan en hoe groot hij moet zijn."]]});

  const rang = {nu:0, zoek:1, gauw:2, later:3, klaar:4};
  const stappen = st.map((x, i) => [x, i]).sort((a, b) => rang[a[0].w] - rang[b[0].w] || a[1] - b[1]).map(x => x[0]);

  // ---------- de lijst: wat je regelt, waar en wanneer, in de volgorde waarin het moet ----------
  // id is voor het afvinken; de maatregelen zitten erin, zodat een volgende ronde isolatie weer onafgevinkt begint.
  // w: "nu" of "straks"; t: wat je doet; d: uitleg; waar: de plek (link of telefoon); wn: wanneer, kort.
  // De gang van zaken bij de gemeente komt van het aanvraagportaal en de regeling (artikel 6 tot en met 9), die bij de ISDE van RVO.
  const lijst = [], taak = (id, w, t, d, waar, wn) => lijst.push({id, w, t, d, waar, wn});
  const klein = t => /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
  const BEL = "085 023 22 22", PORTAAL = '<a href="https://nip.duurzaambouwloket.nl/hardenberg">aanvraagportaal van het Duurzaam Bouwloket</a>';
  const COACH = '<a href="https://www.hardenberg.nl/bouwen-en-verbouwen/energiecoach">energiecoach aanvragen</a>';
  if (s.mon) taak("mon", "nu", "Vraag de gemeente of je een vergunning nodig hebt", "Bij een monument of in een beschermd gezicht is die vaak nodig voor zonnepanelen, nieuw glas, isolatie aan de buitenkant en de buitenunit van een warmtepomp. Doe dit vóór je iets bestelt.", "Gemeente Hardenberg: 14 0523", "eerst");
  if (app){
    if (nOpen || nVraag) taak("vve", "nu", "Zet isoleren op de agenda van de VvE", "Gevel, dak, vloer en vaak ook het glas zijn van de VvE." + (gem === "vve" ? " De VvE vraagt de Hardenbergse subsidie aan: tot € 1.800 per appartement, tot 31 december 2027." : ""), "Energieloket: " + BEL, "volgende vergadering");
  } else {
    const doen = eerst.filter(x => x.w === "nu"), doenK = doen.filter(x => x.k), ks = doen.map(x => x.k || "meten").join("_");
    const kanGem = gem === "ja" || gem === "misschien", straks = isoRust ? "nu" : "straks", naIso = isoRust ? "nu" : "na de isolatie";
    if (s.hb && stappen.some(x => x.w !== "klaar")) taak("loket", "nu", "Laat je schets gratis nalopen", "Een energiecoach komt bij je thuis langs en kijkt wat jouw huis nodig heeft; het Energieloket doet de subsidiecheck. Leg klaar: bouwjaar, energielabel, het jaarverbruik van gas en stroom en de leeftijd van de ketel.", COACH + ", of bel het Energieloket: " + BEL, "deze week");
    if (nVraag) taak("uitzoek", "nu", "Zoek uit wat er al geïsoleerd is: " + [vraag.gevel && "de buitenmuren", vraag.dak && "het dak", vraag.vloer && "de vloer", vraag.glas && "het glas"].filter(Boolean).join(", "),
      "Zonder dat is niet te zeggen wat de eerste stap is. Waar je op let staat hieronder bij \"Uitzoeken wat er al geïsoleerd is\"." + (s.hb ? " De energiecoach kan het ook voor je nakijken." : ""), s.hb ? COACH : "", "deze week");
    if (s.hb && s.lb === "?" && gem === "misschien") taak("label", "nu", "Zoek je energielabel op", "Met label D, E, F of G is één bouwdeel dat nog geïsoleerd kan worden al genoeg voor de gemeentelijke subsidie.", '<a href="https://www.ep-online.nl">ep-online.nl</a>', "deze week");
    if (kanGem){
      // het loket regelt alleen voor één maatregel een bedrijf, en niet voor elke soort isolatie
      const loketKan = doenK.length === 1 && (["spouw","vloer","bodem","zolder","hr"].includes(doenK[0].k) || (doenK[0].k === "dak" && s.ds !== "plat" && !s.dv));
      taak("gem", "nu", gem === "ja" ? "Start de aanvraag voor de gemeentelijke subsidie (tot " + eur(GEMEENTE_MAX) + ")" : "Kijk of je de gemeentelijke subsidie krijgt: start de aanvraag",
        "Het portaal laat meteen zien of je in aanmerking komt; aanvragen is vrijblijvend. "
        + (loketKan ? "Voor één maatregel kan het loket een isolatiebedrijf voor je regelen: de vergoeding gaat dan van de factuur af en je betaalt alleen de rest. Zelf een bedrijf kiezen kan ook; dan betaal je eerst en krijg je de vergoeding daarna terug."
          : doenK.length > 1 ? "Kies daar \"zelf een bedrijf regelen\": dat is de route voor meer dan één maatregel. Je betaalt de rekening eerst en krijgt de vergoeding terug na het insturen van factuur, betaalbewijs en foto's. Het loket kan ook een bedrijf voor je regelen, maar alleen voor één maatregel."
          : "Daarna kies je hoe je meedoet: het loket regelt een isolatiebedrijf (voor één maatregel, niet voor elke soort isolatie; de vergoeding gaat van de factuur af) of je kiest zelf een bedrijf (je betaalt eerst en krijgt de vergoeding daarna terug).")
        + " Zodra je hebt gekozen staat het geld apart en heb je 12 maanden voor de uitvoering. Bel eerst of er nog budget is."
        + (labelDG && s.bj >= 1992 ? " De actievoorwaarden op het portaal noemen ook \"voor 1992 gebouwd\"; in de regeling staat dat niet bij label D tot en met G. Het portaal laat zien wat voor jouw adres geldt." : ""),
        PORTAAL + " · budget navragen: " + BEL, "uiterlijk 30 december 2026 (" + nogDagen(dagen) + ")");
    }
    if (doen.length){
      const isde = doenK.length > 0 && !(s.bj >= 2019), metSpouw = doen.some(x => x.k === "spouw");
      const natuur = [doen.some(x => x.k === "spouw" || !x.k) && "de spouwmuur", doen.some(x => x.k === "dak") && "het dak"].filter(Boolean).join(" en ");
      taak("off_" + ks, "nu", "Vraag offertes aan: " + doen.map(x => x.k ? klein(x.t) + (x.m2 > 0 ? " (± " + nl(Math.round(x.m2), 0) + " m²)" : "") : "de spouw laten meten").join(" en "),
        (isde ? "Laat de m², de dikte, de isolatiewaarde en de meldcode van het materiaal in de offerte en op de factuur zetten: RVO vraagt daarom." : "Laat de m² en de isolatiewaarde in de offerte zetten.")
        + (natuur ? ' Kies voor ' + natuur + ' een bedrijf dat werkt volgens <a href="https://www.natuurvriendelijkisoleren.nl/woningeigenaar/">Natuurvriendelijk Isoleren</a>.' : "")
        + (isde && soorten >= 2 ? " Laat de maatregelen binnen 24 maanden na elkaar uitvoeren: dan verdubbelt de ISDE." : "")
        + (isde && in2026 && doen.some(x => x.k === "triple") ? " Teken de offerte voor het triple glas uiterlijk 31 december 2026: dan houd je " + eur(ISDE.triple.e[2026]) + " per m²." : "")
        + (isde && s.vn !== "co2" ? " Vraag CO₂-gestuurde ventilatie mee in dezelfde offerte: " + eur(VENT) + " ISDE, alleen samen met isolatie." : ""),
        "Isolatiebedrijven naar keuze; vraag er meer dan één", "nu");
      if (doenK.length){
        taak("leen_" + ks, "nu", "Wil je lenen: vraag de Energiebespaarlening aan", (s.ink ? "Met een verzamelinkomen onder € 60.000 is de rente 0%." : "Boven € 60.000 verzamelinkomen is de rente 4,32 – 4,77% (27 november 2026).") + " Stuur de offertes mee; de aanvraag is 3 maanden geldig. Betaal je het uit spaargeld, sla dit dan over.", '<a href="https://warmtefonds.nl/aanvraag">warmtefonds.nl/aanvraag</a>', "vóór de uitvoering");
        const wacht = metSpouw && winter ? "maart" : metSpouw && kraam ? "augustus" : "";
        taak("uitv_" + ks, "nu", "Laat het uitvoeren en bewaar de bewijzen",
          (wacht ? "De spouwmuur kan pas vanaf " + (winter ? "maart, tenzij de muur vóór 1 november" : "1 augustus, tenzij de muur vóór 1 april") + " natuurvrij is gemaakt. " : "")
          + (doen.some(x => x.k === "dak") ? "Voor het dak gelden ook perioden waarin het niet mag; vraag het bedrijf ernaar. " : "")
          + "Maak tijdens het werk een foto waarop je huis en het werk allebei te zien zijn, en bewaar de factuur en het betaalbewijs."
          + (kanGem ? " Koos je zelf een bedrijf, stuur die dan in via het portaal: de gemeente betaalt binnen 4 weken nadat de subsidie is vastgesteld." : ""),
          kanGem ? PORTAAL : "", wacht && doenK.length === 1 ? "vanaf " + wacht : "zodra het kan");
      }
      if (isde){
        const bedrag = schat ? doenK.reduce((som, x) => som + ((schat.regels.find(q => q[0] === ISDE[x.k].t) || [])[2] || 0), 0) : 0;
        taak("isde_" + ks, "nu", "Vraag daarna de ISDE aan", "Pas na de uitvoering en binnen 24 maanden, met de DigiD-app of DigiD met sms-controle. "
          + (bedrag ? "Voor jouw maten is dat ± " + eur(bedrag) + (schat.dubbel ? ", met het dubbele tarief voor twee soorten isolatie" : "") + ". " : "Vul onder \"Ik weet meer\" de maten in voor een bedrag. ") + "Binnen 8 weken krijg je een beslissing of een reactie.",
          '<a href="https://www.rvo.nl/subsidies-financiering/isde/woningeigenaren/isolatiemaatregelen">RVO: ISDE voor isolatie</a>', "na de uitvoering");
      }
    }
    const gauw = eerst.filter(x => x.w === "gauw");
    if (gauw.length) taak("straks_" + gauw.map(x => x.k || "meten").join("_"), "straks", "Plan daarna: " + gauw.map(x => klein(x.t)).join(" en "), s.bj >= 2019 ? "" : "Doe je dit binnen 24 maanden na de eerste maatregel, dan telt het mee voor het dubbele ISDE-tarief.", "", "binnen 24 maanden");
    if (!(s.pv > 0)) taak("pv", straks, "Vraag een offerte voor zonnepanelen, met een berekening zonder saldering", (in2026 ? "Salderen stopt op 1 januari 2027" : "Salderen is gestopt") + ": stem het aantal panelen af op wat je zelf overdag gebruikt." + (open.dak && s.ds !== "zolder" ? " Wordt het dak van buitenaf geïsoleerd, doe dat dan eerst." : "") + " Meld de panelen na het plaatsen aan.", '<a href="https://www.energieleveren.nl">energieleveren.nl</a> (aanmelden)', isoRust ? "nu" : "tegelijk met de isolatie of erna");
    else if (!s.bo && s.vw !== "wp") taak("boiler", straks, "Laat je zonne-overschot warm water maken", "Een elektrische boiler met slimme sturing gebruikt je eigen stroom in plaats van hem voor een paar cent terug te leveren.", go("ardo", "Zonnestroom zelf gebruiken") + ": uitleg en prijzen", naIso);
    if (s.vw === "ketel" && s.kl >= 12) taak("ketel", straks, "Vraag een offerte voor een hybride warmtepomp", "De ketel is " + s.kl + " jaar: regel het vóór hij stukgaat. Check de meldcode vóór je tekent en vraag om een geluidsberekening (maximaal 40 dB op de erfgrens)." + (in2026 ? " Een offerte die uiterlijk 31 december 2026 getekend is houdt de bedragen van 2026." : "") + (s.pl === "centrum" || s.pl === "balkbrug" ? " Vraag de gemeente eerst naar de plannen voor een warmtenet." : ""),
      '<a href="https://www.rvo.nl/subsidies-financiering/isde/woningeigenaren/warmtepomp">RVO: ISDE voor warmtepompen</a>', naIso);
  }

  // meldingen: boven de stappen alleen wat haast heeft of voor alles geldt, de rest eronder
  const top = [], meld = [];
  if (gem === "ja") top.push(["no", "Gemeentelijke isolatiesubsidie: " + nogDagen(dagen), "Je huis komt volgens je schets in aanmerking (" + (labelDG ? "energielabel " + s.lb : "gebouwd vóór 1992 met " + nOpen + " bouwdelen die nog geïsoleerd kunnen worden") + "): 100% van de kosten tot € 1.800. Vraag uiterlijk 30 december 2026 aan bij het <a href=\"https://nip.duurzaambouwloket.nl/hardenberg\">Duurzaam Bouwloket</a>. Bel 085 023 22 22 of er nog budget is."]);
  else if (gem === "misschien") top.push(["warn", "Gemeentelijke isolatiesubsidie: misschien", "De regeling (tot € 1.800, aanvragen uiterlijk 30 december 2026) is voor grondgebonden koopwoningen met energielabel D, E, F of G, of van vóór 1992 met minstens twee bouwdelen die nog geïsoleerd kunnen worden. Vul je bouwjaar, je label en de bouwdelen in die je nog niet weet."]);
  else if (gem === "klaar") top.push(["ok", "Gemeentelijke isolatiesubsidie", "Je label valt eronder, maar volgens je schets is er niets meer te isoleren."]);
  else if (gem === "voorbij") top.push(["warn", "Gemeentelijke isolatiesubsidie vervallen", "De regeling is op 31 december 2026 vervallen. Vraag het Energieloket (085 023 22 22) naar een vervolg; de ISDE loopt door."]);
  else if (gem === "nee" && (nOpen || nVraag)) top.push(["warn", "Geen gemeentelijke isolatiesubsidie", !s.hb ? "Die is alleen voor koopwoningen in de gemeente Hardenberg die je zelf bewoont." : app ? "De VvE-regeling is voor koopappartementen met energielabel D–G of van vóór 1992." : "Volgens je schets niet: de regeling is voor grondgebonden koopwoningen met energielabel D, E, F of G, of van vóór 1992 met minstens twee bouwdelen die nog geïsoleerd kunnen worden. De ISDE kun je wel krijgen."]);
  if (s.mon) top.push(["warn","Monument of beschermd gezicht","Voor zonnepanelen, nieuw glas, isolatie aan de buitenkant en de buitenunit van een warmtepomp is dan vaak een vergunning nodig; vraag de gemeente vóór je iets bestelt. Monumenten vallen voorlopig buiten de hybride-norm, en de ISDE heeft voor monumenten eigen glasregels."]);

  if (s.bj >= 2019) meld.push(["warn","Geen ISDE voor woningen van 2019 of later","De ISDE voor isolatie, ventilatie en warmtepomp is er alleen voor woningen van vóór 2019."]);
  else if (soorten >= 2) meld.push(["ok","Twee soorten isolatie: ISDE dubbel","Voer je twee soorten isolatie uit binnen 24 maanden, dan verdubbelt het bedrag per m² voor allebei. Reken het uit in de " + go("reken","Rekenhulp") + "."]);
  else if (soorten === 1) meld.push(["warn","Eén maatregel erbij verdubbelt de ISDE","Met een tweede soort isolatie, een warmtepomp of een zonneboiler binnen 24 maanden verdubbelt het bedrag per m². Reken het uit in de " + go("reken","Rekenhulp") + "."]);
  if (s.gas >= 1.5 * GAS_GEMIDDELD) meld.push(["warn","Gasverbruik: hoog","Met " + nl(s.gas, 0) + " m³ per jaar zit je ruim boven het gemiddelde huishouden (± " + nl(GAS_GEMIDDELD, 0) + " m³). Isoleren levert hier meer op dan de gemiddelden hierboven; doe dat vóór de warmtepomp, dan kan die kleiner."]);
  else if (s.gas > 0 && s.gas <= 0.65 * GAS_GEMIDDELD) meld.push(["ok","Gasverbruik: laag","Met " + nl(s.gas, 0) + " m³ per jaar zit je ruim onder het gemiddelde huishouden (± " + nl(GAS_GEMIDDELD, 0) + " m³). Elke maatregel bespaart dan minder dan de gemiddelden hierboven; kijk extra kritisch naar wat het kost."]);
  if ((s.pl === "centrum" || s.pl === "balkbrug") && s.vw === "ketel") meld.push(["warn","Warmtenet mogelijk in beeld","De gemeente noemt het centrum van Hardenberg en Balkbrug als de twee gebieden waar een warmtenet op termijn kan passen (Transitievisie Warmte 2021). Er is nog niets aangewezen. Vraag de stand van zaken na vóór je een warmtepomp koopt; isoleren is hoe dan ook zinvol."]);
  if (s.pl === "marienberg") meld.push(["ok","Mariënberg","Begin 2027 start de gemeente hier een wijkgerichte aanpak om energie te besparen. Kijk op hardenberg.nl wat er wordt aangeboden."]);
  if (stappen.some(x => x.w !== "klaar")) meld.push(s.ink ? ["ok","Lenen tegen 0%","Met een verzamelinkomen onder € 60.000 leen je bij het Warmtefonds renteloos (€ 1.000 – € 29.000). Zie " + go("lenen","Lenen") + "."]
    : ["warn","Lenen kost rente","Boven € 60.000 verzamelinkomen rekent het Warmtefonds 4,32 – 4,77% (27 november 2026). Zie " + go("lenen","Lenen") + "."]);

  return {stappen, lijst, top, meld, gem, dagen, schat, maten, eerst: stappen.find(x => x.w !== "klaar")};
}

// ---------- soort woning uit de pandomtrekken van de BAG ----------
// Zo deelt het CBS, met het Kadaster, eengezinswoningen in: buren zijn panden met minstens één verblijfsobject die een zijde
// delen; schuren en garages zonder adres tellen niet mee. Geen buur is vrijstaand. Eén buur is een twee-onder-een-kap als de rij
// uit twee panden bestaat, en anders een hoekwoning. Twee of meer buren is een tussenwoning. Meer dan één verblijfsobject in
// het pand zelf is gestapeld: een appartement.
// Een pand is hier {r: de buitenringen in meters, n: het aantal verblijfsobjecten, st: de status}.
const BUUR_TOL = 0.15, BUUR_MIN = 1;   // zo dicht moeten twee zijden bij elkaar liggen, en zoveel meter moeten twee panden samen delen

// de lengte waarover de omtrek van B langs die van A loopt
function gedeeldeLengte(A, B){
  let som = 0;
  for (const ra of A) for (let i = 0; i + 1 < ra.length; i++){
    const a = ra[i], b = ra[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) continue;
    const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
    for (const rb of B) for (let j = 0; j + 1 < rb.length; j++){
      const c = rb[j], d = rb[j + 1];
      // t: de plek langs de zijde van A; s: de afstand tot de lijn door die zijde, met teken. s loopt lineair met t.
      const t1 = (c[0] - a[0]) * dx + (c[1] - a[1]) * dy, t2 = (d[0] - a[0]) * dx + (d[1] - a[1]) * dy;
      if (Math.abs(t2 - t1) < 1e-9) continue;
      const s1 = (c[0] - a[0]) * dy - (c[1] - a[1]) * dx, s2 = (d[0] - a[0]) * dy - (d[1] - a[1]) * dx, k = (s2 - s1) / (t2 - t1);
      let lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(len, Math.max(t1, t2));
      // alleen het stuk binnen BUUR_TOL telt: van een muur die iets schuin getekend is dus het deel dat dichtbij ligt
      if (k){ const p = t1 - (BUUR_TOL + s1) / k, q = t1 + (BUUR_TOL - s1) / k; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); }
      else if (Math.abs(s1) > BUUR_TOL) continue;
      if (hi > lo) som += hi - lo;
    }
  }
  return som;
}

// doel: het pand van het adres; panden: de panden eromheen (het doel mag ertussen zitten). Geeft "app", "vrij", "twee", "hoek" of "tussen".
function soortWoning(doel, panden){
  if (doel.n > 1) return "app";
  const telt = p => p.n >= 1 && !/gesloopt|niet gerealiseerd|bouwvergunning|bouw gestart/i.test(p.st || "");
  const alle = panden.filter(p => p !== doel && telt(p)).concat(doel);
  const buren = p => alle.filter(q => q !== p && gedeeldeLengte(p.r, q.r) >= BUUR_MIN);
  const b = buren(doel);
  if (!b.length) return "vrij";
  if (b.length >= 2) return "tussen";
  return buren(b[0]).some(q => q !== doel) ? "hoek" : "twee";
}

// ---------- maten uit de 3D BAG ----------
// De 3D BAG geeft buitenmaten van het hele pand, inclusief aanbouwen. In een steekproef van 863 huizen in Hardenberg waren begane
// grond en dak daardoor in doorsnee ruim een kwart groter dan bij de RVO-voorbeeldwoning van dezelfde grootte: daarom 80%. Van de
// buitenmuur is op dezelfde manier ongeveer 45% dichte gevel bij een tussenwoning en 60% bij de andere soorten.
// drie: de kenmerken van het pand uit de 3D BAG. Geeft de buitenmaten en wat daarvan wordt ingevuld (vloer, dak, gevel, plat dak).
function matenUitPand(drie, soort){
  const grond = drie.b3_opp_grond || 0, schuin = drie.b3_opp_dak_schuin || 0, plat = drie.b3_opp_dak_plat || 0, muur = drie.b3_opp_buitenmuur || 0;
  const deelGevel = soort === "tussen" ? 0.45 : 0.6;
  return {grond, schuin, plat, muur, deelGevel, vloer: Math.round(grond * 0.8), dak: Math.round((schuin + plat) * 0.8), gevel: Math.round(muur * deelGevel),
    platDak: schuin + plat > 0 && plat / (schuin + plat) >= 0.8};
}

if (typeof module !== "undefined" && module.exports) module.exports = {ISDE, WP, A_MEER, KOSTEN, bereken, advies, gedeeldeLengte, soortWoning, matenUitPand};
