/* ==========================================================================
   BioScan & BLAST Studio — Language Detection & Translation Module
   Preserves scientific Latin binomials & gene symbols during translation.
   Uses MyMemory public CORS API with offline multilingual dictionary fallback.
   ========================================================================== */
window.BioQuery = window.BioQuery || {};

window.BioQuery.Lang = (function () {
  const Data = window.BioQuery.Data;

  // Detect primary script and language code
  function detectLanguage(text) {
    const clean = (text || "").trim();
    if (!clean) {
      return { code: "en", name: "English", confidence: 1, needsTranslation: false, reason: "Empty input" };
    }

    // Unicode script range checks
    const scriptRules = [
      { code: "hi", re: /[\u0900-\u097F]/g, label: "Devanagari script" },
      { code: "bn", re: /[\u0980-\u09FF]/g, label: "Bengali script" },
      { code: "pa", re: /[\u0A00-\u0A7F]/g, label: "Gurmukhi script" },
      { code: "gu", re: /[\u0A80-\u0AFF]/g, label: "Gujarati script" },
      { code: "ta", re: /[\u0B80-\u0BFF]/g, label: "Tamil script" },
      { code: "te", re: /[\u0C00-\u0C7F]/g, label: "Telugu script" },
      { code: "ar", re: /[\u0600-\u06FF]/g, label: "Arabic script" },
      { code: "he", re: /[\u0590-\u05FF]/g, label: "Hebrew script" },
      { code: "ru", re: /[\u0400-\u04FF]/g, label: "Cyrillic script" },
      { code: "el", re: /[\u0370-\u03FF]/g, label: "Greek script" },
      { code: "th", re: /[\u0E00-\u0E7F]/g, label: "Thai script" },
      { code: "ko", re: /[\uAC00-\uD7AF\u1100-\u11FF]/g, label: "Hangul script" },
      { code: "ja", re: /[\u3040-\u30FF]/g, label: "Japanese Kana script" },
      { code: "zh", re: /[\u4E00-\u9FFF]/g, label: "CJK script" }
    ];

    const letterCount = (clean.match(/\p{L}/gu) || []).length || 1;
    let bestScript = null;
    for (const rule of scriptRules) {
      const matches = clean.match(rule.re) || [];
      if (matches.length >= 2) {
        const ratio = matches.length / letterCount;
        if (!bestScript || matches.length > bestScript.count) {
          bestScript = { code: rule.code, count: matches.length, ratio, label: rule.label };
        }
      }
    }
    if (bestScript && bestScript.ratio >= 0.08) {
      const code = bestScript.code;
      return {
        code,
        name: Data.LANG_NAMES[code] || code.toUpperCase(),
        confidence: Math.min(0.99, 0.65 + bestScript.ratio * 0.35),
        needsTranslation: true,
        reason: `Detected ${bestScript.label} (${Math.round(bestScript.ratio * 100)}% of letters)`
      };
    }

    // Latin-script language scoring
    const words = (clean.toLowerCase().match(/\p{L}+/gu) || []);
    const enCommon = new Set([
      "the", "and", "of", "in", "to", "is", "are", "was", "were", "with", "for",
      "this", "that", "from", "by", "on", "we", "our", "have", "has", "found",
      "using", "also", "study", "sample", "samples", "species", "plant", "animal"
    ]);
    let enScore = 0;
    for (const w of words) if (enCommon.has(w)) enScore++;

    let bestLang = { code: "en", score: enScore };
    for (const [langCode, sig] of Object.entries(Data.LANG_SIGNATURES)) {
      const sigSet = new Set(sig);
      let score = 0;
      for (const w of words) if (sigSet.has(w)) score++;
      // Boost accented characters characteristic of European languages
      if (langCode === "es" && /[ñ¿¡áéíóú]/.test(clean.toLowerCase())) score += 1.2;
      if (langCode === "fr" && /[çêèéàœùîô]/.test(clean.toLowerCase())) score += 1.2;
      if (langCode === "de" && /[äöüß]/.test(clean.toLowerCase())) score += 1.4;
      if (langCode === "pt" && /[ãõçêáéíóú]/.test(clean.toLowerCase())) score += 1.2;
      if (langCode === "tr" && /[ğşıİöüç]/.test(clean)) score += 1.4;

      if (score > bestLang.score) {
        bestLang = { code: langCode, score };
      }
    }

    const needs = bestLang.code !== "en" && bestLang.score >= 2;
    const total = Math.max(1, bestLang.score + enScore);
    const confidence = needs
      ? Math.min(0.95, 0.5 + (bestLang.score / total) * 0.45)
      : Math.min(0.98, 0.6 + (enScore / Math.max(1, words.length)) * 0.6);

    if (needs) {
      return {
        code: bestLang.code,
        name: Data.LANG_NAMES[bestLang.code] || bestLang.code.toUpperCase(),
        confidence,
        needsTranslation: true,
        reason: `Matched ${Math.round(bestLang.score)} ${Data.LANG_NAMES[bestLang.code]} stopword/diacritic markers`
      };
    }

    return {
      code: "en",
      name: "English",
      confidence,
      needsTranslation: false,
      reason: "Latin script with English/scientific vocabulary"
    };
  }

  // Mask Latin binomials & uppercase gene symbols so translation APIs keep them intact
  function maskScientificTerms(text) {
    const placeholders = [];
    const masked = text.replace(
      /\b([A-Z][a-z]{2,}\s+[a-z]{3,})\b/g,
      (match) => {
        const key = `__SCI${placeholders.length}__`;
        placeholders.push({ key, value: match });
        return key;
      }
    );
    return { masked, placeholders };
  }

  function unmaskScientificTerms(text, placeholders) {
    let out = text;
    for (const p of placeholders) {
      // Allow APIs to occasionally add spaces or change case around placeholder
      const re = new RegExp(`__\\s*SCI\\s*${placeholders.indexOf(p)}\\s*__`, "gi");
      out = out.replace(re, p.value);
    }
    return out;
  }

  // Split text into <= 420-char chunks for free translation endpoints
  function chunkText(text, maxLen) {
    if (text.length <= maxLen) return [text];
    const parts = text.split(/(?<=[।.!?\n;])\s+/);
    const chunks = [];
    let current = "";
    for (const p of parts) {
      if ((current + " " + p).trim().length > maxLen) {
        if (current) chunks.push(current.trim());
        current = p;
      } else {
        current = (current + " " + p).trim();
      }
    }
    if (current) chunks.push(current.trim());
    return chunks.length ? chunks : [text];
  }

  // Offline dictionary translation fallback (supports CJK substring replacement & word tokens)
  function translateOffline(text) {
    let out = text;
    // Sort keys longest-first to avoid partial CJK/phrase collisions
    const entries = Object.entries(Data.MULTILINGUAL_DICT).sort((a, b) => b[0].length - a[0].length);
    for (const [src, tgt] of entries) {
      const hasNonAscii = /[^\x00-\x7F]/.test(src);
      if (hasNonAscii) {
        out = out.split(src).join(` ${tgt} `);
      } else {
        const re = new RegExp(`(?<!\\p{L})${src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "giu");
        out = out.replace(re, tgt);
      }
    }
    return out.replace(/\s+/g, " ").trim();
  }

  // Main translation entry point: returns { translatedText, sourceLang, targetLang: "en", method, preservedTerms }
  async function translateToEnglish(text, sourceLangCode, onStatus) {
    const clean = (text || "").trim();
    const detected = sourceLangCode && sourceLangCode !== "auto"
      ? { code: sourceLangCode, name: Data.LANG_NAMES[sourceLangCode] || sourceLangCode, needsTranslation: sourceLangCode !== "en" }
      : detectLanguage(clean);

    if (!detected.needsTranslation || detected.code === "en") {
      return {
        originalText: clean,
        translatedText: clean,
        sourceLang: detected,
        method: "none",
        methodLabel: "Already English — translation skipped",
        preservedTerms: []
      };
    }

    const { masked, placeholders } = maskScientificTerms(clean);
    const preservedTerms = placeholders.map(p => p.value);

    // 1. Try MyMemory Translation API (CORS-friendly, free tier)
    try {
      if (onStatus) onStatus(`Translating ${detected.name} → English via MyMemory API…`);
      const chunks = chunkText(masked, 420);
      const translatedChunks = [];
      for (let i = 0; i < chunks.length; i++) {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunks[i])}&langpair=${encodeURIComponent(detected.code)}|en`;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 9000);
        const resp = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        const piece = json && json.responseData && json.responseData.translatedText;
        if (!piece || /MYMEMORY WARNING/i.test(piece)) {
          throw new Error("MyMemory quota/warning");
        }
        translatedChunks.push(piece);
      }
      const combined = unmaskScientificTerms(translatedChunks.join(" "), placeholders);
      // Light cleanup for known biological names that might remain
      return {
        originalText: clean,
        translatedText: combined.replace(/\s+/g, " ").trim(),
        sourceLang: detected,
        method: "mymemory",
        methodLabel: `Translated ${detected.name} → English (MyMemory API)`,
        preservedTerms
      };
    } catch (err) {
      // Fall through cleanly to offline dictionary
      console.warn("Online translation unavailable, using offline dictionary fallback:", err.message);
    }

    // 2. Fallback: Built-in multilingual biological dictionary
    if (onStatus) onStatus("Online translator unavailable — using built-in biological dictionary…");
    const offlineText = unmaskScientificTerms(translateOffline(masked), placeholders);
    return {
      originalText: clean,
      translatedText: offlineText,
      sourceLang: detected,
      method: "dictionary",
      methodLabel: `Offline fallback (${detected.name} → English biological dictionary)`,
      preservedTerms
    };
  }

  return {
    detectLanguage,
    translateToEnglish
  };
})();
