# Namma Bengaluru Pulse

**Interactive Bengaluru Civic, Namma Metro & BBMP Budget Explorer + Grounded AI Analyst**

Live site: **https://diyu04.github.io/namma-bengaluru-pulse/**

Namma Bengaluru Pulse unites **100% real, verified public civic datasets** (zero fabricated numbers) into a fast, zero-build static web app that reveals how Bengaluru commutes, allocates ₹19,927 Cr of municipal funds, and faces groundwater depletion across 80 critical wards.

---

## Three Surprising Real Findings in the Data

1. **Benniganahalli is Bengaluru's #2 busiest metro station (ahead of Indiranagar & MG Road).**
   Across 33.84 million BMRCL RTI hourly entries (Aug–Sep 2025), ORR transfer hub **Benniganahalli** averages **26,055 daily boardings**, beating Indiranagar (21,853) by 19% and MG Road (20,983) by 24%. Meanwhile, **Sri Sathya Sai Hospital** records a **10.56× morning commuter surge** (4,966 exits vs 470 entries between 7–10 AM), and **6 PM (18:00–19:00)** is the network's heaviest crush hour (9.84% of all rides).
2. **BBMP spends less on Urban Forestry (₹51.69 Cr) than on Street Dog Maintenance (₹60 Cr) while parking ₹73,600 Cr off-budget.**
   In FY 2025–26 (BE), **Public Works claims 72% (₹14,249.98 Cr)** of BBMP's ₹19,927.08 Cr budget, whereas **Urban Forestry receives just 0.3% (₹51.69 Cr)**. Simultaneously, **₹73,600 Cr** of transport mega-projects (including ₹42,000 Cr of urban tunnel roads) sits off-budget in a Special Purpose Vehicle (SPV), **3.7× the city's annual budget**.
3. **West & North Bengaluru hold 58.8% of IISc's 80 critically groundwater-stressed wards.**
   Contrary to East-only water crisis narratives, IISc Bengaluru's *Interim Report II* (Jan 2025) flags **26 wards in West** and **21 in North** (47 of 80 = 58.8%), compared with **10 wards (12.5%) in East Bengaluru**.

---

## Key Features

- **Interactive 3D MapLibre GL Bengaluru Atlas:** All 83 operational Namma Metro stations (Purple, Green, and Yellow lines) rendered as 3D extruded ridership towers over dark vector tiles (`OpenFreeMap`), with a 3D/2D camera toggle and a 3-way layer toggle (`Namma Metro (83)` | `Overlay Both` | `IISc Water Wards (80)` with WebGL heatmap).
- **Live Station Inspector:** Click any 3D station tower or table row to inspect weekday/weekend splits, AM exit/entry tidal ratios, peak hour, and its 24-hour Apache ECharts entry vs exit curve.
- **BBMP Budget 2025–26 Explorer (Apache ECharts 5):** Interactive **Sankey money-flow diagram**, proportional **Treemap**, 24-hour **Radial Commuter Clock**, 7-year receipts & OSR flip, ₹73,600 Cr SPV mega-projects shadow, and searchable tables.
- **Grounded Civic AI Analyst:** Works immediately in **Zero-Key Local Mode** with deterministic exact row citations across all datasets, and optionally supports a user-supplied free Google Gemini API key (`gemini-2.0-flash`, stored only in browser `localStorage`) grounded strictly in retrieved data rows.

---

## Exact Data Sources & Provenance

All processed JSON/CSV outputs in `data/processed/` are generated reproducibly by `scripts/prepare_data.py` (Python standard library only, zero external packages).

> **Note on OpenCity.in:** OpenCity (`https://data.opencity.in`) hosts Bengaluru civic catalogs including BBMP Budget 2025–26 and IISc Groundwater datasets; because `data.opencity.in` enforces Cloudflare browser challenges on automated scripts, `scripts/prepare_data.py` pulls directly from verified open mirrors and primary documents below with exact attribution.

| Dataset | Exact Source URL | Coverage / Date | License / Publisher |
|---|---|---|---|
| **BMRCL Namma Metro Station-wise Hourly Ridership (Entries & Exits, RTI Act 2005)** | `https://raw.githubusercontent.com/Vonter/bmrcl-ridership-hourly/main/data/station-hourly.csv.zip` & `station-hourly-exits.csv.zip` | 1–18 Aug 2025 & 1–30 Sep 2025 (48 days, 83 stations, 92,280 entry + 95,616 exit rows) | BMRCL via RTI / Vonter (ODbL) |
| **BMRCL Official GTFS Station Coordinates** | `https://raw.githubusercontent.com/iswnischay/nammametro/main/data/gtfs/stops.txt` | 2025 (83 operational stations, matched 83/83) | BMRCL GTFS |
| **Namma Metro Daily Ridership & Ticketing Mix** | `https://raw.githubusercontent.com/thecont1/namma-metro-ridership-tracker/main/NammaMetro_Ridership_Dataset.csv` | 26 Oct 2024 – 21 Dec 2026 (512 days) | BMRCL Official Daily Releases |
| **BBMP Budget 2025–26 & 7-Year Fiscal Audit** | `https://www.janaagraha.org/wp-content/uploads/2025/04/Janaagrahas-analysis-of-BBMP-Budget-2025_26.pdf` | FY 2019–20 (Actuals) to FY 2025–26 (Budget Estimates) | Janaagraha Analysis (Mar 2025) from BBMP Budget Books & OpenCity.in |
| **IISc Bengaluru 80 Critically Groundwater-Stressed Wards** | `https://raw.githubusercontent.com/SundareshPrasanna/neer-vazhvu/main/public/data/bangalore-iisc-stress-wards-2025.json` | January 2025 (80 legacy BBMP wards mapped to GBA corporations) | IISc Bengaluru (Prof. Lakshminarayana & Prof. Sekhar Muddu) via OpenCity mirror (CC BY-NC-SA 4.0) |

---

## Reproducing Data & Running Locally

```bash
# 1. Re-download all raw public sources and rebuild data/processed/*
python3 scripts/prepare_data.py --download

# 2. Run automated unit tests (dataset integrity + analytics + AI analyst)
node --test tests/*.test.js

# 3. Serve locally (zero build step)
python3 -m http.server 8771
# Open http://localhost:8771
```

---

## Built By

**Diya Bajaj** — GitHub: [@Diyu04](https://github.com/Diyu04) · Email: `diyabajaj04@gmail.com`
