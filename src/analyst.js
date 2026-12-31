/**
 * Grounded Civic AI Analyst for Namma Bengaluru Pulse.
 *
 * Works immediately in Zero-Key Local Mode with exact row citations from the
 * verified datasets, AND optionally upgrades prose synthesis via Google's free
 * Gemini API (gemini-2.0-flash) using retrieved rows as strict grounding context.
 */

import {
  formatIndianNumber,
  formatCrore,
  formatHour,
  getTopStations,
  getJobHubStations,
  getResidentialOriginStations,
} from './analytics.js';

export const SUGGESTED_PROMPTS = [
  'Which metro stations are the busiest and which is #2?',
  'Which stations have the sharpest morning job-hub surge?',
  'Compare Purple, Green, and Yellow Line ridership share',
  'Why is BBMP’s ₹19,927 Cr budget revenue projection risky?',
  'Compare BBMP Urban Forestry vs Street Dogs & Tunnel Roads',
  'Which Bengaluru zones have the most IISc groundwater stress wards?',
];

function findMentionedStations(qLower, stations) {
  const matches = [];
  for (const s of stations) {
    const names = [s.name.toLowerCase(), s.short_name.toLowerCase(), s.code.toLowerCase()];
    // Also match key tokens like "majestic", "benniganahalli", "indiranagar", "whitefield", "electronic city", "silk board", "mg road"
    const cleanShort = s.short_name.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim();
    if (cleanShort.length >= 4) names.push(cleanShort);
    if (names.some((n) => n.length >= 3 && qLower.includes(n))) {
      matches.push(s);
    }
  }
  return matches.slice(0, 4);
}

function findMentionedWards(qLower, wards) {
  return wards
    .filter((w) => qLower.includes(w.bbmp_ward_name.toLowerCase()) || qLower.includes(w.gba_ward_name.toLowerCase()))
    .slice(0, 5);
}

/**
 * Deterministic Zero-Key Local Analyst that returns structured answers + exact cited rows.
 */
export function answerLocally(question, data) {
  const rawQ = (question || '').trim();
  const q = rawQ.toLowerCase();
  if (!q) {
    return {
      mode: 'local',
      headline: 'Ask a civic question about Bengaluru',
      answer: 'Try asking about any of the 83 Namma Metro stations, Purple/Green/Yellow line shares, rush-hour congestion, BBMP Budget 2025-26 departments, the ₹73,600 Cr SPV projects, or IISc’s 80 groundwater-stressed wards.',
      citations: [],
    };
  }

  const { metro, budget, groundwater } = data;

  // 1. Specific station lookup (if user names 1+ stations explicitly)
  const mentionedStations = findMentionedStations(q, metro.stations);
  const asksSpecificStation =
    mentionedStations.length > 0 &&
    !q.includes('purple') &&
    !q.includes('yellow line') &&
    !q.includes('groundwater') &&
    !q.includes('budget');

  if (asksSpecificStation) {
    const primary = mentionedStations[0];
    const linesText = mentionedStations
      .map((s) => {
        const ratioNote =
          s.am_exit_entry_ratio >= 2
            ? `strong morning job hub (${s.am_exit_entry_ratio}× more AM exits than entries)`
            : s.am_exit_entry_ratio <= 0.45
              ? `residential origin hub (${s.am_exit_entry_ratio}× AM exit/entry ratio)`
              : `balanced transit hub (${s.am_exit_entry_ratio}× AM exit/entry ratio)`;
        return `**${s.short_name}** (${s.code}, Rank #${s.rank}/83, ${s.lines.join(' + ')} line) averages **${formatIndianNumber(s.avg_daily_entries)} entries/day** (${formatIndianNumber(s.total_entries)} total over ${s.active_days} RTI days; ${formatIndianNumber(s.avg_weekday_entries)} weekday vs ${formatIndianNumber(s.avg_weekend_entries)} weekend). Peak boarding hour is **${formatHour(s.peak_hour)}** (${formatIndianNumber(s.peak_hour_avg_entries)} avg entries/hr), acting as a ${ratioNote}.`;
      })
      .join(' ');

    return {
      mode: 'local',
      headline: mentionedStations.length === 1
        ? `Station Profile: ${primary.short_name} (Rank #${primary.rank})`
        : `Station Comparison (${mentionedStations.map((s) => s.short_name).join(' vs ')})`,
      answer: linesText,
      citations: mentionedStations.map((s) => ({
        dataset: 'BMRCL RTI station-hourly.csv (Aug–Sep 2025)',
        row: `#${s.rank} ${s.name} (${s.code})`,
        metric: `${formatIndianNumber(s.avg_daily_entries)}/day avg · ${formatIndianNumber(s.total_entries)} total · AM exit/entry ${s.am_exit_entry_ratio}×`,
      })),
    };
  }

  // 2. Morning job hubs / commuter tidal asymmetry / residential origins
  if (q.includes('job') || q.includes('tidal') || q.includes('morning') || q.includes('asymmetry') || q.includes('residential') || q.includes('exit')) {
    const hubs = getJobHubStations(metro.stations, 3000, 5);
    const res = getResidentialOriginStations(metro.stations, 2000, 4);
    const top = hubs[0];
    return {
      mode: 'local',
      headline: `Morning Commuter Tide: ${top.short_name} leads at ${top.am_exit_entry_ratio}×`,
      answer: `Between 7 AM and 10 AM, **${top.short_name}** records **${top.am_exit_entry_ratio}× more exits than entries** — Bengaluru’s sharpest morning job-hub magnet (followed by **${hubs[1].short_name}** at ${hubs[1].am_exit_entry_ratio}×, **${hubs[2].short_name}** at ${hubs[2].am_exit_entry_ratio}×, and **${hubs[3].short_name}** at ${hubs[3].am_exit_entry_ratio}×). On the flip side, pure residential launchpads like **${res[0].short_name}** (${res[0].am_exit_entry_ratio}×) and **${res[1].short_name}** (${res[1].am_exit_entry_ratio}×) send 5–6× more commuters out than arrive in the morning.`,
      citations: [
        ...hubs.slice(0, 4).map((s) => ({
          dataset: 'BMRCL RTI entries + exits (7–10 AM)',
          row: `${s.short_name} (${s.primary_line})`,
          metric: `AM exit/entry = ${s.am_exit_entry_ratio}× · ${formatIndianNumber(s.avg_daily_entries)}/day`,
        })),
        ...res.slice(0, 2).map((s) => ({
          dataset: 'BMRCL RTI entries + exits (7–10 AM)',
          row: `${s.short_name} (${s.primary_line})`,
          metric: `AM exit/entry = ${s.am_exit_entry_ratio}× (Residential Origin)`,
        })),
      ],
    };
  }

  // 3. Purple vs Green vs Yellow line share & Yellow Line launch impact
  if (q.includes('purple') || q.includes('green') || q.includes('yellow') || q.includes('line share') || q.includes('launch')) {
    const ls = metro.line_share_sep;
    const ms = metro.summary;
    return {
      mode: 'local',
      headline: `Line Share (Sep 2025): Purple 50.5% · Green 36.4% · Yellow 7.3%`,
      answer: `In September 2025 (first full 30-day month with all 3 corridors active, **${formatIndianNumber(ms.sep_2025_total_entries)} total entries**, **${formatIndianNumber(ms.sep_2025_avg_daily)}/day**), **Purple Line** exclusive stations carried **${ls[0].share_pct}%** (${formatIndianNumber(ls[0].entries)}), **Green Line** carried **${ls[1].share_pct}%** (${formatIndianNumber(ls[1].entries)}), **Yellow Line** carried **${ls[2].share_pct}%** (${formatIndianNumber(ls[2].entries)}), and the two interchanges (Majestic ${ls[3].share_pct}% + RV Road ${ls[4].share_pct}%) accounted for **5.88%**. Right after the Yellow Line opened on Aug 11, 2025, network daily entries jumped **+${ms.yellow_launch_pct_jump}%** from ${formatIndianNumber(ms.aug_pre_yellow_avg)}/day (Aug 1–10) to ${formatIndianNumber(ms.aug_post_yellow_avg)}/day (Aug 11–18).`,
      citations: ls.map((x) => ({
        dataset: 'BMRCL RTI Sep 2025 (30 days)',
        row: x.label,
        metric: `${formatIndianNumber(x.entries)} entries (${x.share_pct}%)`,
      })),
    };
  }

  // 4. Peak crush hour / NCMC / QR / 1M+ days / ticketing
  if (q.includes('hour') || q.includes('crush') || q.includes('peak') || q.includes('ncmc') || q.includes('qr') || q.includes('million') || q.includes('ticket')) {
    const ms = metro.summary;
    const h9 = metro.system_hourly[9];
    const h18 = metro.system_hourly[18];
    return {
      mode: 'local',
      headline: `6 PM is Bengaluru’s Peak Crush Hour (${h18.share_pct}% of all rides) · 45 Days ≥1M Riders`,
      answer: `Across all 48 RTI days, **6:00 PM (18:00–19:00)** is Namma Metro’s heaviest crush hour with **${formatIndianNumber(h18.total_entries)} entries** (${h18.share_pct}% of all rides, ${formatIndianNumber(h18.avg_entries)}/day), edging out the 9 AM morning peak (**${formatIndianNumber(h9.total_entries)}**, ${h9.share_pct}%). Over the 512-day BMRCL daily tracker (${ms.tracker_period}), ridership crossed **1 million+ passengers on ${ms.tracker_million_plus_days} days**, peaking at **${formatIndianNumber(ms.tracker_peak_day.total)}** on **${ms.tracker_peak_day.date}**, while **NCMC card usage surged ${ms.ncmc_growth_multiple}×** (${formatIndianNumber(ms.ncmc_first_day)} → ${formatIndianNumber(ms.ncmc_last_day)}/day).`,
      citations: [
        { dataset: 'BMRCL RTI system hourly', row: '18:00–19:00 (Evening Peak)', metric: `${formatIndianNumber(h18.total_entries)} entries (${h18.share_pct}%)` },
        { dataset: 'BMRCL RTI system hourly', row: '09:00–10:00 (Morning Peak)', metric: `${formatIndianNumber(h9.total_entries)} entries (${h9.share_pct}%)` },
        { dataset: 'BMRCL Daily Tracker (512d)', row: `All-Time Peak (${ms.tracker_peak_day.date})`, metric: `${formatIndianNumber(ms.tracker_peak_day.total)} riders · ${ms.tracker_million_plus_days} days ≥1M` },
        { dataset: 'BMRCL Daily Tracker (512d)', row: 'NCMC Adoption Growth', metric: `${formatIndianNumber(ms.ncmc_first_day)} → ${formatIndianNumber(ms.ncmc_last_day)}/day (${ms.ncmc_growth_multiple}×)` },
      ],
    };
  }

  // 5. Busiest / quietest / congestion metro stations
  if (q.includes('busiest') || q.includes('top') || q.includes('congest') || q.includes('quiet') || q.includes('least') || q.includes('metro') || q.includes('station') || q.includes('#2')) {
    const top5 = getTopStations(metro.stations, 5);
    const bottom3 = [...metro.stations].sort((a, b) => a.avg_daily_entries - b.avg_daily_entries).slice(0, 3);
    return {
      mode: 'local',
      headline: `Top Stations: Majestic #1, Benniganahalli #2 (Ahead of Indiranagar & MG Road)`,
      answer: `**${top5[0].short_name}** leads Bengaluru at **${formatIndianNumber(top5[0].avg_daily_entries)} entries/day** (${formatIndianNumber(top5[0].total_entries)} over 48 days). The big surprise is **#2 ${top5[1].short_name}** at **${formatIndianNumber(top5[1].avg_daily_entries)}/day** — an Outer Ring Road feeder gateway that beats **#3 ${top5[2].short_name}** (${formatIndianNumber(top5[2].avg_daily_entries)}/day) by 19% and **#4 ${top5[3].short_name}** (${formatIndianNumber(top5[3].avg_daily_entries)}/day) by 24%. Quietest stations: **${bottom3[0].short_name}** (${formatIndianNumber(bottom3[0].avg_daily_entries)}/day) and **${bottom3[1].short_name}** (${formatIndianNumber(bottom3[1].avg_daily_entries)}/day).`,
      citations: [
        ...top5.map((s) => ({
          dataset: 'BMRCL RTI station-hourly.csv',
          row: `#${s.rank} ${s.short_name} (${s.primary_line})`,
          metric: `${formatIndianNumber(s.avg_daily_entries)}/day · ${formatIndianNumber(s.total_entries)} in ${s.active_days}d`,
        })),
        {
          dataset: 'BMRCL RTI station-hourly.csv',
          row: `#${bottom3[0].rank} ${bottom3[0].short_name} (${bottom3[0].primary_line})`,
          metric: `${formatIndianNumber(bottom3[0].avg_daily_entries)}/day (Quietest)`,
        },
      ],
    };
  }

  // 6. BBMP Budget: Forestry vs Street Dogs / SPV Tunnel Roads / Megaprojects
  if (q.includes('forest') || q.includes('dog') || q.includes('tunnel') || q.includes('spv') || q.includes('sky-deck') || q.includes('skydeck') || q.includes('green') || q.includes('tree')) {
    const bs = budget.summary;
    const spv = budget.spv_megaprojects;
    return {
      mode: 'local',
      headline: `Urban Forestry (₹51.69 Cr, 0.3%) < Street Dogs (₹60 Cr), While Off-Budget SPV Hits ₹73,600 Cr`,
      answer: `In BBMP Budget 2025-26 (**${formatCrore(bs.total_expenditure_cr, 2)}** total), **Public Works claims 72% (₹14,249.98 Cr)** while **Urban Forestry receives just 0.3% (₹51.69 Cr)** — smaller than **₹60 Cr** earmarked for street dog maintenance and **₹28 Cr** for Climate Action Plan ward works. Meanwhile, **${formatCrore(bs.spv_off_budget_cr)}** in multi-year transport projects (**${bs.spv_to_budget_ratio}× BBMP’s entire annual budget**) — led by **₹42,000 Cr** for urban tunnel roads and **₹13,200 Cr** for 110 km of elevated corridors — is routed **off-budget through an SPV**, outside municipal books.`,
      citations: [
        { dataset: 'BBMP Budget 2025-26 / Janaagraha p. 9', row: 'Public Works vs Urban Forestry', metric: '₹14,249.98 Cr (72%) vs ₹51.69 Cr (0.3%)' },
        { dataset: 'BBMP Budget 2025-26 Highlights', row: 'Street Dog Maintenance vs Forest Dept', metric: '₹60 Cr vs ₹51.69 Cr' },
        ...spv.slice(0, 3).map((p) => ({
          dataset: 'BBMP 2025-26 Off-Budget SPV',
          row: p.project,
          metric: formatCrore(p.crore),
        })),
      ],
    };
  }

  // 7. BBMP Revenue risk / OSR / Property Tax / Variance / Grants
  if (q.includes('risk') || q.includes('revenue') || q.includes('osr') || q.includes('tax') || q.includes('far') || q.includes('variance') || q.includes('grant')) {
    const bs = budget.summary;
    const fy25 = budget.receipts_history[5];
    const fy26 = budget.receipts_history[6];
    return {
      mode: 'local',
      headline: `BBMP Revenue Risk: +93% Jump Over RE Built on Untested Non-Tax Fees & 23% Historical Miss`,
      answer: `BBMP’s 2025-26 BE outlay (**${formatCrore(bs.total_expenditure_cr, 2)}**) leaps **+${bs.yoy_vs_re_pct}%** over 2024-25 Revised Estimates (**₹10,315 Cr**). Two red flags stand out in Janaagraha’s 7-year audit: (1) **Own Source Revenue flipped upside down** — Property Tax fell from **${fy25.property_tax_share_of_osr_pct}%** of OSR in 2024-25 RE to **${fy26.property_tax_share_of_osr_pct}%** (₹4,100 Cr) in 2025-26 BE, while Non-Tax Revenue jumped from **${fy25.non_tax_share_of_osr_pct}% to ${fy26.non_tax_share_of_osr_pct}%** (₹5,397 Cr), relying heavily on brand-new **Premium FAR fees (₹2,000 Cr)** and **Advertisement Bye-Law fees (₹700 Cr)**; (2) Between 2019-20 and 2023-24, BBMP missed its own receipts budget by an average **${bs.avg_receipts_variance_pct}%** (rising from 5% in 2021-22 to 23% in 2023-24), while grant dependence surged +115% YoY to **₹8,778.94 Cr (44% of receipts)**.`,
      citations: [
        { dataset: 'Janaagraha BBMP Budget p. 5 & 7', row: '2024-25 (RE) OSR Mix', metric: `Property Tax ₹${formatIndianNumber(fy25.property_tax)} Cr (${fy25.property_tax_share_of_osr_pct}%) · Non-Tax ₹${formatIndianNumber(fy25.non_tax)} Cr` },
        { dataset: 'Janaagraha BBMP Budget p. 5 & 7', row: '2025-26 (BE) OSR Mix', metric: `Property Tax ₹${formatIndianNumber(fy26.property_tax)} Cr (${fy26.property_tax_share_of_osr_pct}%) · Non-Tax ₹${formatIndianNumber(fy26.non_tax)} Cr (${fy26.non_tax_share_of_osr_pct}%)` },
        { dataset: 'Janaagraha BBMP Budget p. 3–4', row: 'Historical BE vs Actuals Variance', metric: 'Avg 23% receipts miss · Avg 19% expenditure miss (2019-20 to 2023-24)' },
        { dataset: 'Janaagraha BBMP Budget p. 2 & 5', row: 'Central & State Grants', metric: '₹8,778.94 Cr (44% of total receipts, +115% YoY)' },
      ],
    };
  }

  // 8. General BBMP Budget breakdown
  if (q.includes('bbmp') || q.includes('budget') || q.includes('crore') || q.includes('spend') || q.includes('allocat') || q.includes('waste') || q.includes('road') || q.includes('education') || q.includes('health')) {
    const bs = budget.summary;
    const topDepts = budget.departments.slice(0, 5);
    return {
      mode: 'local',
      headline: `BBMP Budget 2025-26: ₹19,927.08 Cr Outlay (72% Public Works, 65% Capital)`,
      answer: `BBMP tabled a **${formatCrore(bs.total_expenditure_cr, 2)}** expenditure budget for FY 2025-26 (+48.6% over 2024-25 BE ₹13,406 Cr; +93.2% over RE ₹10,315 Cr) — notably the **5th consecutive year without an elected municipal council**. **Capital expenditure is 65%** (Development Works ₹12,952.20 Cr). By department: **Public Works takes 72% (₹14,249.98 Cr)**, **Solid Waste Management 12%** (BSWML ₹1,400 Cr + salaries/legacy waste), **General Admin 4%**, **Social Welfare 4%**, **Public Health 3%**, **Education 1% (₹183.69 Cr)**, and **Urban Forestry 0.3% (₹51.69 Cr)**.`,
      citations: topDepts.map((d) => ({
        dataset: 'BBMP Budget 2025-26 / Janaagraha p. 8–9',
        row: d.department,
        metric: `${d.share_pct}% (${d.exact_published ? formatCrore(d.crore, 2) : `~${formatCrore(d.crore, 0)} implied`})`,
      })),
    };
  }

  // 9. IISc Groundwater Stress Wards
  const mentionedWards = findMentionedWards(q, groundwater.wards);
  if (q.includes('water') || q.includes('groundwater') || q.includes('iisc') || q.includes('ward') || q.includes('zone') || q.includes('west') || q.includes('north') || q.includes('east') || mentionedWards.length > 0) {
    const corps = groundwater.by_corporation;
    const wardNote = mentionedWards.length > 0
      ? ` Matched critical ward(s): ${mentionedWards.map((w) => `**${w.bbmp_ward_name}** (BBMP Ward #${w.bbmp_ward_no}, GBA ${w.gba_corporation} — ${w.gba_ward_name})`).join(', ')}.`
      : '';
    return {
      mode: 'local',
      headline: `IISc Groundwater Alert: 80 Critical Wards — West & North Hold 58.8% (47/80)`,
      answer: `IISc Bengaluru’s *Groundwater Outlook Interim Report II* (Jan 2025, Prof. Lakshminarayana & Prof. Sekhar Muddu) flags **80 of 198 legacy BBMP wards (40.4%)** as critically groundwater-stressed. Contrary to East Bengaluru stereotypes, **West (${corps[0].ward_count} wards, ${corps[0].share_pct}%)** and **North (${corps[1].ward_count} wards, ${corps[1].share_pct}%)** hold **58.8% (47 of 80)** of critical wards, followed by **Central (${corps[2].ward_count})**, **South (${corps[3].ward_count})**, and **East (${corps[4].ward_count}, ${corps[4].share_pct}%)**.${wardNote}`,
      citations: [
        ...corps.map((c) => ({
          dataset: 'IISc Interim Report II (Jan 2025) / OpenCity',
          row: `GBA ${c.corporation} Corporation`,
          metric: `${c.ward_count} critical wards (${c.share_pct}% of 80)`,
        })),
        ...mentionedWards.slice(0, 2).map((w) => ({
          dataset: 'IISc 80-Ward Registry',
          row: `Ward #${w.bbmp_ward_no} ${w.bbmp_ward_name}`,
          metric: `GBA ${w.gba_corporation} (${w.lat.toFixed(4)}, ${w.lng.toFixed(4)})`,
        })),
      ],
    };
  }

  // Fallback grounded overview with citations
  return {
    mode: 'local',
    headline: 'Namma Bengaluru Pulse — Verified Dataset Snapshot',
    answer: `I searched all three verified civic datasets for "${rawQ}". Try naming a specific **Metro station** (e.g. *Benniganahalli*, *Indiranagar*, *Electronic City*, *Majestic*), asking about **Purple vs Green vs Yellow line share**, **BBMP Budget 2025-26** (departments, ₹73,600 Cr SPV tunnels, OSR risk, urban forestry), or **IISc’s 80 groundwater-stressed wards**.`,
    citations: [
      { dataset: 'BMRCL RTI (Aug–Sep 2025)', row: '83 Stations · 48 Days', metric: '33,837,882 total entries · Peak 18:00 (9.84%)' },
      { dataset: 'BBMP Budget 2025-26', row: 'Total Expenditure BE', metric: '₹19,927.08 Cr (+93.2% vs RE) · ₹73,600 Cr off-budget SPV' },
      { dataset: 'IISc Groundwater Outlook', row: 'Critical Wards (Jan 2025)', metric: '80 wards (West 26, North 21, Central 12, South 11, East 10)' },
    ],
  };
}

/**
 * Builds strict grounding context for optional Google Gemini API mode so Gemini
 * can synthesize nuanced answers while staying strictly anchored to real rows.
 */
export function buildGeminiPrompt(question, localResult) {
  const citationBlock = localResult.citations
    .map((c, i) => `${i + 1}. [${c.dataset}] ${c.row}: ${c.metric}`)
    .join('\n');

  return [
    'You are the Namma Bengaluru Pulse Civic Data Analyst. Answer the user concisely (3-4 crisp sentences) using ONLY the verified data facts below. Never invent numbers. Cite exact figures clearly.',
    '',
    `User question: ${question}`,
    '',
    'Verified Grounded Summary:',
    `${localResult.headline} — ${localResult.answer.replace(/\*\*/g, '')}`,
    '',
    'Exact Cited Rows:',
    citationBlock || '(none)',
  ].join('\n');
}

export async function askCivicAnalyst(question, data, { apiKey = '', fetchImpl = globalThis.fetch } = {}) {
  const local = answerLocally(question, data);
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) return local;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(cleanKey)}`;
    const prompt = buildGeminiPrompt(question, local);
    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 320 },
      }),
    });
    if (!resp.ok) {
      throw new Error(`Gemini API HTTP ${resp.status}`);
    }
    const payload = await resp.json();
    const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) throw new Error('Empty Gemini response');
    return {
      mode: 'gemini',
      headline: local.headline,
      answer: text,
      citations: local.citations,
    };
  } catch (err) {
    return {
      ...local,
      mode: 'local-fallback',
      fallbackReason: err.message,
    };
  }
}
