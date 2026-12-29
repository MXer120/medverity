# MedVerity — Zero-Hallucination Medication Safety & Clinical Evidence Verifier

> **HackTheCure 2026 · Track 02: Health Education & Misinformation**
> Making authoritative medication safety evidence easier to read, easier to verify, and accessible in multiple languages — at **$0.00 cost**, with **zero LLM hallucination**, **zero paid APIs**, and **100% on-device privacy**.

![MedVerity Desktop Clinical Verifier](./screenshots/medverity-desktop.png)

---

## Why MedVerity Exists (Documented Global Health Gap)

1. **Avoidable Medication Harm:** The World Health Organization (*Medication Without Harm*) estimates unsafe medication practices and medication errors cost **$42 billion USD annually** globally. In the United States alone, the CDC attributes **~1.3–1.5 million emergency department visits** and **~350,000 hospitalizations** each year to Adverse Drug Events (ADEs), led by anticoagulants, diabetes therapies, opioids, and OTC NSAIDs.
2. **The Readability & Misinformation Wall:** Official FDA Structured Product Labels (package inserts) regularly score at **Flesch-Kincaid Grade 13–16 (college/post-graduate reading level)**, pushing patients and family caregivers toward social media clips or general-purpose chatbots that can hallucinate drug interactions or miss hidden OTC ingredients (such as taking **Tylenol + NyQuil** together and accidentally doubling acetaminophen).
3. **Multilingual & Accessibility Barriers:** Non-English-speaking families, older adults (65+), and low-vision patients rarely have an accessible, free, privacy-safe tool to verify prescriptions, OTC products, herbal supplements, and food interactions before taking them.

---

## What MedVerity Does (5 Deterministic Clinical Layers)

MedVerity **never guesses or generates unverified medical advice**. Every alert, dosage ceiling, and myth debunk is backed by live public US government biomedical APIs plus an auditable offline clinical core:

| Layer | Live Government Data Source | What It Catches | Cost |
|---|---|---|---|
| **1. Normalization & Hidden OTC Decomposition** | **NIH RxNorm REST API** (`rxnav.nlm.nih.gov`) + Local Combination Resolver | Resolves typos (`ibuprofin`), international names (`Paracetamol`), brand names (`Advil`, `Coumadin`), and splits multi-ingredient OTC products (`NyQuil` → Acetaminophen + Dextromethorphan + Doxylamine) to catch hidden overdose doubling. | $0.00 |
| **2. Therapeutic Class & Duplicate Therapy** | **NIH RxClass / WHO ATC** (`rxnav.nlm.nih.gov/REST/rxclass`) | Flags dangerous same-class stacking such as `Advil + Aleve` (duplicate WHO ATC `M01AE` NSAIDs) or duplicate SSRIs/statins. | $0.00 |
| **3. Official FDA Label Cross-Reference & Recalls** | **OpenFDA Drug Label & Enforcement APIs** (`api.fda.gov`) | Pulls live `boxed_warning`, `contraindications`, `drug_interactions`, and live FDA recall notices (Class I/II/III), quoting verbatim FDA package insert sentences with clickable DailyMed SPL links — even for drugs outside the offline catalog! | $0.00 |
| **4. Live Real-World Pharmacovigilance** | **OpenFDA FAERS API** (`api.fda.gov/drug/event.json`) | Renders an interactive SVG bar chart of actual FDA FAERS co-reported adverse reactions when two regimen drugs are taken together (with clear biostatistical labeling that spontaneous FAERS counts signal patterns, not causal incidence rates). | $0.00 |
| **5. Plain-Language Multilingual Guides & Readability Meter** | **NIH MedlinePlus Connect** (`connect.medlineplus.gov`, EN & ES) + Offline EN/ES/DE/FR Guides | Quantifies real-time Flesch-Kincaid Grade Level compression (e.g., Grade 14+ FDA insert → Grade ~7 plain guide), supports **English, Spanish, German, and French**, **WCAG AAA High Contrast**, **Large Text**, and **Web Speech Read-Aloud**. | $0.00 |

### Additional Built-In Patient Tools
- **Interactive SVG Interaction Network Graph:** Click any crimson (Major), amber (Moderate), or blue (4h Spacing) edge to jump straight to its clinical evidence card.
- **Health Misinformation & Viral Myth Fact-Checker:** Debunks 12 common dangerous myths (e.g., *Advil + Aleve*, *grapefruit morning spacing with simvastatin*, *stopping antibiotics early*, *crushing XR tablets*, *St. John's Wort with SSRIs*) AND deterministically evaluates arbitrary free-text medication claims.
- **Conflict-Free 24-Hour Schedule Solver + Local Adherence Tracker:** Automatically spaces gut-absorption conflicts by ≥4 hours (e.g., **Levothyroxine at 07:00 fasting** ↔ **Calcium Carbonate at 12:30 lunch**), pairs meal-required drugs with food, and tracks daily check-offs strictly on-device (`localStorage`).
- **Printable Bilingual Doctor / Pharmacist Safety Card:** One-click hospital-clean `@media print` card with RxCUI/ATC codes, priority alerts, and daily schedule — plus JSON export and zero-PII shareable regimen links.

![MedVerity Hidden OTC Duplicate Detection](./screenshots/medverity-hidden-otc.png)

---

## Privacy & Offline Resilience by Architecture

- **Zero Backend, Zero Accounts, Zero Telemetry:** Patient regimens and daily adherence check-offs stay 100% inside the browser's `localStorage`. Only generic drug names/RxCUIs are sent to public NIH/FDA read-only REST endpoints.
- **Offline-First PWA Core:** Includes a Service Worker (`sw.js`), 12-hour API response cache, and a 42-drug / 65+ clinical interaction rule engine so communities with intermittent internet still get instant verified safety checks.
- **Zero External Dependencies or Font Tracking:** Pure standards-based ES modules, pure inline SVG charts, system font stack, and zero external npm packages required to run or test.

---

## Quick Start (Zero `npm install` Needed)

Requires **Node.js 18+** (uses only Node built-in modules for the static server and test runner).

```bash
# 1. Start the local static server
npm start
# Open http://127.0.0.1:4180

# 2. Run unit tests + live NIH/OpenFDA/MedlinePlus integration tests
npm test

# 3. Run automated headless Chrome E2E & screenshot smoke verification
npm run test:smoke
```

You can also host the repository directly as a static site (e.g., GitHub Pages) with zero build step and zero server cost.

---

## Project Structure

```text
medverity/
├── index.html                  # Accessible semantic SPA (4 workspaces, WCAG AAA, Print Card)
├── manifest.webmanifest        # PWA install manifest
├── sw.js                       # Offline-first service worker
├── server.mjs                  # Zero-dependency static dev server
├── src/
│   ├── styles/app.css          # Clinical design system + high-contrast + print CSS
│   ├── data/
│   │   ├── drugs.js            # 42 drugs (RxCUI, WHO ATC, dosing, EN/ES/DE/FR summaries) + multi-ingredient OTC resolver
│   │   ├── interactions.js     # 65+ evidence-backed DDI, drug-food, drug-herb & ATC duplicate rules
│   │   ├── myths.js            # 12 viral health misinformation checks with FDA/NIH/WHO sources
│   │   └── i18n.js             # English, Spanish, German, and French UI localization
│   ├── engine/
│   │   ├── readability.js      # Real Flesch-Kincaid Grade Level & Reading Ease calculator
│   │   ├── clinicalEngine.js   # Deterministic verifier, FDA SPL matcher, 24h schedule solver, myth checker
│   │   └── apiClient.js        # Live NIH RxNorm, RxClass, OpenFDA (label/FAERS/recalls), & MedlinePlus client
│   └── ui/
│       ├── charts.js           # Pure SVG Interaction Graph, FAERS Bar Chart, & Readability Meter
│       └── app.js              # Application state, autocomplete, speech read-aloud, care card export
└── tests/
    ├── clinicalEngine.test.mjs # Unit tests for clinical logic, hidden duplicates, spacing solver, readability, myths
    ├── apiIntegration.test.mjs # Live integration tests against NIH & OpenFDA public APIs + offline fallback
    └── uiSmoke.mjs             # Headless Chrome visual & DOM smoke test
```

---

## Medical Disclaimer

MedVerity is an educational health-literacy and clinical-evidence verification tool built on public U.S. National Library of Medicine (NIH RxNorm, RxClass, MedlinePlus) and U.S. Food and Drug Administration (OpenFDA) datasets. It is **not a substitute for professional medical advice, diagnosis, or treatment**. Always consult a licensed physician or pharmacist before starting, stopping, or changing any medication.
