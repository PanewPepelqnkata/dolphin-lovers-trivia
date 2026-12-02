# BULGARIUM — Question Database & Verification Specification

**Version:** 1.0

---

## 1. Content Target

- **200 Multiple-Choice Questions** (`BG-MC-001` .. `BG-MC-200`)
- **200 Numerical-Answer Questions** (`BG-NUM-001` .. `BG-NUM-200`)
- **Total:** **400 curated, factually verified Bulgarian questions** stored in `data/questions/mc-questions.json` and `data/questions/numerical-questions.json` and seeded into PostgreSQL.

---

## 2. Categories (11 Mandatory Bulgarian Categories)

| # | Category (BG) | Target MC | Target Numerical | Total |
|---|---------------|-----------|------------------|-------|
| 1 | Българска история | 26 | 26 | 52 |
| 2 | Българска география | 22 | 24 | 46 |
| 3 | Българска култура | 20 | 18 | 38 |
| 4 | Световна география | 18 | 20 | 38 |
| 5 | Световна история | 18 | 20 | 38 |
| 6 | Наука | 20 | 20 | 40 |
| 7 | Спорт | 16 | 16 | 32 |
| 8 | Изкуство | 15 | 14 | 29 |
| 9 | Кино и музика | 15 | 14 | 29 |
| 10 | Развлечения | 15 | 14 | 29 |
| 11 | Обща култура | 15 | 14 | 29 |
| **Total** | | **200** | **200** | **400** |

Difficulty distribution across both pools: ~35% `easy`, ~40% `medium`, ~25% `hard`.

---

## 3. Tolerance Profiles for Numerical Questions

| Domain | `tolerance_exact` | `tolerance_close` | `tolerance_moderate` | Example |
|--------|-------------------|-------------------|----------------------|---------|
| Historical Year (Modern, 1800–2025) | 0 | ±3 | ±10 | Рождение на Васил Левски (1837) |
| Historical Year (Medieval/Ancient) | 0 | ±10 | ±30 | Основаване на България (681) |
| Mountain Height (m) | 0 | ±40 | ±150 | Връх Мусала (2925 м) |
| River Length / Distance (km) | 0 | ±50 | ±200 | Река Дунав (2857 км) |
| Small Count (1–50) | 0 | ±1 | ±3 | Брой области в България (28) |
| Medium Count (51–500) | 0 | ±5 | ±20 | Брой кости в човешкото тяло (206) |
| Science Constant / Temp / Speed | 0 | ±5% | ±15% | Скорост на звука (343 м/с) |

---

## 4. Verification Workflow & Provenance

Every question record carries:
- `source_title`: Authoritative reference (e.g., *Българска академия на науките (БАН)*, *НСИ*, *Българска енциклопедия*, *UNESCO*, *Encyclopaedia Britannica*, *FIFA/IOC Official Records*).
- `source_url`: Credible reference URL.
- `verification_status`: `draft` → `pending_verification` → `verified` → `published` (or `archived`).
- Only `published` questions enter matchmaking pools.
- In-match integrity: per-match `usedQuestionIds` set prevents duplicates; MC options are Fisher-Yates shuffled per round while mapping the correct index server-side; players can report any question during round-result reveal.
