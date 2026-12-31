# Launch Posts & Resume Bullets — Namma Bengaluru Pulse

---

## X (Twitter) Thread / Post

I pulled 33.8 million real BMRCL RTI hourly metro trips, the ₹19,927 Cr BBMP Budget 2025-26, and IISc's 80 groundwater-stressed wards into one interactive open-data explorer for Bengaluru.

Three numbers that genuinely surprised me:

1. Benniganahalli (26,055 daily boardings) is Bengaluru's #2 busiest metro station, beating Indiranagar (21,853) by 19% and MG Road (20,983) by 24%. Meanwhile, Sri Sathya Sai Hospital sees a 10.56x morning job-hub surge (4,966 exits vs 470 entries from 7-10 AM).

2. BBMP allocated 72% (₹14,250 Cr) to Public Works and just 0.3% (₹51.69 Cr) to Urban Forestry, literally less than ₹60 Cr for street dog maintenance. Meanwhile, ₹73,600 Cr of tunnel and flyover projects (3.7x the entire city budget) sits off-budget in an SPV.

3. Everyone blames East Bengaluru for the water crisis, yet IISc's Jan 2025 report flags 47 of 80 critically groundwater-stressed wards (58.8%) in West (26) and North (21) Bengaluru, versus just 10 wards (12.5%) in East.

Explore all 83 stations on the map, overlay the 80 IISc water wards, or query the grounded Civic AI Analyst (works with zero API keys):
https://diyu04.github.io/namma-bengaluru-pulse/

Code + reproducible data script: https://github.com/Diyu04/namma-bengaluru-pulse

#Bengaluru #NammaMetro #OpenData #CivicTech #DataVisualization

---

## LinkedIn Post

Most debates about Bengaluru traffic, municipal budgets, and water shortages rely on anecdotes. I wanted to see what the actual public records say, so I built **Namma Bengaluru Pulse**, an interactive civic data atlas powered strictly by verified public datasets.

I combined 92,280 hourly BMRCL RTI station boarding records (33.84M trips across all 83 operational Purple, Green, and Yellow Line stations), 512 days of official BMRCL ticketing data, Janaagraha's audit of the ₹19,927 Cr BBMP Budget 2025-26, and IISc Bengaluru's Jan 2025 groundwater stress report.

Three real findings that stood out:

1. **The hidden #2 metro hub:** Everyone guesses MG Road or Indiranagar after Majestic. In the RTI data, ORR feeder **Benniganahalli** ranks #2 at 26,055 average daily entries, outpacing Indiranagar by 19% and MG Road by 24%. On the Yellow Line's launch (Aug 11, 2025), system ridership jumped +17.9% immediately, and NCMC card usage has grown 35.9x since Oct 2024.
2. **A ₹73,600 Cr off-budget shadow:** BBMP's FY 2025-26 budget puts 72% (₹14,250 Cr) into Public Works and only 0.3% (₹51.69 Cr) into Urban Forestry, less than the ₹60 Cr earmarked for street dog maintenance. Outside municipal books, ₹73,600 Cr of tunnel roads and elevated corridors (3.7x the entire annual budget) is routed through a Special Purpose Vehicle.
3. **The groundwater geography myth:** In IISc's 80-ward critical stress inventory, West (26 wards) and North (21 wards) Bengaluru account for 58.8% of critically stressed wards, compared to 12.5% (10 wards) in East Bengaluru.

What I built into the app:
- An interactive Leaflet map sized by real station ridership with a 3-way toggle to overlay IISc's 80 water-stressed wards
- Live 24-hour station entry vs exit tidal curves and searchable tables for all 83 stations and BBMP budget heads
- A Grounded Civic AI Analyst that runs instantly in Zero-Key Local Mode with exact cited data rows (plus optional Google Gemini API synthesis)
- Zero-build ES Modules, reproducible Python data pipeline, automated Node unit tests, and CI/CD deployment to GitHub Pages

Try it live: https://diyu04.github.io/namma-bengaluru-pulse/
GitHub repo: https://github.com/Diyu04/namma-bengaluru-pulse

Would love to hear which Bengaluru civic dataset I should layer in next!

#Bengaluru #CivicTech #OpenData #DataAnalytics #NammaMetro #PublicFinance #PortfolioProject

---

## Resume Bullets (Pick Either or Use Both)

- **Namma Bengaluru Pulse — Civic Open-Data Atlas & Grounded AI Analyst** (`JavaScript ES Modules, Leaflet, Chart.js, Python, Node Test Runner, GitHub Actions`): Engineered a reproducible Python ETL pipeline and interactive geospatial web app analyzing **33.84M BMRCL RTI hourly metro trips (83 stations)**, **₹19,927 Cr BBMP FY 2025–26 budget tables**, and **80 IISc groundwater-stressed wards**, uncovering commuter tidal surges (10.56× AM exit/entry peak) and municipal allocation gaps.
- Built a **Zero-Key Grounded Civic AI Analyst** (with optional Gemini 2.0 Flash synthesis) that retrieves and cites exact dataset rows to prevent hallucinations, backed by automated `node --test` data-integrity tests and a zero-build GitHub Pages CI/CD pipeline.
