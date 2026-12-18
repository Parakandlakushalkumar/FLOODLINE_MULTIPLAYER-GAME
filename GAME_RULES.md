# FLOODLINE: DELTA DISPATCH — Game Rules Reference

> Fictional educational simulation. Not an emergency response tool, weather forecast, flood model, or source of evacuation instructions.

## Canonical City Map (Neralu)

Arranged on a 2×4 orthogonal grid with 8 districts and 10 roads.

| Row | Col 0 | Col 1 | Col 2 | Col 3 |
| --- | --- | --- | --- | --- |
| Top (North) | `HG` Hill Gate (pop 60, F0) | `NM` North Market (pop 100, F1) | `CC` Central Clinic (pop 80, F1) | `ED` East Depot (pop 60, F0) |
| Bottom (South) | `RB` Riverbank (pop 100, F2) | `CH` Canal Homes (pop 120, F2) | `TJ` Transit Junction (pop 100, F1) | `SW` South Works (pop 80, F1) |

- All districts begin with `power: true`, `supply: true`, `protected: false`, `supported: 0`.
- All 10 orthogonal roads begin `operational: true`.
- **Safe Route Rule (BFS):** Originates at `ED` (operational iff `power === true` and `flood < 3`). Roads are passable iff `operational === true` and both endpoints have `flood < 3`.

## Match Structure

- **3 Rounds:** Rising Waters (R1), Critical Connections (R2), Recovery Window (R3).
- **Seeded Events:**
  - Round 1: raises flood +1 in 2 low-lying districts.
  - Round 2: raises flood +1 in 1 district and damages 1 operational road.
  - Round 3: recedes flood -1 across all districts (clamped 0–3) and introduces 2 supply disruptions.
- **Timers:** Planning defaults to `60s` (host options: `60s`, `90s`, or `Untimed`). Briefing & debrief default to `10s` with early advance when all players acknowledge.

## Budget, Slots & Roles

- **2 planning slots per active seat per round.**
- **Shared team budget:** `4 × activeSeats + 4` (2p = 12, 4p = 20, 8p = 36).
- **Role discounts (-1 cost, min 1, once per round on first eligible successful action):**
  - **Surveyor:** `Inspect`
  - **Infrastructure Engineer:** `Drain` or `Repair`
  - **Logistics Coordinator:** `Deliver`
  - **Community Liaison:** `Support`

## Action Catalog

| Action | Cost | Target | Rule & Effect |
| --- | --- | --- | --- |
| Inspect | 2 | District | Reveals next-round risk forecast to crew (unavailable in final Round 3). |
| Drain | 3 | District | Requires flood > 0. Lowers flood by 1. |
| Repair | 3 | Road or District | Requires damaged road or powerless district. Restores operational/power. |
| Deliver | 3 | District | Requires missing supply, flood < 3, safe route from `ED`. Restores supply. |
| Support | 2 | District | Requires supply, flood < 3, safe route from `ED`, below population. Adds +20 households. |
| Protect | 3 | District | Requires no existing shield. Absorbs 1 future flood increase. |
| Pass | 0 | None | Leaves slot empty; saves shared budget. |

## Scoring, Example & MVP

- District score (0–100): Flood (`20` if 0–1, `10` if 2, `0` if 3) + Power (`15`) + Supply (`15`) + Reachable (`10`) + `floor(40 × supported / population)`.
- Team score: rounded population-weighted mean across all 8 districts (initial city = **57**).
- **Teaching example (`CH`, pop 120):** starts at flood 2, powered, supplied, reachable = **50**. `Drain` (cost 3) → flood 1 = **60 (+10)**. `Support` (cost 2) → 20/120 households = **+6** → **66**.
- **Final ratings:** `≥ 80` Resilient Delta · `60–79` Stabilized · `40–59` Strained · `< 40` Critical Recovery.
- **Contribution points:** positive immediate change in sum of district resilience scores (`Inspect` or `Protect` with 0 delta grant `3` pts; skipped/passed grant `0`). Highest cumulative contributor(s) earn MVP, with explicit ties including all-zero ties.
