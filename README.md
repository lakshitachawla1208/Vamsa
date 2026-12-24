# BioScan & BLAST Studio

A clean, zero-install, step-by-step web application that takes **text or images in any language**, cleans noisy tokens (vowels, fillers, stopwords), extracts biological/scientific keywords (plants, animals, human species, microbes, fungi, and gene markers), retrieves complete data across **all 8 NCBI GenBank databases**, and performs **BLAST sequence matching**.

## Quick Start

No Python, Node.js, or build step is required.

1. Open `index.html` directly in any modern browser (Chrome, Edge, Firefox, Safari).
2. Follow the 5 guided steps at the top of the screen:
   - **Step 1 — Input Data**: Paste text (in any language) or upload/drop/paste an image for OCR. You can also click any one-click sample button (English, Hindi, Spanish, French, or a generated sample Herbarium label image).
   - **Step 2 — Translate & Clean**: Automatically detects non-English text and converts it to English (while protecting Latin scientific binomials). Shows exact token buckets removed (**Vowels**, **Fillers/Stopwords**, **Numbers/Noise**) alongside **Kept Meaningful Tokens**.
   - **Step 3 — Select Keyword**: Displays all caught keywords categorized by *Human Species*, *Plants*, *Animals*, *Microbes & Viruses*, *Fungi*, *Genes & Markers*, and *Scientific/Other*. Optionally verify candidates against live **NCBI Taxonomy**, add custom names, and choose your search token.
   - **Step 4 — GenBank Data**: Queries all 8 NCBI Entrez databases (`nuccore`, `protein`, `gene`, `taxonomy`, `biosample`, `bioproject`, `assembly`, `pubmed`). Click **View Full Data** to inspect syntax-highlighted GenBank flat files (`.gb`/`.gp`), FASTA sequences, GC%, and download or export everything as JSON.
   - **Step 5 — BLAST Matches**: Runs sequence matching using either the fast built-in **k-mer seeded banded Smith-Waterman local alignment** against real fetched GenBank sequences or attempts **Live NCBI BLAST** (`blast.ncbi.nlm.nih.gov/Blast.cgi`) with automatic CORS fallback and a direct **Open on Official NCBI BLAST** handoff link. Displays NCBI-style bit-score distribution bars, a sortable hit table, expandable pairwise alignments, and CSV export.

## Project Structure

```text
bioquery-blast/
├── index.html       # 5-step UI layout & modals
├── css/
│   └── styles.css   # Light/dark scientific theme & responsive layout
├── js/
│   ├── data.js      # Multilingual dictionaries, stopwords, species & gene lexicons
│   ├── lang.js      # Language detection & translation (MyMemory API + offline fallback)
│   ├── tokenizer.js # Vowel/filler removal & biological keyword extraction
│   ├── ocr.js       # Multi-language image OCR (Tesseract.js) + sample label generator
│   ├── genbank.js   # Live NCBI E-utilities client (all 8 databases + flat file/FASTA)
│   ├── blast.js     # Dual-mode BLAST engine (local real alignment + live NCBI Blast.cgi)
│   └── app.js       # Step-by-step state & UI controller
└── README.md
```

## Notes & Privacy

- All OCR processing, token cleaning, and local alignment happen directly inside your browser.
- Translation (only when input is non-English) uses the public MyMemory API with an offline biological dictionary fallback.
- Optional **Settings → NCBI API Key** is saved only in your browser's `localStorage` to raise NCBI E-utilities rate limits from 3 to 10 requests/second.
- Note on live NCBI `Blast.cgi`: browsers often enforce CORS restrictions on `blast.ncbi.nlm.nih.gov`. When blocked, the app clearly reports it and runs genuine in-browser local alignment against real GenBank sequences fetched via NCBI E-utilities, plus gives a one-click link to Official NCBI BLAST.
