# HackTheCure 2026 — Ready-to-Paste Devpost Submission Packet

> **Target Track:** Track 02 — **Health Education & Misinformation** (*"Good health advice is hard to find and harder to trust. Make it easier to read, easier to check, and available in more languages."*)
> **Submission Deadline:** **Saturday, January 2, 2027 at 11:59 PM EST** (Sunday, Jan 3, 2027 at 05:59 AM CET — submit by **Jan 2, 23:00 CET** for safety).
> **Prize Target:** **$300 CAD Cash Track Winner** + **$50 AoPS Credit** (Most engaging social media post bonus).

---

## 1. Devpost Form Fields (Copy & Paste)

- **Project Name:** `MedVerity`
- **Tagline (max 60 chars):** `Zero-hallucination medication verifier & myth fact-checker` *(58 chars)*
- **Track:** `Health Education & Misinformation`
- **Built With:** `javascript`, `html5`, `css3`, `svg`, `openfda-api`, `nih-rxnorm`, `medlineplus-api`, `pwa`, `web-speech-api`, `nodejs`
- **Public Code Repository URL:** `https://github.com/MXer120/medverity` *(flip Private -> Public on GitHub right before submitting)*
- **Live Demo URL (Optional but Huge Bonus):** `https://mxer120.github.io/medverity/` *(deployed via `.github/workflows/pages.yml` — zero cost, instant clickable live app for judges!)*
- **Demo Video URL:** Upload `./demo/MedVerity_Demo_1080p.mp4` (`1:48`, 1080p — safely under both Devpost's `3:00` max and `hackthecure.world`'s `3:30` max) to YouTube as Public/Unlisted!

---

## 2. Devpost Project Description (Copy & Paste)

### Inspiration
Unsafe medication practices and medication errors cost the world an estimated **$42 billion USD every year** (WHO *Medication Without Harm*), and adverse drug events trigger **~1.3–1.5 million U.S. emergency department visits annually** (CDC). Yet when patients or family caregivers try to verify whether two pills, an over-the-counter cold medicine, or an herbal supplement are safe together, they hit two walls:

1. **Unreadable official inserts:** FDA package inserts routinely score at **Flesch-Kincaid Grade 13–16** (college/post-graduate reading level) and are rarely accessible to non-English speakers or visually impaired patients.
2. **Dangerous misinformation & AI hallucinations:** Turning to TikTok health advice or general-purpose chatbots introduces life-threatening myths (*"stack Advil and Aleve"*, *"drink grapefruit juice in the morning if you take simvastatin at night"*, *"take Tylenol with NyQuil for a bad flu"*, *"herbal supplements like St. John's Wort can't interact with prescriptions"*).

I built **MedVerity** from scratch during HackTheCure so anyone with a phone or school Chromebook can check medications and viral health claims in seconds — with **zero hallucinations**, **zero paid APIs**, **multilingual plain-language guides**, and **every single warning linked directly to primary NIH & FDA government sources**.

### What It Does
MedVerity is a 100% browser-local, offline-capable web application structured into four clinical tools:

1. **Deterministic Safety Verifier (5 Authoritative Signals):**
   - **NIH RxNorm & Hidden OTC Decomposition:** Resolves typos (`ibuprofin`), brand names (`Advil`, `Coumadin`), and international names (`Paracetamol`), and automatically decomposes multi-ingredient OTC products (`NyQuil` → Acetaminophen + Dextromethorphan + Doxylamine) to catch hidden duplicate overdoses (e.g., **Tylenol + NyQuil**).
   - **WHO ATC / NIH RxClass Duplicate Therapy Detection:** Flags same-class stacking like `Advil + Aleve` (both `M01AE` NSAIDs).
   - **Live OpenFDA Package Insert Cross-Reference & Recall Monitor:** Queries official FDA SPL labels (`api.fda.gov/drug/label.json`) and enforcement recalls (`drug/enforcement.json`), surfacing FDA Boxed Warnings and quoting exact verbatim FDA sentences with clickable DailyMed SPL links — even for drugs outside the built-in offline catalog.
   - **Live OpenFDA FAERS Co-Report Signal Chart:** Displays real-world FDA spontaneous adverse event co-reports when two regimen drugs are taken together (clearly labeled as spontaneous pharmacovigilance signals, not causal incidence rates).
   - **Quantitative Readability Meter + Multilingual Guides:** Computes live Flesch-Kincaid Grade Level compression comparing the raw FDA label against plain-language guidance powered by **NIH MedlinePlus Connect (English & Spanish)** plus localized **English, Spanish, German, and French** support.

2. **Viral Health Myth & Claim Fact-Checker:**
   - Includes 12 verified viral medication myths linked to primary FDA, NIH, CDC, and WHO sources, PLUS a free-text claim checker that parses mentioned medications and evaluates them deterministically without LLM guessing.

3. **Conflict-Free 24-Hour Schedule Solver & Local Adherence Tracker:**
   - Automatically separates gut-absorption clashes by ≥4 hours (e.g., scheduling **Levothyroxine at 07:00 fasting** and **Calcium Carbonate at 12:30 lunch**), aligns food requirements and morning/evening dosing, and stores daily check-offs privately on-device.

4. **Accessible & Printable Doctor/Pharmacist Safety Card:**
   - Features **WCAG AAA High-Contrast Mode**, **Large Text Mode**, **Web Speech API Read-Aloud**, JSON export, zero-PII shareable URL hashes, and a clean 1-page `@media print` card patients can hand directly to their doctor or pharmacist.

### How We Built It
- **Zero-Cost, Zero-Backend Architecture:** Pure modular ES2022 JavaScript, semantic HTML5, custom CSS design system (zero external font tracking), and pure inline SVG visualizations — deployable for $0.00 on GitHub Pages and running smoothly on low-memory devices.
- **Direct CORS Federal API Pipeline:** Built a resilient client with 12-hour `localStorage` caching, timeout guards, and graceful offline fallback across **NIH RxNorm**, **NIH RxClass**, **OpenFDA Label / FAERS / Enforcement**, and **NIH MedlinePlus Connect**.
- **Automated Verification:** Includes 12 automated unit + live government API integration tests (`node --test`) plus headless Chrome DOM and visual verification.

### Challenges We Ran Into
- **Retired NLM Interaction API:** The legacy NIH RxNav Drug Interaction endpoint was discontinued in 2024. Instead of falling back to unverified LLM guesses, I architected a stronger 4-layer deterministic pipeline combining an evidence-cited clinical DDI/drug-food/ATC matrix, multi-ingredient OTC decomposition, bidirectional live OpenFDA SPL package-insert sentence extraction, and live FDA FAERS co-report pharmacovigilance signals.
- **Health Literacy vs. Clinical Rigor:** Simplifying medical language without losing critical safety details required separating concise visual status indicators (severity pills, interactive network graph, Flesch-Kincaid grade meter) from expandable primary FDA/NIH citations.

### Accomplishments That We're Proud Of
- **Zero Hallucination & Full Provenance:** Every claim cites its RxCUI, WHO ATC code, FDA SPL Set ID / DailyMed link, or MedlinePlus/WHO source.
- **Works Live AND Offline:** Seamless fallback to the 42-drug / 65+ clinical interaction core and Service Worker cache ensures communities with unstable internet still stay protected.
- **Real Quantitative Readability Drop:** Demonstrates measurable Flesch-Kincaid simplification (typically dropping Grade 14+ regulatory text down to Grade ~7 plain language).

### What We Learned
- Building public-health software requires **privacy by architecture** (keeping medication lists strictly on the user's device) and **statistical honesty** (explicitly distinguishing spontaneous FAERS co-report counts from causal clinical trial rates).
- Designing for accessibility from minute one (high-contrast AAA theme, large font scaling, keyboard-navigable SVG graph, browser speech synthesis, and print-ready care cards) dramatically expands who can actually benefit.

### What's Next for MedVerity
- **Community Pharmacy & Clinic Pilots:** Share the zero-cost printable Bilingual Safety Card workflow with local school health clubs, senior centers, and community health workers.
- **Camera Barcode / NDC Scanner:** Add client-side WebAssembly barcode scanning of OTC pill bottles mapped directly to OpenFDA `package_ndc` records so patients don't even have to type long drug names.
- **Expanded Multilingual Monographs:** Add verified plain-language packs for Arabic, Hindi, Swahili, and Mandarin in partnership with volunteer clinical pharmacists.

---

## 3. Exact 2:45 Demo Video Script (One-Take Recording Blueprint)

> **Video Spec:** 1080p screen recording + voiceover, **2 minutes 45 seconds** (under BOTH Devpost's 3:00 cap and `hackthecure.world`'s 3:30 cap). Upload to YouTube as **Public** or **Unlisted** and embed link on Devpost.

| Time | On Screen | Narration Script |
|---|---|---|
| **0:00–0:25** | Open `MedVerity` live (`Senior Polypharmacy` case loaded with KPIs, interactive SVG graph, and live FDA FAERS chart). | *"Every year, medication errors cost $42 billion globally and send 1.5 million Americans to the ER. Why? Official FDA package inserts are written at a 14th-grade reading level — so people ask TikTok or chatbots that hallucinate dangerous advice. I'm Luke, an 18-year-old student from Germany, and I built **MedVerity** for the Health Education & Misinformation track: a $0, zero-hallucination clinical evidence verifier powered live by NIH and FDA public APIs."* |
| **0:25–0:55** | Hover/click the crimson `Warfarin + Ibuprofen` edge on the SVG graph -> smoothly scrolls to card; show live verbatim FDA SPL quote + DailyMed link + scroll down to live **FDA FAERS Co-Report Bar Chart**. | *"Look at this real-world senior polypharmacy regimen: Warfarin, Aspirin, Ibuprofen, and Lisinopril. MedVerity builds an interactive interaction network. Clicking any crimson edge jumps straight to the clinical evidence — including the verbatim live FDA package insert excerpt and clickable DailyMed source. Below, MedVerity queries FDA's live FAERS pharmacovigilance database to graph real-world co-reported events like elevated INR, clearly noting these are spontaneous signals, not causal rates."* |
| **0:55–1:25** | Click the **`Hidden OTC Stack`** preset (`Tylenol + NyQuil + Advil + Aleve`). Point to the orange `Multi-Ingredient OTC` banner and the two `Major` cards (Duplicate Acetaminophen & WHO ATC `M01AE` Duplicate NSAID). | *"Everyday over-the-counter stacks are even sneakier. Watch what happens when someone enters Tylenol, NyQuil, Advil, and Aleve for a bad flu. MedVerity automatically decomposes NyQuil's hidden ingredients and immediately flags two major hazards: hidden duplicate Acetaminophen — a leading cause of accidental liver failure — and duplicate WHO ATC M01AE NSAIDs from stacking Advil with Aleve."* |
| **1:25–1:55** | Click **`Thyroid & Grapefruit`** preset -> switch to **`24h Schedule`** tab -> show `Auto-Spaced: Levothyroxine ↔ Calcium Carbonate (5.5h ≥ 4h)` and check off a dose. | *"MedVerity doesn't just warn — it solves. When we load Levothyroxine, Calcium, Simvastatin, and Grapefruit, it flags the 72-hour CYP3A4 grapefruit hazard AND opens our Conflict-Free 24-Hour Schedule, automatically spacing Levothyroxine at 07:00 fasting and Calcium at 12:30 lunch by over 4 hours so gut absorption isn't blocked. Patients can check off daily doses stored 100% locally with zero cloud tracking."* |
| **1:55–2:20** | Switch to **`Myth Checker`** tab -> type *"Can I take Viagra with nitroglycerin?"* -> hit `Fact-Check` -> show instant `Unsafe — Major Conflict` card, plus scroll briefly over the 12 curated viral myths. | *"To fight health misinformation directly, our Myth Checker debunks 12 viral medication myths with primary FDA, NIH, and WHO links — and evaluates custom claims deterministically with zero LLM guessing, catching fatal combinations like sildenafil and nitroglycerin instantly."* |
| **2:20–2:45** | Switch language to **`ES · Español`**, toggle **`High Contrast`** & **`Large Text`**, click **`Doctor Card`** tab, show the Readability Grade Drop KPI (`Grade 14+ → Grade 7`) and Printable Care Card. | *"Finally, good health advice must be accessible to everyone. MedVerity measures real Flesch-Kincaid readability compression — dropping dense Grade 14 FDA text down to Grade 7 — pulls live Spanish and English guides from NIH MedlinePlus, supports 4 languages, WCAG AAA high contrast, audio read-aloud, offline mode, and prints a clean 1-page Doctor Safety Card. Built 100% from scratch this week with 12 automated tests passing. Thank you!"* |

---

## 4. Bonus Social Media Post Draft (Target: 2 × $50 AoPS Credit Prize!)

Post on LinkedIn / Instagram / X tagging **@hackthecure** / **#HackTheCure**:

> Official FDA drug inserts read at a 14th-grade college level — pushing families toward TikTok myths & hallucinating chatbots.
>
> For #HackTheCure (Track: Health Education & Misinformation), I built **MedVerity**: a $0, zero-hallucination medication verifier & viral myth fact-checker powered live by NIH RxNorm, OpenFDA SPL/FAERS, and MedlinePlus in 4 languages.
>
> It catches hidden OTC overdoses (like Tylenol + NyQuil doubling acetaminophen), graphs live FDA adverse event signals, auto-spaces 24h absorption conflicts (Levothyroxine ↔ Calcium), works offline, and prints a 1-page Doctor Safety Card — with 100% on-device privacy.
>
> [Attach `screenshots/medverity-desktop.png` + `screenshots/medverity-hidden-otc.png` + GitHub/Demo link]
