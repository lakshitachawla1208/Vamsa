/* ==========================================================================
   BioScan & BLAST Studio — Tokenizer, Noise Filter & Keyword Extractor
   Transparently tracks raw tokens, removed vowels/fillers/noise, kept tokens,
   and categorized biological keywords (Plants, Animals, Human, Microbes, Fungi, Genes).
   ========================================================================== */
window.BioQuery = window.BioQuery || {};

window.BioQuery.Tokenizer = (function () {
  const Data = window.BioQuery.Data;

  const LATIN_SPECIES_ENDING = /(us|is|a|um|ae|ensis|iensis|orum|arum|icus|ica|icum|oides|ifera|ferum|flora|folia|phylla|sativa|vulgaris|indica|maximus|tigris|sapiens|musculus|norvegicus|rerio|melanogaster|elegans|cerevisiae|falciparum|tuberculosis|cholerae|aureus|pylori|albicans|niger|thaliana|mays|aestivum|tenuiflorum|benghalensis|religiosa|longa|officinale|officinarum|nucifera|arabica|sinensis|domesticus|domestica|lupus|catus|taurus|caballus|scrofa|aries|hircus|gallus|cristatus|mellifera|gambiae|mori|laevis|biloba|robur|sylvestris|cepa|sativum|tabacum|dactylifera|acuminata|vinifera|annuus|hirsutum|somnifera|oleifera|lycopersicum|tuberosum|max)$/i;

  function isFiller(token) {
    return Data.FILLER_WORDS.has(token.toLowerCase());
  }

  function isVowelOnly(token) {
    return Data.VOWEL_REGEX.test(token);
  }

  function classifyGenusOrWord(word) {
    const lw = word.toLowerCase();
    if (Data.KNOWN_GENERA[lw]) return Data.KNOWN_GENERA[lw];
    for (const rule of Data.TAXON_SUFFIXES) {
      if (rule.re.test(lw)) return rule.category;
    }
    return null;
  }

  function analyze(text, options) {
    const opts = Object.assign({
      removeVowels: true,
      removeFillers: true,
      removeNumbers: true,
      includeGenes: true,
      includeCommonNames: true
    }, options || {});

    const cleanText = (text || "").trim();
    // Preserve hyphenated biological terms like SARS-CoV-2 and dotted abbrev like E. coli
    const rawMatches = cleanText.match(/\b[A-Za-z]+-\d+[A-Za-z0-9-]*\b|\b[A-Za-z]+-[A-Za-z]+-\d+\b|\b[A-Z]\.\s*[a-z]{3,}\b|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];

    const rawCounts = new Map();
    const removedVowels = [];
    const removedFillers = [];
    const removedNoise = [];
    const keptTokens = [];
    const keptSet = new Set();

    const vowelSeen = new Set();
    const fillerSeen = new Set();
    const noiseSeen = new Set();

    for (const tok of rawMatches) {
      rawCounts.set(tok, (rawCounts.get(tok) || 0) + 1);
      const low = tok.toLowerCase();

      // Special protect for SARS-CoV-2, 16S, 18S, 28S, COVID-19, etc.
      const isSpecialBio = /^(16s|18s|28s|sars-cov-2|hiv-1|hiv-2|covid-19|il-6|p53|brca1|brca2|tp53)$/i.test(tok)
        || Data.KNOWN_GENES.has(tok.toUpperCase())
        || /^[A-Z]\.\s*[a-z]{3,}$/.test(tok);

      if (!isSpecialBio && opts.removeVowels && isVowelOnly(tok)) {
        if (!vowelSeen.has(low)) {
          vowelSeen.add(low);
          removedVowels.push(tok);
        }
        continue;
      }

      if (!isSpecialBio && opts.removeNumbers && /^\d+$/.test(tok)) {
        if (!noiseSeen.has(tok)) {
          noiseSeen.add(tok);
          removedNoise.push(tok);
        }
        continue;
      }

      if (!isSpecialBio && tok.length === 1 && !Data.KNOWN_GENES.has(tok.toUpperCase())) {
        if (!noiseSeen.has(low)) {
          noiseSeen.add(low);
          removedNoise.push(tok);
        }
        continue;
      }

      if (!isSpecialBio && opts.removeFillers && isFiller(tok)) {
        if (!fillerSeen.has(low)) {
          fillerSeen.add(low);
          removedFillers.push(tok);
        }
        continue;
      }

      keptTokens.push(tok);
      keptSet.add(low);
    }

    // Build keyword map keyed by lowercase canonical searchQuery
    const kwMap = new Map();

    function addKeyword({ term, searchQuery, category, confidence, source, reason }) {
      const sq = (searchQuery || term).trim();
      const key = sq.toLowerCase();
      if (!sq || sq.length < 2) return;
      if (kwMap.has(key)) {
        const existing = kwMap.get(key);
        existing.count += 1;
        if (confidence > existing.confidence) {
          existing.confidence = confidence;
          existing.category = existing.category === "taxon" ? category : existing.category;
          existing.reason = reason;
        }
        if (source === "binomial" || source === "abbrev") {
          existing.term = term;
          existing.source = source;
        }
        return;
      }
      kwMap.set(key, {
        id: "kw_" + key.replace(/[^a-z0-9]+/g, "_"),
        term,
        searchQuery: sq,
        category: category || "taxon",
        confidence,
        source,
        reason,
        count: 1,
        verified: false,
        taxId: null,
        lineage: null
      });
    }

    // 1. Detect abbreviated scientific binomials (e.g., E. coli, H. sapiens)
    const abbrevRe = /\b([A-Z])\.\s*([a-z]{3,})\b/g;
    let m;
    while ((m = abbrevRe.exec(cleanText)) !== null) {
      const abbrev = `${m[1]}. ${m[2].toLowerCase()}`;
      const abKey = abbrev.toLowerCase();
      if (Data.KNOWN_ABBREV_BINOMIALS[abKey]) {
        const info = Data.KNOWN_ABBREV_BINOMIALS[abKey];
        addKeyword({
          term: info.sci,
          searchQuery: info.sci,
          category: info.category,
          confidence: 0.96,
          source: "abbrev",
          reason: `Expanded abbreviated binomial "${m[0]}" → ${info.sci}`
        });
      } else if (Data.ABBREV_GENUS[m[1] + "."] && LATIN_SPECIES_ENDING.test(m[2]) && !isFiller(m[2])) {
        const expanded = `${Data.ABBREV_GENUS[m[1] + "."]} ${m[2].toLowerCase()}`;
        const cat = classifyGenusOrWord(Data.ABBREV_GENUS[m[1] + "."]) || "taxon";
        addKeyword({
          term: expanded,
          searchQuery: expanded,
          category: cat,
          confidence: 0.80,
          source: "abbrev",
          reason: `Pattern-expanded "${m[0]}" → ${expanded}`
        });
      }
    }

    // 2. Detect full Latin scientific binomials (Genus species) & optional subsp./var.
    const binomRe = /\b([A-Z][a-z]{2,})\s+([a-z]{3,})(?:\s+(?:subsp\.|ssp\.|var\.)\s+([a-z]{3,}))?\b/g;
    while ((m = binomRe.exec(cleanText)) !== null) {
      const genus = m[1];
      const species = m[2];
      const sub = m[3];
      const gLow = genus.toLowerCase();
      const sLow = species.toLowerCase();

      if (isFiller(gLow) || isFiller(sLow)) continue;
      if (isVowelOnly(gLow) || isVowelOnly(sLow)) continue;

      const knownCat = Data.KNOWN_GENERA[gLow];
      const hasLatinEnd = LATIN_SPECIES_ENDING.test(sLow) || /(us|is|a|um|ae|os|on)$/i.test(gLow);

      if (knownCat || hasLatinEnd) {
        // Avoid accidental sentence-start words like "Molecular barcoding" or "Also observed"
        const nonTaxonSeconds = new Set(["dna", "rna", "gene", "genes", "protein", "cells", "tissue", "field", "data", "level", "study", "area", "rate", "name", "type", "barcoding", "sequences", "sequence", "contamination", "samples", "analysis"]);
        if (nonTaxonSeconds.has(sLow) && !knownCat) continue;
        if (!knownCat && !(/(ensis|oides|sativa|indica|vulgaris|officin|thaliana|sapiens|musculus|tigris|coli|flora|phyta|idae|aceae|virus|bacter|mycota)$/i.test(sLow) || /(us|a|um|is|es)$/i.test(gLow))) {
          continue;
        }
        const sciName = sub ? `${genus} ${species} subsp. ${sub}` : `${genus} ${species}`;
        const cat = knownCat || classifyGenusOrWord(genus) || classifyGenusOrWord(species) || "taxon";
        addKeyword({
          term: sciName,
          searchQuery: sciName,
          category: cat,
          confidence: knownCat ? 0.98 : 0.78,
          source: "binomial",
          reason: knownCat
            ? `Recognized ${Data.CATEGORIES[cat]?.label || "scientific"} binomial`
            : "Matches Latin binomial nomenclature pattern"
        });
      }
    }

    // 3. Detect known single genera & taxonomic suffix words
    for (const tok of keptTokens) {
      const low = tok.toLowerCase();
      if (Data.KNOWN_GENERA[low]) {
        const cap = tok.charAt(0).toUpperCase() + tok.slice(1).toLowerCase();
        // Skip adding standalone genus if we already captured a full binomial starting with it
        const hasFull = Array.from(kwMap.keys()).some(k => k.startsWith(low + " "));
        if (!hasFull) {
          addKeyword({
            term: cap,
            searchQuery: cap,
            category: Data.KNOWN_GENERA[low],
            confidence: 0.85,
            source: "genus",
            reason: `Recognized taxonomic genus (${Data.CATEGORIES[Data.KNOWN_GENERA[low]].label})`
          });
        }
      } else {
        for (const rule of Data.TAXON_SUFFIXES) {
          if (low.length >= 6 && rule.re.test(low) && !isFiller(low)) {
            const hasFull = Array.from(kwMap.keys()).some(k => k.includes(low));
            if (!hasFull) {
              addKeyword({
                term: tok,
                searchQuery: tok,
                category: rule.category,
                confidence: 0.72,
                source: "suffix",
                reason: `Matches biological taxonomic suffix`
              });
            }
            break;
          }
        }
      }
    }

    // 4. Detect common plant / animal / human / microbe names (and map to scientific binomial!)
    if (opts.includeCommonNames) {
      const lowerText = " " + cleanText.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, " ") + " ";
      const commonKeys = Object.keys(Data.COMMON_TO_SCIENTIFIC).sort((a, b) => b.length - a.length);
      for (const name of commonKeys) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`(?<!\\p{L})${escaped}(?!\\p{L})`, "iu");
        if (re.test(lowerText)) {
          const info = Data.COMMON_TO_SCIENTIFIC[name];
          const sciLow = info.sci.toLowerCase();
          // Don't double-add "homo" if Homo sapiens already detected, else map nicely
          if (!kwMap.has(sciLow)) {
            addKeyword({
              term: `${info.sci} (${name})`,
              searchQuery: info.sci,
              category: info.category,
              confidence: 0.90,
              source: "common",
              reason: `Common name "${name}" mapped to scientific name ${info.sci}`
            });
          } else {
            const ex = kwMap.get(sciLow);
            if (!ex.term.toLowerCase().includes(name)) {
              ex.count += 1;
            }
          }
        }
      }
    }

    // 5. Detect genes, molecular markers & special pathogens
    if (opts.includeGenes) {
      for (const tok of keptTokens) {
        const up = tok.toUpperCase();
        if (Data.KNOWN_GENES.has(up)) {
          addKeyword({
            term: tok === up ? up : tok,
            searchQuery: up === "RRNA" ? "rRNA" : (up === "RBCL" ? "rbcL" : (up === "MATK" ? "matK" : tok)),
            category: "gene",
            confidence: 0.88,
            source: "gene",
            reason: "Recognized gene / molecular barcode marker"
          });
        } else if (/^[A-Z]{2,5}\d{1,3}[A-Z]?$/.test(tok) && !isFiller(tok)) {
          addKeyword({
            term: tok,
            searchQuery: tok,
            category: "gene",
            confidence: 0.68,
            source: "gene",
            reason: "Matches standard gene symbol pattern"
          });
        }
      }
    }

    // 6. Special viral names like SARS-CoV-2
    const specialViruses = cleanText.match(/\b(SARS-CoV-2|MERS-CoV|SARS-CoV|HIV-1|HIV-2|HPV-\d+|H\d+N\d+)\b/gi) || [];
    for (const v of specialViruses) {
      addKeyword({
        term: v,
        searchQuery: v,
        category: "microbe",
        confidence: 0.97,
        source: "binomial",
        reason: "Recognized viral strain identifier"
      });
    }

    // Sort keywords: binomial/abbrev first, then by confidence and count
    const keywords = Array.from(kwMap.values()).sort((a, b) => {
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      if (b.count !== a.count) return b.count - a.count;
      return a.searchQuery.localeCompare(b.searchQuery);
    });

    const uniqueRawTokens = Array.from(rawCounts.entries()).map(([token, count]) => ({ token, count }));

    return {
      rawTokenCount: rawMatches.length,
      uniqueRawCount: rawCounts.size,
      rawTokens: uniqueRawTokens,
      removedVowels,
      removedFillers,
      removedNoise,
      keptTokens: Array.from(new Set(keptTokens)),
      keywords,
      stats: {
        raw: rawMatches.length,
        removedTotal: removedVowels.length + removedFillers.length + removedNoise.length,
        vowelsRemoved: removedVowels.length,
        fillersRemoved: removedFillers.length,
        noiseRemoved: removedNoise.length,
        keptUnique: keptSet.size,
        keywordsFound: keywords.length
      }
    };
  }

  return { analyze };
})();
