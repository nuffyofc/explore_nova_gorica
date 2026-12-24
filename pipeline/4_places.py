"""Hand-picked places. Position comes from OpenStreetMap; hours say where they come from.
Hours use the OpenStreetMap opening_hours format. src: official = checked on the place's own site 24 Dec 2026, osm = OpenStreetMap."""
import json
from common import OUT, RAW, X_MIN, Z_MIN, NX, NZ, CHUNK, world

A, B = "sight", "business"
WEEKEND = "Sa,Su,PH 10:00-13:00,13:30-17:00; easter off; Jan 1 off; Nov 1 off; Dec 25 off"
P = [
    # id, category, osm id, name, hours, src, link, (sl, it, en)
    ("trg-evrope", A, 292316451, "Trg Evrope / Piazza Transalpina", None, None, None,
     ("Trg, ki si ga delita dve državi. Ograja sredi trga je bila odstranjena leta 2004, danes mejo označuje mozaik v tleh.",
      "Una piazza condivisa da due Stati. La recinzione fu rimossa nel 2004; oggi un mosaico a terra segna il confine.",
      "A square shared by two countries. The fence across it came down in 2004; today a mosaic in the ground marks the border.")),
    ("kolodvor", A, 36352896, "Železniška postaja in Muzej na meji", "Mo-Fr 10:00-16:00; " + WEEKEND, "official", "https://www.goriskimuzej.si/obiscite-nas/urnik",
     ("Postaja Bohinjske proge, odprte leta 1906. V stavbi je muzejska zbirka o državni meji. Ure veljajo za muzej.",
      "Stazione della ferrovia Transalpina, aperta nel 1906. All'interno, la collezione museale sul confine. Orari del museo.",
      "Station on the Transalpine railway, opened in 1906. Inside is a museum collection about the border. Hours are for the museum.")),
    ("solkanski-most", A, 1192342552, "Solkanski most", None, None, None,
     ("Železniški most čez Sočo iz let 1900–1905. Njegov 85-metrski lok je največji kamniti lok na železniškem mostu na svetu.",
      "Ponte ferroviario sull'Isonzo, costruito tra il 1900 e il 1905. Il suo arco di 85 metri è il più grande arco in pietra di un ponte ferroviario al mondo.",
      "Railway bridge over the Soča, built 1900–1905. Its 85-metre span is the largest stone arch on any railway bridge in the world.")),
    ("kostanjevica", A, 341511812, "Samostan Kostanjevica", None, None, None,
     ("Frančiškanski samostan na griču nad mestom. V grobnici so pokopani zadnji francoski Burboni, med njimi kralj Karel X.",
      "Convento francescano sul colle sopra la città. Nella cripta riposano gli ultimi Borbone di Francia, tra cui re Carlo X.",
      "Franciscan monastery on the hill above the town. Its crypt holds the last French Bourbons, including King Charles X.")),
    ("vila-rafut", A, 855385290, "Vila Rafut in Rafutski park", "Apr-May 07:00-19:00; Jun-Aug 06:00-21:00; Sep-Oct 07:00-19:00; Nov-Mar 08:00-17:00", "official", "https://www.rafutskipark.si/",
     ("Vila arhitekta Antona Laščaka z orientalskimi motivi in parkom eksotičnih dreves. Ure veljajo za park.",
      "Villa dell'architetto Anton Laščak in stile orientaleggiante, con un parco di alberi esotici. Orari del parco.",
      "Villa by the architect Anton Laščak with Middle Eastern motifs, in a park of exotic trees. Hours are for the park.")),
    ("pristava", A, 11243858297, "Muzej tihotapstva na Pristavi", "Mo-Fr 13:00-17:00; " + WEEKEND, "official", "https://www.goriskimuzej.si/obiscite-nas/urnik",
     ("Zbirka o tihotapljenju čez mejo v nekdanji obmejni stavbi.", "Collezione sul contrabbando attraverso il confine, in un ex edificio di frontiera.", "A collection about smuggling across the border, in a former border building.")),
    ("bevkov-trg", A, 352885660, "Bevkov trg", None, None, None,
     ("Osrednji mestni trg za pešce, s kavarnami in prireditvami.", "La piazza pedonale centrale, con caffè ed eventi.", "The central pedestrian square, with cafés and events.")),
    ("sng", A, 149669919, "Slovensko narodno gledališče", "Mo-Fr 10:00-12:00,15:00-17:00; PH off; Dec 24 10:00-12:00; Dec 31 10:00-12:00", "official", "https://www.sng-ng.si/",
     ("Narodno gledališče. Ure veljajo za blagajno, ki je odprta tudi uro pred predstavo.", "Teatro nazionale. Orari della biglietteria, aperta anche un'ora prima degli spettacoli.", "National theatre. Hours are for the box office, which also opens one hour before each show.")),
    ("knjiznica", A, 149669913, "Goriška knjižnica Franceta Bevka", "Mo-Fr 07:00-19:00; Sa 08:00-13:00; Jul-Aug Sa off; Su,PH off; Dec 24 08:00-13:00; Dec 31 08:00-13:00", "official", "https://www.gkfb.si/",
     ("Osrednja mestna knjižnica na Trgu Edvarda Kardelja.", "La biblioteca civica centrale, in Trg Edvarda Kardelja.", "The main public library, on Trg Edvarda Kardelja.")),
    ("mestna-hisa", A, 1628585462, "Mestna občina Nova Gorica", None, None, "https://www.nova-gorica.si/",
     ("Občinska stavba ob osrednjem travniku mesta.", "Il municipio, accanto al prato centrale della città.", "The town hall, beside the green at the centre of town.")),
    ("xcenter", A, 10844453880, "X Center", "Mo-Fr 09:00-12:00; Sa,Su,PH off", "official", "https://xcenter.si/",
     ("Center kreativnih praks z razstavami in dogodki. Odprto tudi ob dogodkih; objavljeni čas velja do 31. 12. 2026.", "Centro creativo con mostre ed eventi. Aperto anche durante gli eventi; orario pubblicato valido fino al 31/12/2026.", "Creative centre with exhibitions and events. Also opens for events; the published hours run to 31 Dec 2026.")),
    ("tic", A, 4527050329, "TIC Nova Gorica", None, None, None,
     ("Turistično informacijski center na Delpinovi 18b.", "Ufficio di informazioni turistiche, Delpinova 18b.", "Tourist information centre, Delpinova 18b.")),
    ("goriski-grad", A, 28737451, "Goriški grad / Castello di Gorizia", None, None, None,
     ("Srednjeveški grad nad staro Gorico, na italijanski strani meje.", "Castello medievale sopra la vecchia Gorizia, sul lato italiano del confine.", "Medieval castle above old Gorizia, on the Italian side of the border.")),
    ("solkan", A, 332665494, "Solkan, cerkev sv. Štefana", None, None, None,
     ("Župnijska cerkev v središču Solkana, starega kraja ob Soči.", "Chiesa parrocchiale nel centro di Solkan, antico paese sull'Isonzo.", "Parish church in the middle of Solkan, the old village by the Soča.")),
    ("ikarus", A, 4800477267, "Spomenik Edvardu Rusjanu", None, None, None,
     ("Spomenik letalskemu pionirju, ki je leta 1909 pri Gorici poletel s svojim letalom Eda.", "Monumento al pioniere dell'aviazione che nel 1909 volò vicino a Gorizia con il suo aereo Eda.", "Monument to the aviation pioneer who flew his own aeroplane, the Eda, near Gorizia in 1909.")),
    # ---- larger businesses
    ("qlandia", B, 7395436, "Supernova Qlandia", "Mo-Fr 09:00-21:00; Sa 08:00-21:00; Su,PH off; Dec 24 08:00-17:00; Dec 31 08:00-17:00", "official", "https://www.supernova-novagorica.si/delovni-cas/",
     ("Največje nakupovalno središče v mestu, z Intersparom. Posamezne trgovine imajo lahko drugačen čas.", "Il principale centro commerciale della città, con Interspar. I singoli negozi possono avere orari diversi.", "The town's main shopping centre, with an Interspar. Individual shops may keep other hours.")),
    ("supernova-solkan", B, 1570404117, "Supernova (Solkan)", "Mo-Fr 09:00-21:00; Sa 08:00-21:00; Su,PH off", "osm", None,
     ("Nakupovalno središče na severnem robu mesta, ob OBI-ju.", "Centro commerciale al margine nord della città, accanto a OBI.", "Shopping centre at the northern edge of town, next to OBI.")),
    ("obi", B, 172149580, "OBI", "Mo-Fr 09:00-21:00; Sa 08:00-21:00; Su,PH off; Dec 24 09:00-15:00", "osm", "https://www.obi.si/",
     ("Trgovina za dom in vrt.", "Negozio di bricolage e giardinaggio.", "Home improvement and garden store.")),
    ("mercator-kromberk", B, 244009946, "Mercator Center Kromberk", None, None, None,
     ("Nakupovalno središče v Kromberku.", "Centro commerciale a Kromberk.", "Shopping centre in Kromberk.")),
    ("merkur", B, 244009940, "Merkur", None, None, None,
     ("Tehnična trgovina v Kromberku.", "Ferramenta e casa a Kromberk.", "Hardware and household store in Kromberk.")),
    ("mercator-solkan", B, 4610586890, "Mercator", "Mo-Fr 09:00-21:00; Sa 08:00-21:00; Su,PH off", "osm", None, ("Supermarket.", "Supermercato.", "Supermarket.")),
    ("eurospin", B, 8365129328, "Eurospin", "Mo-Sa 08:00-20:00", "osm", None, ("Diskontna trgovina.", "Supermercato discount.", "Discount supermarket.")),
    ("hofer", B, 289885021, "Hofer", "Mo-Sa 08:00-21:00; Su,PH off", "osm", None, ("Diskontna trgovina.", "Supermercato discount.", "Discount supermarket.")),
    ("lidl", B, 865589023, "Lidl", "Mo-Sa 08:00-21:00", "osm", None, ("Diskontna trgovina v Rožni Dolini.", "Supermercato discount a Rožna Dolina.", "Discount supermarket in Rožna Dolina.")),
    ("mcdonalds", B, 486972957, "McDonald's", "Mo-Sa 07:00-24:00; Su,PH 08:00-23:00", "osm", "https://www.mcdonalds.si/", ("Hitra prehrana.", "Fast food.", "Fast food.")),
    ("perla", B, 427629561, "Perla, Casinò & Hotel", "24/7", "osm", "https://www.hit.si/", ("Velika igralnica in hotel. Restavracije imajo svoj čas.", "Grande casinò e hotel. I ristoranti hanno orari propri.", "Large casino and hotel. Its restaurants keep their own hours.")),
    ("park", B, 149669929, "Park, Casinò & Hotel", None, None, "https://www.hit.si/", ("Igralnica in hotel na Delpinovi.", "Casinò e hotel in Delpinova.", "Casino and hotel on Delpinova.")),
    ("hotel-sabotin", B, 332715188, "Hotel Sabotin", None, None, "https://hotelsabotin.com", ("Hotel v Solkanu.", "Hotel a Solkan.", "Hotel in Solkan.")),
    ("eda", B, 428023034, "Eda center", None, None, None, ("Poslovna stolpnica s trgovinami, imenovana po letalu Eda.", "Torre commerciale e di uffici, che prende il nome dall'aereo Eda.", "Office and shopping tower named after the Eda aeroplane.")),
    ("avtobusna-postaja", B, 149669932, "Avtobusna postaja", None, None, "https://www.nomago.si/", ("Glavna avtobusna postaja za mestne in medkrajevne linije.", "Autostazione principale per linee urbane e interurbane.", "Main station for town and long-distance buses.")),
]

els = {x["id"]: x for x in json.load(open(RAW / "osm.json", encoding="utf-8"))["elements"]}
out = []
VIEW = {"trg-evrope": [-1090, 72], "kolodvor": [-1090, 84], "solkanski-most": [204, -2470], "kostanjevica": [-995, 673], "vila-rafut": [-792, 892], "bevkov-trg": [-91, -160], "mestna-hisa": [62, -48], "sng": [55, -32], "knjiznica": [100, -68], "solkan": [97, -1844], "eda": [-128, 22], "perla": [8, -292]}  # open river bank below the arch
for i, cat, oid, name, hours, src, link, text in P:
    x = els[oid]
    if "lat" in x:
        lat, lon = x["lat"], x["lon"]
    else:
        b = x["bounds"]
        lat, lon = (b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2
    wx, wz = world(lon, lat)
    if i in VIEW: extra = {"view": VIEW[i]}
    else: extra = {}
    assert X_MIN < wx < X_MIN + NX * CHUNK and Z_MIN < wz < Z_MIN + NZ * CHUNK, name
    out.append({"id": i, "cat": cat, "name": name, "x": round(wx, 1), "z": round(wz, 1), "lat": round(lat, 6), "lon": round(lon, 6),
                **({"hours": hours, "src": src} if hours else {}), **({"link": link} if link else {}), "sl": text[0], "it": text[1], "en": text[2], **extra})
(OUT / "places.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(out), "places inside the map,", sum("hours" in p for p in out), "with hours")
