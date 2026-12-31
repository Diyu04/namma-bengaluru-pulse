#!/usr/bin/env python3
"""
Reproducible data ingestion & preparation script for Namma Bengaluru Pulse.

Downloads and parses 100% real public datasets (zero synthetic or fabricated numbers):
1. BMRCL Namma Metro Station-wise Hourly Ridership (RTI Act, 2005)
   Source: https://github.com/Vonter/bmrcl-ridership-hourly (ODbL, sourced from BMRCL RTI)
   Period: 1-18 Aug 2025 & 1-30 Sep 2025 (48 days, 83 stations, 92,280 entry + 95,616 exit rows)
2. BMRCL Official GTFS Station Coordinates
   Source: https://github.com/iswnischay/nammametro (data/gtfs/stops.txt, BMRCL GTFS)
3. Namma Metro Daily System Ridership & Ticketing Mix
   Source: https://github.com/thecont1/namma-metro-ridership-tracker (BMRCL official daily stats)
   Period: 26 Oct 2024 - 21 Dec 2026 (512 days)
4. BBMP Budget 2025-26 Official Financial Figures (FY 2019-20 Actuals to FY 2025-26 BE)
   Source: Janaagraha Analysis of BBMP Budget 2025-26 (March 2025, from BBMP Budget Books)
   URL: https://www.janaagraha.org/wp-content/uploads/2025/04/Janaagrahas-analysis-of-BBMP-Budget-2025_26.pdf
   Cross-checked with BBMP Budget 2025-26 official highlights & OpenCity Bengaluru portal
   (https://data.opencity.in/dataset/bbmp-budget-2025-26)
5. IISc Bengaluru 80 Critically Groundwater-Stressed Wards (Interim Report II, Jan 2025)
   Source: IISc Bengaluru (Prof. Lakshminarayana & Prof. Sekhar Muddu) via OpenCity mirror /
           SundareshPrasanna/neer-vazhvu (public/data/bangalore-iisc-stress-wards-2025.json)

Usage:
  python3 scripts/prepare_data.py             # Parse cached raw files in data/raw/
  python3 scripts/prepare_data.py --download  # Re-download all raw files first, then parse
"""

import argparse
import csv
import datetime
import io
import json
import pathlib
import urllib.request
import zipfile
from collections import Counter, defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw"
OUT_DIR = ROOT / "data" / "processed"

SOURCES = {
    "station-hourly.csv.zip": {
        "url": "https://raw.githubusercontent.com/Vonter/bmrcl-ridership-hourly/main/data/station-hourly.csv.zip",
        "title": "BMRCL Namma Metro Station-wise Hourly Ridership (Entries, RTI Act 2005)",
        "publisher": "BMRCL via RTI / Vonter/bmrcl-ridership-hourly (ODbL)",
        "date_range": "2025-08-01 to 2025-08-18 & 2025-09-01 to 2025-09-30 (48 days)",
    },
    "station-hourly-exits.csv.zip": {
        "url": "https://raw.githubusercontent.com/Vonter/bmrcl-ridership-hourly/main/data/station-hourly-exits.csv.zip",
        "title": "BMRCL Namma Metro Station-wise Hourly Ridership (Exits, RTI Act 2005)",
        "publisher": "BMRCL via RTI / Vonter/bmrcl-ridership-hourly (ODbL)",
        "date_range": "2025-08-01 to 2025-08-18 & 2025-09-01 to 2025-09-30 (48 days)",
    },
    "bmrcl-gtfs-stops.txt": {
        "url": "https://raw.githubusercontent.com/iswnischay/nammametro/main/data/gtfs/stops.txt",
        "title": "BMRCL Official GTFS Station Coordinates & Stop Codes",
        "publisher": "BMRCL GTFS via iswnischay/nammametro",
        "date_range": "2025 (83 operational stations across Purple, Green, Yellow lines)",
    },
    "NammaMetro_Ridership_Dataset.csv": {
        "url": "https://raw.githubusercontent.com/thecont1/namma-metro-ridership-tracker/main/NammaMetro_Ridership_Dataset.csv",
        "title": "Namma Metro Daily Ridership & Payment Mode Dataset",
        "publisher": "BMRCL Official Daily Releases via thecont1/namma-metro-ridership-tracker",
        "date_range": "2024-10-26 to 2026-12-21 (512 days)",
    },
    "Janaagraha_BBMP_Budget_2025_26.pdf": {
        "url": "https://www.janaagraha.org/wp-content/uploads/2025/04/Janaagrahas-analysis-of-BBMP-Budget-2025_26.pdf",
        "title": "BBMP Budget 2025-26: Official Outlay, Sector Allocations & 7-Year Receipts",
        "publisher": "BBMP Budget Books (2019-20 to 2025-26) / Janaagraha Analysis (Mar 2025) & OpenCity.in",
        "date_range": "FY 2019-20 (Actuals) to FY 2025-26 (Budget Estimates)",
    },
    "bangalore-iisc-stress-wards-2025.json": {
        "url": "https://raw.githubusercontent.com/SundareshPrasanna/neer-vazhvu/main/public/data/bangalore-iisc-stress-wards-2025.json",
        "title": "IISc Groundwater Outlook of Bengaluru City - 80 Critical Wards (Interim Report II)",
        "publisher": "IISc Bengaluru (Prof. Lakshminarayana & Prof. Sekhar Muddu) via OpenCity / neer-vazhvu",
        "date_range": "January 2025 (80 critically groundwater-stressed BBMP wards)",
    },
}

# Ordered station topology per operational line (from Vonter/bmrcl-ridership-hourly enhance.py)
LINE_TOPOLOGY = {
    "purple": [
        "Challaghatta",
        "Kengeri",
        "Kengeri Bus Terminal",
        "Pattanagere",
        "Jnanabharathi",
        "Rajarajeshwari Nagar",
        "Pantharapalya - Nayandahalli",
        "Mysore Road",
        "Deepanjali Nagar",
        "Attiguppe",
        "Vijayanagar",
        "Sri Balagangadharanatha Swamiji Station, Hosahalli",
        "Magadi Road",
        "Krantivira Sangolli Rayanna Railway Station",
        "Nadaprabhu Kempegowda Station, Majestic",
        "Sir M. Visvesvaraya Stn., Central College",
        "Dr. B. R. Ambedkar Station, Vidhana Soudha",
        "Cubbon Park",
        "Mahatma Gandhi Road",
        "Trinity",
        "Halasuru",
        "Indiranagar",
        "Swami Vivekananda Road",
        "Baiyappanahalli",
        "Benniganahalli",
        "Krishnarajapura",
        "Singayyanapalya",
        "Garudacharpalya",
        "Hoodi",
        "Seetharampalya",
        "Kundalahalli",
        "Nallurahalli",
        "Sri Sathya Sai Hospital",
        "Pattandur Agrahara",
        "Kadugodi Tree Park",
        "Hopefarm Channasandra",
        "Whitefield (Kadugodi)",
    ],
    "green": [
        "Madavara",
        "Chikkabidarakallu",
        "Manjunathanagara",
        "Nagasandra",
        "Dasarahalli",
        "Jalahalli",
        "Peenya Industry",
        "Peenya",
        "Goraguntepalya",
        "Yeshwantpur",
        "Sandal Soap Factory",
        "Mahalakshmi",
        "Rajajinagar",
        "Mahakavi Kuvempu Road",
        "Srirampura",
        "Mantri Square Sampige Road",
        "Nadaprabhu Kempegowda Station, Majestic",
        "Chickpete",
        "Krishna Rajendra Market",
        "National College",
        "Lalbagh",
        "South End Circle",
        "Jayanagar",
        "Rashtreeya Vidyalaya Road",
        "Banashankari",
        "Jaya Prakash Nagar",
        "Yelachenahalli",
        "Konanakunte Cross",
        "Doddakallasandra",
        "Vajarahalli",
        "Thalaghattapura",
        "Silk Institute",
    ],
    "yellow": [
        "Rashtreeya Vidyalaya Road",
        "Ragigudda",
        "Jayadeva Hospital",
        "BTM Layout",
        "Central Silk Board",
        "Bommanahalli",
        "Hongasandra",
        "Kudlu Gate",
        "Singasandra",
        "Hosa Road",
        "Beratena Agrahara",
        "Electronic City",
        "Infosys Foundation Konappana Agrahara",
        "Huskur Road",
        "Biocon Hebbagodi",
        "Delta Electronics Bommasandra",
    ],
}

SHORT_NAMES = {
    "Nadaprabhu Kempegowda Station, Majestic": "Majestic (Interchange)",
    "Dr. B. R. Ambedkar Station, Vidhana Soudha": "Vidhana Soudha",
    "Sir M. Visvesvaraya Stn., Central College": "Central College",
    "Krantivira Sangolli Rayanna Railway Station": "KSR Railway Station",
    "Sri Balagangadharanatha Swamiji Station, Hosahalli": "Hosahalli",
    "Infosys Foundation Konappana Agrahara": "Konappana Agrahara (Infosys)",
    "Delta Electronics Bommasandra": "Bommasandra",
    "Pantharapalya - Nayandahalli": "Nayandahalli",
    "Mantri Square Sampige Road": "Sampige Road (Mantri Sq)",
    "Rashtreeya Vidyalaya Road": "RV Road (Interchange)",
    "Mahatma Gandhi Road": "MG Road",
    "Swami Vivekananda Road": "SV Road",
    "Krishna Rajendra Market": "KR Market",
    "Whitefield (Kadugodi)": "Whitefield (Kadugodi)",
    "Mahakavi Kuvempu Road": "Kuvempu Road",
}


def download_all():
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for filename, meta in SOURCES.items():
        dest = RAW_DIR / filename
        print(f"Downloading {filename} <- {meta['url']}")
        req = urllib.request.Request(
            meta["url"],
            headers={"User-Agent": "NammaBengaluruPulse-DataPrep/1.0"},
        )
        with urllib.request.urlopen(req, timeout=60) as resp:
            dest.write_bytes(resp.read())
        print(f"  Saved {dest.stat().st_size:,} bytes")


def load_gtfs_stops():
    stops = {}
    with open(RAW_DIR / "bmrcl-gtfs-stops.txt", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["location_type"] == "1":
                stops[r["stop_name"]] = {
                    "code": r["stop_code"],
                    "lat": round(float(r["stop_lat"]), 6),
                    "lng": round(float(r["stop_lon"]), 6),
                }
    return stops


def load_zipped_semicolon_csv(path):
    with zipfile.ZipFile(path) as zf:
        csv_name = zf.namelist()[0]
        with zf.open(csv_name) as f:
            return list(csv.DictReader(io.TextIOWrapper(f, encoding="utf-8"), delimiter=";"))


def build_metro_data():
    gtfs = load_gtfs_stops()
    entries = load_zipped_semicolon_csv(RAW_DIR / "station-hourly.csv.zip")
    exits = load_zipped_semicolon_csv(RAW_DIR / "station-hourly-exits.csv.zip")

    station_lines = defaultdict(list)
    for line_name, st_list in LINE_TOPOLOGY.items():
        for st in st_list:
            station_lines[st].append(line_name)

    st_entries = Counter()
    st_exits = Counter()
    st_days = defaultdict(set)
    st_weekday_entries = Counter()
    st_weekday_days = defaultdict(set)
    st_weekend_entries = Counter()
    st_weekend_days = defaultdict(set)
    st_am_entries = Counter()
    st_am_exits = Counter()
    st_pm_entries = Counter()
    st_pm_exits = Counter()
    st_hourly_entries = defaultdict(lambda: [0] * 24)
    st_hourly_exits = defaultdict(lambda: [0] * 24)

    system_hourly_entries = [0] * 24
    system_hourly_exits = [0] * 24
    daily_entries = Counter()
    daily_by_line = defaultdict(Counter)
    sep_line_totals = Counter()

    for row in entries:
        st = row["Station"]
        d = row["Date"]
        h = int(row["Hour"])
        v = int(row["Ridership"])
        dow = datetime.date.fromisoformat(d).weekday()  # 0=Mon..6=Sun

        st_entries[st] += v
        st_days[st].add(d)
        st_hourly_entries[st][h] += v
        system_hourly_entries[h] += v
        daily_entries[d] += v

        if dow < 5:
            st_weekday_entries[st] += v
            st_weekday_days[st].add(d)
        else:
            st_weekend_entries[st] += v
            st_weekend_days[st].add(d)

        if 7 <= h <= 10:
            st_am_entries[st] += v
        elif 17 <= h <= 20:
            st_pm_entries[st] += v

        lns = station_lines[st]
        line_key = lns[0] if len(lns) == 1 else "interchange"
        daily_by_line[d][line_key] += v
        if d.startswith("2025-09"):
            sep_key = lns[0] if len(lns) == 1 else "+".join(lns)
            sep_line_totals[sep_key] += v

    for row in exits:
        st = row["Station"]
        h = int(row["Hour"])
        v = int(row["Ridership"])
        st_exits[st] += v
        st_hourly_exits[st][h] += v
        system_hourly_exits[h] += v
        if 7 <= h <= 10:
            st_am_exits[st] += v
        elif 17 <= h <= 20:
            st_pm_exits[st] += v

    all_stations = sorted(st_entries.keys())
    assert len(all_stations) == 83, f"Expected 83 stations, got {len(all_stations)}"

    stations_out = []
    for st in all_stations:
        if st not in gtfs:
            raise ValueError(f"Station missing in GTFS: {st}")
        active_days = len(st_days[st])
        tot_en = st_entries[st]
        tot_ex = st_exits[st]
        avg_daily = round(tot_en / active_days)
        wd_days = len(st_weekday_days[st]) or 1
        we_days = len(st_weekend_days[st]) or 1
        avg_weekday = round(st_weekday_entries[st] / wd_days)
        avg_weekend = round(st_weekend_entries[st] / we_days)

        am_ratio = round(st_am_exits[st] / st_am_entries[st], 2) if st_am_entries[st] > 0 else 0.0
        peak_hour_idx = max(range(24), key=lambda hr: st_hourly_entries[st][hr])
        peak_hour_avg = round(st_hourly_entries[st][peak_hour_idx] / active_days)

        if am_ratio >= 2.0:
            commuter_profile = "Job Hub"
        elif am_ratio <= 0.45:
            commuter_profile = "Residential Origin"
        else:
            commuter_profile = "Balanced / Transit Hub"

        lns = station_lines[st]
        stations_out.append({
            "name": st,
            "short_name": SHORT_NAMES.get(st, st),
            "code": gtfs[st]["code"],
            "lat": gtfs[st]["lat"],
            "lng": gtfs[st]["lng"],
            "lines": lns,
            "primary_line": "interchange" if len(lns) > 1 else lns[0],
            "is_interchange": len(lns) > 1,
            "active_days": active_days,
            "total_entries": tot_en,
            "total_exits": tot_ex,
            "avg_daily_entries": avg_daily,
            "avg_daily_exits": round(tot_ex / active_days),
            "avg_weekday_entries": avg_weekday,
            "avg_weekend_entries": avg_weekend,
            "am_exit_entry_ratio": am_ratio,
            "commuter_profile": commuter_profile,
            "peak_hour": peak_hour_idx,
            "peak_hour_avg_entries": peak_hour_avg,
            "hourly_avg_entries": [round(x / active_days) for x in st_hourly_entries[st]],
            "hourly_avg_exits": [round(x / active_days) for x in st_hourly_exits[st]],
        })

    stations_out.sort(key=lambda x: -x["avg_daily_entries"])
    for idx, s in enumerate(stations_out, 1):
        s["rank"] = idx

    # Line polylines from ordered GTFS station coordinates
    polylines = {}
    for line_name, st_list in LINE_TOPOLOGY.items():
        polylines[line_name] = [
            [gtfs[st]["lat"], gtfs[st]["lng"]] for st in st_list
        ]

    # Daily RTI time series (Aug 1-18 + Sep 1-30, 2025)
    rti_daily = []
    for d in sorted(daily_entries.keys()):
        rti_daily.append({
            "date": d,
            "total": daily_entries[d],
            "purple": daily_by_line[d]["purple"],
            "green": daily_by_line[d]["green"],
            "yellow": daily_by_line[d]["yellow"],
            "interchange": daily_by_line[d]["interchange"],
        })

    # September 2025 full-month line share (all 3 lines operational for all 30 days)
    sep_total = sum(sep_line_totals.values())
    line_share_sep = [
        {
            "key": "purple",
            "label": "Purple Line (36 excl. stns)",
            "entries": sep_line_totals["purple"],
            "share_pct": round(sep_line_totals["purple"] / sep_total * 100, 2),
        },
        {
            "key": "green",
            "label": "Green Line (30 excl. stns)",
            "entries": sep_line_totals["green"],
            "share_pct": round(sep_line_totals["green"] / sep_total * 100, 2),
        },
        {
            "key": "yellow",
            "label": "Yellow Line (15 excl. stns)",
            "entries": sep_line_totals["yellow"],
            "share_pct": round(sep_line_totals["yellow"] / sep_total * 100, 2),
        },
        {
            "key": "purple+green",
            "label": "Majestic (Purple + Green)",
            "entries": sep_line_totals["purple+green"],
            "share_pct": round(sep_line_totals["purple+green"] / sep_total * 100, 2),
        },
        {
            "key": "green+yellow",
            "label": "RV Road (Green + Yellow)",
            "entries": sep_line_totals["green+yellow"],
            "share_pct": round(sep_line_totals["green+yellow"] / sep_total * 100, 2),
        },
    ]

    # Pre vs Post Yellow Line launch (Aug 1-10 vs Aug 11-18, 2025)
    aug_pre_vals = [daily_entries[d] for d in sorted(daily_entries) if "2025-08-01" <= d <= "2025-08-10"]
    aug_post_vals = [daily_entries[d] for d in sorted(daily_entries) if "2025-08-11" <= d <= "2025-08-18"]

    # Daily system-wide ridership & ticketing tracker (512 days, Oct 2024 - Dec 2026)
    tracker_rows = []
    with open(RAW_DIR / "NammaMetro_Ridership_Dataset.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            dt = datetime.datetime.strptime(r["Record Date"], "%d-%m-%Y").date()
            smart = int(r["Total Smart Cards"])
            tokens = int(r["Total Tokens"])
            ncmc = int(r["Total NCMC"])
            grp = int(r["Group Ticket"])
            qr = int(r["Total QR"])
            qr_wa = int(r["QR WhatsApp"])
            qr_nm = int(r["QR NammaMetro"])
            qr_ondc = int(r["QR ONDC"])
            total = smart + tokens + ncmc + grp + qr
            tracker_rows.append({
                "date": dt.isoformat(),
                "month": dt.strftime("%Y-%m"),
                "total": total,
                "smart_cards": smart,
                "tokens": tokens,
                "ncmc": ncmc,
                "qr": qr,
                "group": grp,
                "qr_whatsapp": qr_wa,
                "qr_nammametro": qr_nm,
                "qr_ondc": qr_ondc,
            })

    tracker_rows.sort(key=lambda x: x["date"])
    monthly_bucket = defaultdict(list)
    for r in tracker_rows:
        monthly_bucket[r["month"]].append(r)

    monthly_tracker = []
    for ym in sorted(monthly_bucket.keys()):
        grp_rows = monthly_bucket[ym]
        n = len(grp_rows)
        monthly_tracker.append({
            "month": ym,
            "days": n,
            "avg_daily_total": round(sum(x["total"] for x in grp_rows) / n),
            "peak_day_total": max(x["total"] for x in grp_rows),
            "avg_smart_cards": round(sum(x["smart_cards"] for x in grp_rows) / n),
            "avg_tokens": round(sum(x["tokens"] for x in grp_rows) / n),
            "avg_ncmc": round(sum(x["ncmc"] for x in grp_rows) / n),
            "avg_qr": round(sum(x["qr"] for x in grp_rows) / n),
            "avg_qr_ondc": round(sum(x["qr_ondc"] for x in grp_rows) / n),
            "million_plus_days": sum(1 for x in grp_rows if x["total"] >= 1_000_000),
        })

    peak_tracker_day = max(tracker_rows, key=lambda x: x["total"])
    peak_rti_day = max(rti_daily, key=lambda x: x["total"])

    # Export clean CSV summary for data transparency
    csv_out = OUT_DIR / "metro_stations_summary.csv"
    with open(csv_out, "w", newline="", encoding="utf-8") as f:
        fields = [
            "rank", "code", "name", "primary_line", "lat", "lng", "active_days",
            "total_entries", "total_exits", "avg_daily_entries", "avg_weekday_entries",
            "avg_weekend_entries", "am_exit_entry_ratio", "commuter_profile", "peak_hour",
        ]
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for s in stations_out:
            w.writerow({k: s[k] for k in fields})

    return {
        "summary": {
            "rti_entry_rows": len(entries),
            "rti_exit_rows": len(exits),
            "station_count": len(stations_out),
            "rti_days": len(rti_daily),
            "rti_period": "2025-08-01 to 2025-08-18 & 2025-09-01 to 2025-09-30",
            "rti_total_entries": sum(st_entries.values()),
            "rti_total_exits": sum(st_exits.values()),
            "sep_2025_total_entries": sep_total,
            "sep_2025_avg_daily": round(sep_total / 30),
            "aug_pre_yellow_avg": round(sum(aug_pre_vals) / len(aug_pre_vals)),
            "aug_post_yellow_avg": round(sum(aug_post_vals) / len(aug_post_vals)),
            "yellow_launch_pct_jump": round(
                (sum(aug_post_vals) / len(aug_post_vals) - sum(aug_pre_vals) / len(aug_pre_vals))
                / (sum(aug_pre_vals) / len(aug_pre_vals)) * 100, 1
            ),
            "peak_rti_day": peak_rti_day,
            "peak_hour_system": max(range(24), key=lambda h: system_hourly_entries[h]),
            "peak_hour_share_pct": round(
                max(system_hourly_entries) / sum(system_hourly_entries) * 100, 2
            ),
            "tracker_days": len(tracker_rows),
            "tracker_period": f"{tracker_rows[0]['date']} to {tracker_rows[-1]['date']}",
            "tracker_peak_day": peak_tracker_day,
            "tracker_million_plus_days": sum(1 for r in tracker_rows if r["total"] >= 1_000_000),
            "ncmc_first_day": tracker_rows[0]["ncmc"],
            "ncmc_last_day": tracker_rows[-1]["ncmc"],
            "ncmc_growth_multiple": round(tracker_rows[-1]["ncmc"] / tracker_rows[0]["ncmc"], 1),
        },
        "line_share_sep": line_share_sep,
        "system_hourly": [
            {
                "hour": h,
                "label": f"{h:02d}:00",
                "avg_entries": round(system_hourly_entries[h] / len(rti_daily)),
                "avg_exits": round(system_hourly_exits[h] / len(rti_daily)),
                "total_entries": system_hourly_entries[h],
                "share_pct": round(system_hourly_entries[h] / sum(system_hourly_entries) * 100, 2),
            }
            for h in range(24)
        ],
        "rti_daily": rti_daily,
        "monthly_tracker": monthly_tracker,
        "polylines": polylines,
        "stations": stations_out,
    }


def build_bbmp_budget_data():
    """
    Structured directly from Janaagraha Analysis of BBMP Budget 2025-26 (March 2025,
    citing official BBMP Budget Books 2019-20 to 2025-26) and official BBMP Budget 2025-26
    allocations. Every rupee figure is verbatim from the primary document; derived crore
    estimates for percentage-only functional slices are explicitly flagged.
    """
    pdf_path = RAW_DIR / "Janaagraha_BBMP_Budget_2025_26.pdf"
    assert pdf_path.exists() and pdf_path.stat().st_size > 500_000, "Missing primary BBMP PDF"

    total_expenditure_cr = 19927.08
    total_receipts_cr = 19930.64

    expenditure_heads = [
        {"head": "Development Works (Capital)", "crore": 12952.20, "share_pct": 65.0, "type": "Capital", "source_page": "Janaagraha p. 8"},
        {"head": "Operation & Maintenance", "crore": 1968.70, "share_pct": 9.9, "type": "Revenue", "source_page": "Janaagraha p. 8"},
        {"head": "Establishment Expenses (Salaries)", "crore": 1751.23, "share_pct": 8.8, "type": "Revenue", "source_page": "Janaagraha p. 8-9"},
        {"head": "Solid Waste Management (BSWML)", "crore": 1400.00, "share_pct": 7.0, "type": "Revenue/Service", "source_page": "Janaagraha p. 8"},
        {"head": "Programme Expenses (Health, Ed, Welfare)", "crore": 857.00, "share_pct": 4.3, "type": "Revenue", "source_page": "Janaagraha p. 8"},
        {"head": "Refund of Deposits & Cess", "crore": 604.00, "share_pct": 3.0, "type": "Other", "source_page": "Janaagraha p. 8"},
        {"head": "Administrative Expenses", "crore": 393.00, "share_pct": 2.0, "type": "Revenue", "source_page": "Janaagraha p. 8"},
    ]

    departments = [
        {"department": "Public Works", "share_pct": 72.0, "crore": 14249.98, "exact_published": True, "notes": "Roads, flyovers, white topping, ward works & capital infrastructure (Janaagraha p. 9)"},
        {"department": "Solid Waste Management", "share_pct": 12.0, "crore": round(total_expenditure_cr * 0.12, 2), "exact_published": False, "notes": "BSWML ₹1,400 Cr + Pourakarmika salaries ₹500 Cr + legacy waste/leachate grants (~98L tonnes legacy waste)"},
        {"department": "General Administration", "share_pct": 4.0, "crore": round(total_expenditure_cr * 0.04, 2), "exact_published": False, "notes": "Core municipal establishment & governance operations (Janaagraha p. 8-9)"},
        {"department": "Social Welfare", "share_pct": 4.0, "crore": round(total_expenditure_cr * 0.04, 2), "exact_published": False, "notes": "Gruha Bhagya housing ₹130 Cr, Pourakarmika pension corpus, welfare schemes"},
        {"department": "Public Health", "share_pct": 3.0, "crore": round(total_expenditure_cr * 0.03, 2), "exact_published": False, "notes": "Brand Bengaluru health outlay, clinics, animal welfare (₹60 Cr street dog maintenance)"},
        {"department": "Revenue", "share_pct": 3.0, "crore": round(total_expenditure_cr * 0.03, 2), "exact_published": False, "notes": "GIS e-Khata digitization, property tax & non-tax fee collection systems"},
        {"department": "Horticulture", "share_pct": 2.0, "crore": round(total_expenditure_cr * 0.02, 2), "exact_published": False, "notes": "Maintenance & fencing of 1,280 parks (₹118 Cr) & Parks/Playgrounds development (₹92 Cr)"},
        {"department": "Town Planning & Regulation", "share_pct": 1.0, "crore": round(total_expenditure_cr * 0.01, 2), "exact_published": False, "notes": "Nambike-Nakshe automated plan approval & Premium FAR enforcement"},
        {"department": "Public Education", "share_pct": 1.0, "crore": 183.69, "exact_published": True, "notes": "Educational programs ₹120.35 Cr, playgrounds ₹30 Cr, school maintenance ₹23.34 Cr, Shikshana Bengaluru ₹10 Cr"},
        {"department": "Urban Forestry", "share_pct": 0.3, "crore": 51.69, "exact_published": True, "notes": "BBMP Forest Department FY 2025-26 — 0.3% of total outlay, smaller than ₹60 Cr street dog maintenance"},
    ]

    receipts_history = [
        {"fy": "2019-20 (A)", "osr": 3418, "grants": 2707, "extraordinary": 220, "property_tax": 2058, "non_tax": 998, "other_tax_cess": 362, "receipts_variance_pct": 41, "exp_variance_pct": 42},
        {"fy": "2020-21 (A)", "osr": 3421, "grants": 3825, "extraordinary": 233, "property_tax": 2101, "non_tax": 935, "other_tax_cess": 384, "receipts_variance_pct": 30, "exp_variance_pct": 31},
        {"fy": "2021-22 (A)", "osr": 3714, "grants": 4830, "extraordinary": 321, "property_tax": 2162, "non_tax": 1162, "other_tax_cess": 390, "receipts_variance_pct": 5, "exp_variance_pct": -12},
        {"fy": "2022-23 (A)", "osr": 4136, "grants": 4603, "extraordinary": 433, "property_tax": 2397, "non_tax": 1305, "other_tax_cess": 434, "receipts_variance_pct": 16, "exp_variance_pct": 13},
        {"fy": "2023-24 (A)", "osr": 4619, "grants": 4109, "extraordinary": 462, "property_tax": 2771, "non_tax": 1333, "other_tax_cess": 515, "receipts_variance_pct": 23, "exp_variance_pct": 21},
        {"fy": "2024-25 (RE)", "osr": 5566, "grants": 4078, "extraordinary": 673, "property_tax": 3815, "non_tax": 1075, "other_tax_cess": 676, "receipts_variance_pct": None, "exp_variance_pct": None},
        {"fy": "2025-26 (BE)", "osr": 10215, "grants": 8779, "extraordinary": 935, "property_tax": 4100, "non_tax": 5397, "other_tax_cess": 718, "receipts_variance_pct": None, "exp_variance_pct": None},
    ]
    for r in receipts_history:
        r["total"] = r["osr"] + r["grants"] + r["extraordinary"]
        r["property_tax_share_of_osr_pct"] = round(r["property_tax"] / r["osr"] * 100, 1)
        r["non_tax_share_of_osr_pct"] = round(r["non_tax"] / r["osr"] * 100, 1)

    spv_megaprojects = [
        {"project": "Urban Vehicular Tunnel Roads", "crore": 42000, "notes": "Includes ₹17,780 Cr Hebbal-Silk Board NH-7 DPR; routed via SPV off BBMP books"},
        {"project": "Elevated Corridors & Flyovers (110 km)", "crore": 13200, "notes": "Multi-year grade separator corridor expansion"},
        {"project": "Integrated Metro-Road Double-Decker (40 km)", "crore": 9000, "notes": "Co-built elevated road decks beneath new metro viaducts"},
        {"project": "White Topping of Major Roads", "crore": 6000, "notes": "Multi-year concrete arterial resurfacing programme"},
        {"project": "Storm Water Drain (Rajakaluve) Link Roads (300 km)", "crore": 3000, "notes": "Buffer road corridors along primary storm water drains"},
        {"project": "Bengaluru Sky-Deck", "crore": 400, "notes": "Proposed 250m observation tower landmark"},
    ]

    notable_line_items = [
        {"item": "White Topping Arterial Roads (FY 25-26)", "category": "Roads & Mobility", "crore": 1700.00, "source": "BBMP Budget 2025-26"},
        {"item": "BSWML Waste Collection & Transport", "category": "Solid Waste", "crore": 1400.00, "source": "BBMP Budget 2025-26 / Janaagraha"},
        {"item": "Brand Bengaluru Projects (FY 25-26 Spend)", "category": "Urban Infra", "crore": 1360.00, "source": "BBMP Budget 2025-26"},
        {"item": "Widening & Modernizing 118 Roads", "category": "Roads & Mobility", "crore": 694.00, "source": "BBMP Budget 2025-26"},
        {"item": "Ward Development (225 Wards @ ₹3 Cr/ward)", "category": "Ward Works", "crore": 675.00, "source": "BBMP Budget 2025-26"},
        {"item": "Permanent DPS Pourakarmika Salaries", "category": "Solid Waste", "crore": 500.00, "source": "BBMP Budget 2025-26"},
        {"item": "Legacy Leachate Processing (State Grants)", "category": "Solid Waste", "crore": 474.89, "source": "BBMP Budget 2025-26"},
        {"item": "Outer Ring Road 22.7 km Upgrade", "category": "Roads & Mobility", "crore": 400.00, "source": "BBMP Budget 2025-26"},
        {"item": "NDRF Urban Flood Relief", "category": "Water & Climate", "crore": 247.25, "source": "BBMP Budget 2025-26"},
        {"item": "Lake Development & Maintenance", "category": "Water & Climate", "crore": 210.00, "source": "BBMP Budget 2025-26"},
        {"item": "BBMP Public Education (Total)", "category": "Education", "crore": 183.69, "source": "BBMP Budget 2025-26"},
        {"item": "Gruha Bhagya Welfare Housing", "category": "Social Welfare", "crore": 130.00, "source": "BBMP Budget 2025-26"},
        {"item": "Maintenance & Fencing of 1,280 Parks", "category": "Parks & Green", "crore": 118.00, "source": "BBMP Budget 2025-26"},
        {"item": "Parks & Playgrounds Development", "category": "Parks & Green", "crore": 92.00, "source": "BBMP Budget 2025-26"},
        {"item": "Street Dog Maintenance & ABC", "category": "Health & Animal", "crore": 60.00, "source": "BBMP Budget 2025-26"},
        {"item": "BBMP Forest Department (Urban Forestry)", "category": "Parks & Green", "crore": 51.69, "source": "BBMP Budget 2025-26"},
        {"item": "Brand Bengaluru Tech (BBMP-ONE-APP)", "category": "Digital Governance", "crore": 40.00, "source": "BBMP Budget 2025-26"},
        {"item": "Bengaluru Climate Action Plan (BCAP) Ward Works", "category": "Water & Climate", "crore": 28.00, "source": "BBMP Budget 2025-26"},
    ]

    # Export clean CSV of BBMP budget departments & line items
    with open(OUT_DIR / "bbmp_budget_2025_26.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["department", "share_pct", "crore", "exact_published", "notes"])
        w.writeheader()
        for d in departments:
            w.writerow(d)

    return {
        "summary": {
            "total_expenditure_cr": total_expenditure_cr,
            "total_receipts_cr": total_receipts_cr,
            "surplus_cr": 3.56,
            "be_2024_25_cr": 13406,
            "re_2024_25_cr": 10315,
            "yoy_vs_be_pct": 48.6,
            "yoy_vs_re_pct": 93.2,
            "capital_share_pct": 65.0,
            "revenue_share_pct": 32.0,
            "osr_2025_26_cr": 10215,
            "grants_2025_26_cr": 8778.94,
            "spv_off_budget_cr": sum(x["crore"] for x in spv_megaprojects),
            "spv_to_budget_ratio": round(sum(x["crore"] for x in spv_megaprojects) / total_expenditure_cr, 2),
            "avg_receipts_variance_pct": 23.0,
            "avg_expenditure_variance_pct": 19.0,
            "premium_far_target_cr": 2000,
            "advertisement_fee_target_cr": 700,
            "urban_forestry_cr": 51.69,
            "street_dog_budget_cr": 60.00,
            "elected_council_gap_years": 5,
        },
        "expenditure_heads": expenditure_heads,
        "departments": departments,
        "receipts_history": receipts_history,
        "spv_megaprojects": spv_megaprojects,
        "notable_line_items": notable_line_items,
    }


def build_groundwater_data():
    with open(RAW_DIR / "bangalore-iisc-stress-wards-2025.json", encoding="utf-8") as f:
        gw = json.load(f)

    wards = gw["wards"]
    assert len(wards) == 80, f"Expected 80 IISc stress wards, got {len(wards)}"

    corp_counts = Counter(w["gba_corporation"] for w in wards)
    by_corporation = [
        {
            "corporation": corp,
            "ward_count": cnt,
            "share_pct": round(cnt / len(wards) * 100, 1),
        }
        for corp, cnt in corp_counts.most_common()
    ]

    return {
        "summary": {
            "critical_ward_count": len(wards),
            "total_legacy_bbmp_wards": 198,
            "share_of_city_wards_pct": round(len(wards) / 198 * 100, 1),
            "report_title": gw["_source"]["label"],
            "authors": gw["_source"]["submitted_by"],
            "report_date": "January 2025",
            "note": gw["_note"],
        },
        "by_corporation": by_corporation,
        "wards": [
            {
                "bbmp_ward_no": w["bbmp_ward_no"],
                "bbmp_ward_name": w["bbmp_ward_name"],
                "lat": round(float(w["centroid_lat"]), 6),
                "lng": round(float(w["centroid_lng"]), 6),
                "gba_ward_no": w["gba_ward_no"],
                "gba_ward_name": w["gba_ward_name"],
                "gba_corporation": w["gba_corporation"],
            }
            for w in wards
        ],
    }


def main():
    parser = argparse.ArgumentParser(description="Prepare real open data for Namma Bengaluru Pulse")
    parser.add_argument("--download", action="store_true", help="Re-download raw sources before parsing")
    args = parser.parse_args()

    if args.download:
        download_all()

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    metro = build_metro_data()
    budget = build_bbmp_budget_data()
    groundwater = build_groundwater_data()

    bundle = {
        "generated_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": SOURCES,
        "metro": metro,
        "budget": budget,
        "groundwater": groundwater,
    }

    out_json = OUT_DIR / "bengaluru_pulse_data.json"
    out_json.write_text(json.dumps(bundle, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    print("\n=== NAMMA BENGALURU PULSE — REAL DATA PREP COMPLETE ===")
    print(f"Output bundle : {out_json} ({out_json.stat().st_size:,} bytes)")
    print(f"Metro RTI     : {metro['summary']['rti_entry_rows']:,} entry rows + {metro['summary']['rti_exit_rows']:,} exit rows")
    print(f"                {metro['summary']['station_count']} stations, {metro['summary']['rti_total_entries']:,} entries over {metro['summary']['rti_days']} days")
    print(f"                Sep 2025 line shares: " + ", ".join(f"{x['key']}={x['share_pct']}%" for x in metro["line_share_sep"]))
    print(f"                Top 3 stations: " + ", ".join(f"{s['short_name']} ({s['avg_daily_entries']:,}/d)" for s in metro["stations"][:3]))
    print(f"Daily Tracker : {metro['summary']['tracker_days']} days ({metro['summary']['tracker_period']}), peak={metro['summary']['tracker_peak_day']['total']:,} on {metro['summary']['tracker_peak_day']['date']}")
    print(f"BBMP Budget   : ₹{budget['summary']['total_expenditure_cr']:,.2f} Cr expenditure (+{budget['summary']['yoy_vs_re_pct']}% vs RE), ₹{budget['summary']['spv_off_budget_cr']:,} Cr off-budget SPV")
    print(f"IISc Water    : {groundwater['summary']['critical_ward_count']} critical wards ({', '.join(f'{x['corporation']}={x['ward_count']}' for x in groundwater['by_corporation'])})")


if __name__ == "__main__":
    main()
