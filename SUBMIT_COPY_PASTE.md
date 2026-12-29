# MedVerity — Copy-Paste Submission Package (HackTheCure 2026)

> **Event:** HackTheCure 2026 (`https://hackthecure.devpost.com/`)
> **Track:** Track 02 — **Health Education & Misinformation**
> **Prize Pool:** $1,900 CAD ($300 CAD × 6 Track Winners + 2 × $50 AoPS Social Media Bonus)
> **Deadline:** Saturday, January 2, 2027 @ 11:59 PM EST (Jan 3 @ 04:59 UTC / 05:59 CET)
> **Important Visibility Step:** Repository starts **Private** — click **Settings -> Danger Zone -> Change visibility -> Make public** on GitHub right before pasting the URL into Devpost!

---

## Exact Devpost Form Fields

- **Title:** `MedVerity`
- **Tagline (`58 / 60 chars`):** `Zero-hallucination medication verifier & myth fact-checker`
- **Track:** `Health Education & Misinformation`
- **Built With Tags:** `javascript`, `html5`, `css3`, `svg`, `openfda-api`, `nih-rxnorm`, `medlineplus-api`, `pwa`, `web-speech-api`, `nodejs`
- **GitHub Repo URL:** `https://github.com/MXer120/medverity` *(flip Private -> Public before submitting)*
- **Live Demo URL (after Pages/Vercel deploy):** `https://mxer120.github.io/medverity/`
- **Demo Video Local Path (upload to YouTube Public/Unlisted — verified `1:48`, under `3:00` max):** `./demo/MedVerity_Demo_1080p.mp4`
- **Gallery Screenshots to Upload:** `./screenshots/medverity-desktop.png`, `./screenshots/medverity-hidden-otc.png`, `./screenshots/medverity-schedule.png`

---

## Live Demo Deployment (1-Command, $0.00)

**Option A — GitHub Pages via included `.github/workflows/pages.yml` (after making repo public — stages clean `_site/` with `index.html`, `manifest.webmanifest`, `sw.js`, `src/`, `.nojekyll`):**
```bash
gh api -X POST repos/MXer120/medverity/pages -f build_type=workflow && gh workflow run pages.yml -R MXer120/medverity
```

**Option B — Vercel (instant HTTPS URL):**
```bash
npx vercel --prod .
```

---

## Project Story (Copy & Paste Directly into Devpost)

### About
**MedVerity** is a 100% browser-local, zero-hallucination medication safety verifier, viral health myth fact-checker, and 24-hour conflict-free schedule solver powered live by **NIH RxNorm**, **NIH RxClass (WHO ATC)**, **OpenFDA (SPL Labels, FAERS, Recalls)**, and **NIH MedlinePlus Connect** in 4 languages — at `$0.00` cost with 100% on-device privacy.

### Inspiration
Unsafe medication practices and errors cost an estimated **$42 billion USD annually** globally (WHO *Medication Without Harm*), and adverse drug events trigger **~1.3–1.5 million U.S. emergency department visits every year** (CDC). Yet patients and family caregivers trying to verify whether two pills, an OTC cold medicine, or an herbal supplement are safe together face two huge barriers:
1. **Unreadable official inserts:** Official FDA package inserts routinely score at **Flesch-Kincaid Grade 13–16** (college/post-graduate reading level) and rarely support multiple languages or low-vision accessibility.
2. **Viral misinformation & AI hallucinations:** Social media health myths (*"stack Advil and Aleve"*, *"drink grapefruit juice in the morning if you take simvastatin at night"*, *"take Tylenol with NyQuil for a bad flu"*, *"herbal supplements can't interact with prescriptions"*) and hallucinating chatbots put real families at risk.

I built **MedVerity** from scratch during HackTheCure so anyone with a phone or school Chromebook can verify medications and health claims in seconds — with **zero hallucinations**, **zero paid APIs**, **measurable plain-language simplification**, and **every warning linked directly to primary NIH & FDA government sources**.

### What it does
MedVerity delivers four integrated clinical workspaces in a single offline-capable PWA:
1. **Deterministic Safety Verifier (5 Live Federal & Clinical Layers):**
   - **NIH RxNorm & Hidden OTC Decomposition:** Resolves typos (`ibuprofin`), brand names (`Advil`, `Coumadin`), and international names (`Paracetamol`), and splits multi-ingredient OTC products (`NyQuil` -> Acetaminophen + Dextromethorphan + Doxylamine) to catch hidden duplicate overdoses (e.g., **Tylenol + NyQuil**).
   - **WHO ATC / NIH RxClass Duplicate Therapy Detection:** Flags dangerous same-class stacking like `Advil + Aleve` (both WHO ATC `M01AE` NSAIDs).
   - **Live OpenFDA SPL Label & Recall Cross-Reference:** Queries official FDA package inserts (`api.fda.gov/drug/label.json`) and enforcement recalls (`drug/enforcement.json`), surfacing Boxed Warnings and quoting exact verbatim FDA sentences with clickable DailyMed SPL links — even for drugs outside the offline catalog.
   - **Live OpenFDA FAERS Co-Report Signal Chart:** Renders an interactive SVG bar chart of real-world FDA spontaneous adverse event co-reports (explicitly labeled as spontaneous pharmacovigilance signals, not causal incidence rates).
   - **Quantitative Readability Meter + 4-Language Support:** Computes live Flesch-Kincaid Grade Level compression comparing raw FDA regulatory text against plain-language guidance via **NIH MedlinePlus Connect (English & Spanish)** plus localized **EN, ES, DE, and FR** support.
2. **Viral Health Myth & Claim Fact-Checker:** Debunks 12 common viral medication myths with primary FDA, NIH, CDC, and WHO citations AND deterministically evaluates free-text drug claims with zero LLM guessing.
3. **Conflict-Free 24-Hour Schedule Solver & Local Adherence Tracker:** Automatically separates gut-absorption conflicts by `>= 4 hours` (e.g., **Levothyroxine 07:00 fasting** <-> **Calcium Carbonate 12:30 lunch**), aligns food requirements, and saves daily check-offs privately in `localStorage`.
4. **Accessible & Printable Doctor/Pharmacist Safety Card:** Includes **WCAG AAA High-Contrast Mode**, **Large Text Mode**, **Web Speech API Read-Aloud**, JSON export, zero-PII shareable URL hashes, and a clean 1-page `@media print` card for doctor/pharmacist visits.

### How we built it
- **Zero-Cost, Zero-Backend Architecture:** Pure modular ES2022 JavaScript, semantic HTML5, custom CSS design system (zero external font tracking), pure inline SVG charts, and an offline-first Service Worker (`sw.js`) — deployable at `$0.00` on GitHub Pages with zero build dependencies.
- **Resilient Direct-CORS Federal API Pipeline (`src/engine/apiClient.js`):** 12-hour `localStorage` cache, timeout guards, and seamless fallback to the 42-drug / 65+ clinical interaction offline core across NIH RxNorm, RxClass, OpenFDA Label/FAERS/Enforcement, and MedlinePlus Connect.
- **Verified Quality:** **12 / 12 automated unit + live government API integration tests passing** (`npm test`), plus headless Chrome DOM & visual smoke verification (`npm run test:smoke`).

### Challenges we ran into
- **Retired NLM Interaction API:** The legacy NIH RxNav Drug Interaction endpoint was retired in 2024. Instead of falling back to unverified LLM guesses, I built a stronger 4-layer deterministic pipeline combining an evidence-cited clinical DDI/drug-food/ATC matrix, multi-ingredient OTC decomposition, live bidirectional OpenFDA SPL package-insert sentence extraction, and live FDA FAERS co-report signals.
- **Simplifying Without Losing Rigor:** Separating quick visual risk cues (severity badges, interactive SVG network graph, Flesch-Kincaid meter) from expandable verbatim FDA/NIH evidence kept the interface approachable for families while preserving full clinical traceability.

### Accomplishments that we're proud of
- **Zero Hallucination & Primary Source Provenance:** Every finding cites its RxCUI, WHO ATC code, FDA SPL Set ID / DailyMed link, or MedlinePlus/WHO reference.
- **12 / 12 Passing Automated Tests** including live integration assertions against NIH RxNorm, NIH RxClass, OpenFDA Label/FAERS/Recalls, and NIH MedlinePlus Connect plus graceful offline fallback.
- **Measurable Readability Compression:** Demonstrates real Flesch-Kincaid simplification from Grade 14+ regulatory text down to Grade ~7 plain language, accessible in 4 languages with WCAG AAA contrast and audio read-aloud.

### What we learned
Public-health software demands **privacy by architecture** (keeping medication lists strictly on-device with zero accounts), **statistical honesty** (explicitly separating spontaneous FAERS co-reports from causal incidence rates), and **day-one accessibility** (high contrast, large text, speech synthesis, offline PWA caching, and printable care cards).

### What's next for MedVerity
- **Community Pharmacy & School Pilots:** Share the zero-cost printable Bilingual Safety Card workflow with local school health clubs, senior centers, and community health workers.
- **Client-Side WebAssembly NDC Barcode Scanner:** Scan OTC pill bottles directly in the browser mapped to OpenFDA `package_ndc` records so patients never have to spell long drug names.
- **Expanded Multilingual Clinical Packs:** Add pharmacist-reviewed plain-language guides for Arabic, Hindi, Swahili, and Mandarin.
