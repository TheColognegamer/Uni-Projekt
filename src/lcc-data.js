/* Daten und Annahmen für die Lebenszykluskosten (LCC) nach DIN EN ISO 15686-5 und DIN EN 16627.
 * Investitionen kommen NICHT von hier, sondern aus dem Kosten-Modul (src/kosten-data.js, Excel-Blatt LCC).
 * ALLE WERTE SIND ÄNDERBARE ANNAHMEN. Bei jedem Wert steht die Fundstelle; „Annahme“ bedeutet: nicht in einer Projektquelle belegt.
 * Preise netto, Preisstand 2026, je m² Wandfläche netto. */
(function (root) {
  'use strict';

  // Betrachtungszeiträume: 20/30/50 Jahre wie Excel-Blatt „Tabelle1“ (Raster), 30/50 wie LCA-Modul.
  const ZEITRAEUME = [20, 30, 50];

  // Wirtschaftliche Randbedingungen (nominal). Annahme in Anlehnung an die Barwertmethode des BNB-Steckbriefs 2.1.1
  // (gebäudebezogene Kosten im Lebenszyklus); die Werte dort bitte prüfen und ggf. übernehmen.
  const PARAMETER = {
    zins: 0.03,                // Kalkulationszins (Diskontierung) pro Jahr
    preissteigerung: 0.02,     // allgemeine Baupreissteigerung pro Jahr (Instandhaltung, Ersatz, Rückbau)
    energiepreissteigerung: 0.03, // Energiepreissteigerung pro Jahr
    energiepreis: 0.10,        // €/kWh Endenergie, netto (Erdgas, Annahme Preisstand 2026)
    gradtagzahl: 3200,         // Kd/a, Gradtagzahl G20/15 für Köln (Annahme, langjähriges Mittel ca. 3.100–3.300 Kd/a; DWD/IWU prüfen)
    anlagenaufwand: 1.2,       // Anlagenaufwandszahl ep (Endenergie je Nutzwärme), Annahme für einen Gas-Brennwertkessel im Bestand
    restwert: false,           // false: Rückbau am Ende des Zeitraums (wie LCA, Modul C); true: Restwert statt Rückbau (ISO 15686-5)
  };

  // Nutzungsdauer der Systeme in Jahren: wie im LCA-Modul (src/lca-data.js, rsl der Dämmschicht; in Anlehnung an BBSR-Tabelle
  // „Nutzungsdauern von Bauteilen für Lebenszyklusanalysen nach BNB“, bitte prüfen).
  const NUTZUNGSDAUER = { wdvs: 40, vhf: 50 };

  // Instandhaltung je System: Module B2 (Inspektion, Wartung, Reinigung) und B3 (Reparatur) nach DIN EN 16627.
  // intervall: alle n Jahre ab Einbau (1 = jährlich); kosten in €/m²; geruest: zusätzlich Gerüstkosten (GERUEST) bei diesem Termin.
  // Alle Kosten: Annahme (Erfahrungswerte, keine Projektquelle). VHF-Werte gelten für Faserzementbekleidung wie die Preise der Excel.
  const GERUEST = 10; // €/m² Gerüst für einen Instandhaltungstermin (Annahme; in der Investition der Excel bereits enthalten)
  const INSTANDHALTUNG = {
    wdvs: [
      { id: 'insp', modul: 'B2', name: 'Inspektion und Wartung (Sichtprüfung, Anschlüsse, Fugen)', intervall: 1, kosten: 1.0, geruest: false },
      { id: 'anstrich', modul: 'B2', name: 'Reinigung und Renovierungsanstrich', intervall: 15, kosten: 22, geruest: true },
      { id: 'reparatur', modul: 'B3', name: 'Ausbesserung Putz (Risse, Schäden, Spechtlöcher)', intervall: 10, kosten: 5, geruest: false },
    ],
    vhf: [
      { id: 'insp', modul: 'B2', name: 'Inspektion und Wartung (Befestigung, Fugen, Hinterlüftung)', intervall: 1, kosten: 0.6, geruest: false },
      { id: 'reinigung', modul: 'B2', name: 'Reinigung der Bekleidung', intervall: 20, kosten: 8, geruest: true },
      { id: 'reparatur', modul: 'B3', name: 'Austausch einzelner Platten und Befestiger', intervall: 15, kosten: 6, geruest: false },
    ],
    // Vergleichsfall „Bestand ohne Dämmung“: der vorhandene Putz muss trotzdem instand gehalten werden.
    bestand: [
      { id: 'insp', modul: 'B2', name: 'Inspektion und Wartung', intervall: 1, kosten: 0.5, geruest: false },
      { id: 'anstrich', modul: 'B2', name: 'Reinigung und Fassadenanstrich', intervall: 15, kosten: 20, geruest: true },
      { id: 'reparatur', modul: 'B3', name: 'Ausbesserung Altputz', intervall: 10, kosten: 6, geruest: false },
    ],
  };

  // Rückbau und Entsorgung (Module C1–C4) in €/m², Annahme: WDVS als Verbund aufwendiger zu trennen als VHF;
  // EPS und Mineralwolle mit höheren Entsorgungskosten, Holzfaser thermisch verwertbar.
  const RUECKBAU = {
    wdvs: { eps: 32, mw: 30, holzfaser: 26 },
    vhf: { eps: 24, mw: 22, holzfaser: 20 },
  };

  // Lebenszyklusphasen nach DIN EN 16627 / DIN EN 15978, wie sie im Modul ausgewiesen werden.
  const MODULE = [
    { id: 'A', name: 'Investition (A0–A5)', kurz: 'Investition' },
    { id: 'B2', name: 'Instandhaltung (B2)', kurz: 'Instandhaltung' },
    { id: 'B3', name: 'Reparatur (B3)', kurz: 'Reparatur' },
    { id: 'B4', name: 'Ersatz (B4)', kurz: 'Ersatz' },
    { id: 'B6', name: 'Heizenergie Wand (B6)', kurz: 'Heizenergie' },
    { id: 'C', name: 'Rückbau und Entsorgung (C1–C4)', kurz: 'Rückbau' },
    { id: 'R', name: 'Restwert (ISO 15686-5)', kurz: 'Restwert' },
  ];

  const NICHT_ENTHALTEN = [
    'Fenster (keine Fensterpreise in der Excel)',
    'Modul D (Nutzen außerhalb der Systemgrenze, z. B. Recyclingerlöse)',
    'Wärmebrücken, Lüftungs- und Fensterwärmeverluste: B6 rechnet nur den Wärmeverlust durch die Wand',
    'Finanzierung, Fördermittel (z. B. BEG), Steuern, Mieteinnahmen, Wertsteigerung der Immobilie',
    'CO₂-Preis als eigene Größe (steckt in Energiepreis und Energiepreissteigerung)',
  ];

  const QUELLEN = [
    'DIN EN ISO 15686-5: Lebenszykluskostenrechnung (Barwertmethode, Restwert)',
    'DIN EN 16627: Bewertung der ökonomischen Qualität von Gebäuden (Lebenszyklusphasen A, B, C, D)',
    'Investitionen: LCE_Projekt_Fassadenvergleich_LCC_Recherche.xlsx über das Kosten-Modul (src/kosten-data.js)',
    'Nutzungsdauern: wie LCA-Modul (src/lca-data.js), in Anlehnung an BBSR „Nutzungsdauern von Bauteilen“',
    'U-Werte: Sanierungsmodul (src/bauphysik.js, amtliche Pauschalwerte Bestand, Ausführungsdicke nach GModG)',
  ];

  const api = { ZEITRAEUME, PARAMETER, NUTZUNGSDAUER, GERUEST, INSTANDHALTUNG, RUECKBAU, MODULE, NICHT_ENTHALTEN, QUELLEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LccDaten = api;
})(typeof self !== 'undefined' ? self : this);
