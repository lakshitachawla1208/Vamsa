/* ==========================================================================
   BioScan & BLAST Studio — Main Application Controller
   Wires all 5 guided steps cleanly with full state management & error handling.
   ========================================================================== */
(function () {
  const { Data, Lang, Tokenizer, OCR, GenBank, BLAST } = window.BioQuery;

  // ---------- Application State ----------
  const state = {
    currentStep: 1,
    maxUnlockedStep: 1,
    inputMode: "text", // "text" | "image"
    rawInputText: "",
    translation: null,
    analysis: null,
    activeCategoryFilter: "all",
    selectedKeyword: null,
    genbankResults: {},
    activeDb: "nuccore",
    modalRecord: null,
    modalTab: "flat",
    modalFlatText: "",
    modalFastaText: "",
    blastQueryEntry: null,
    blastResult: null,
    blastSort: { col: "rank", asc: true },
    expandedHitRank: null
  };

  // ---------- Helpers ----------
  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(message, type) {
    const container = $("toastContainer");
    const el = document.createElement("div");
    el.className = `toast ${type || ""}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => toast(`${label || "Text"} copied to clipboard.`, "success"),
        () => fallbackCopy(text, label)
      );
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(`${label || "Text"} copied to clipboard.`, "success");
    } catch (e) {
      toast("Copy failed — select and copy manually.", "error");
    }
    ta.remove();
  }

  // ---------- Step Navigation ----------
  function goToStep(stepNum) {
    if (stepNum > state.maxUnlockedStep) state.maxUnlockedStep = stepNum;
    state.currentStep = stepNum;

    document.querySelectorAll(".step-panel").forEach(p => p.classList.remove("active"));
    const target = $(`step-${stepNum}`);
    if (target) target.classList.add("active");

    document.querySelectorAll(".step-btn").forEach(btn => {
      const n = parseInt(btn.dataset.step, 10);
      btn.disabled = n > state.maxUnlockedStep;
      btn.classList.toggle("active", n === stepNum);
      btn.classList.toggle("completed", n < stepNum || (n <= state.maxUnlockedStep && n !== stepNum));
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---------- Theme & Settings ----------
  function initTheme() {
    const saved = localStorage.getItem("bioscan_theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    updateThemeIcon(saved);
  }

  function updateThemeIcon(theme) {
    $("themeIcon").innerHTML = theme === "dark"
      ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }

  function initSettings() {
    const savedKey = localStorage.getItem("bioscan_ncbi_key") || "";
    GenBank.setApiKey(savedKey);
    $("ncbiApiKeyInput").value = savedKey;
  }

  // ---------- Step 1: Text & Image OCR ----------
  function setInputMode(mode) {
    state.inputMode = mode;
    $("tabInputText").classList.toggle("active", mode === "text");
    $("tabInputImage").classList.toggle("active", mode === "image");
    $("tabInputText").setAttribute("aria-selected", mode === "text");
    $("tabInputImage").setAttribute("aria-selected", mode === "image");
    $("paneText").style.display = mode === "text" ? "block" : "none";
    $("paneImage").style.display = mode === "image" ? "block" : "none";
  }

  async function runOcrOnImage(src) {
    const lang = $("ocrLangSelect").value;
    $("ocrPreviewImg").src = typeof src === "string" ? src : URL.createObjectURL(src);
    $("ocrPreviewWrap").style.display = "grid";
    $("ocrProgressWrap").style.display = "block";
    $("ocrConfBadge").style.display = "none";
    $("ocrResultText").value = "";

    try {
      const res = await OCR.recognizeImage(src, lang, (p) => {
        const pct = Math.round((p.progress || 0) * 100);
        $("ocrStatusText").textContent = p.status;
        $("ocrPctText").textContent = `${pct}%`;
        $("ocrProgressFill").style.width = `${pct}%`;
      });
      $("ocrResultText").value = res.text;
      $("ocrStatusText").textContent = `OCR completed (${res.words} words read)`;
      $("ocrPctText").textContent = "100%";
      $("ocrProgressFill").style.width = "100%";
      if (res.confidence !== null) {
        $("ocrConfBadge").textContent = `Confidence: ${res.confidence}%`;
        $("ocrConfBadge").style.display = "inline-flex";
      }
      toast("Text extracted from image! Click 'Analyze' to continue.", "success");
    } catch (err) {
      $("ocrStatusText").textContent = err.message;
      toast(err.message, "error");
    }
  }

  // ---------- Step 1 -> Step 2 Processing ----------
  async function processInput() {
    const text = (state.inputMode === "image" ? $("ocrResultText").value : $("inputText").value).trim();
    if (!text) {
      toast("Please enter text or extract text from an image first.", "error");
      return;
    }

    const btn = $("btnProcessInput");
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Analyzing &amp; Translating…';

    try {
      state.rawInputText = text;
      const sourceLang = $("sourceLangSelect").value;

      const translation = await Lang.translateToEnglish(text, sourceLang, (statusMsg) => {
        btn.innerHTML = `<span class="spinner"></span> ${escapeHtml(statusMsg.slice(0, 32))}`;
      });
      state.translation = translation;

      const opts = {
        removeVowels: $("optRemoveVowels").checked,
        removeFillers: $("optRemoveFillers").checked,
        includeCommonNames: $("optIncludeCommon").checked,
        includeGenes: $("optIncludeGenes").checked
      };
      const analysis = Tokenizer.analyze(translation.translatedText, opts);
      state.analysis = analysis;
      state.activeCategoryFilter = "all";
      state.selectedKeyword = analysis.keywords[0] || null;
      state.maxUnlockedStep = Math.max(state.maxUnlockedStep, 3);

      renderStep2();
      renderStep3();
      goToStep(2);

      if (translation.method !== "none") {
        toast(`Converted ${translation.sourceLang.name} → English and found ${analysis.keywords.length} keywords.`, "success");
      } else {
        toast(`Cleaned ${analysis.stats.removedTotal} noise tokens and found ${analysis.keywords.length} keywords!`, "success");
      }
    } catch (err) {
      toast(`Processing error: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }

  // ---------- Render Step 2 ----------
  function renderStep2() {
    const tr = state.translation;
    const an = state.analysis;
    if (!tr || !an) return;

    // Language notice
    if (tr.method === "none") {
      $("langNotice").innerHTML = `
        <div class="notice success">
          <div><strong>Language Detected: English</strong> (${Math.round((tr.sourceLang.confidence || 0.9) * 100)}% confidence) — Translation step skipped automatically. Proceeding directly to token cleaning.</div>
        </div>`;
      $("translationCard").style.display = "none";
    } else {
      const cls = tr.method === "mymemory" ? "info" : "warning";
      $("langNotice").innerHTML = `
        <div class="notice ${cls}">
          <div><strong>Language Detected: ${escapeHtml(tr.sourceLang.name)}</strong> — ${escapeHtml(tr.methodLabel)}. Scientific binomials were masked so Latin names stayed accurate.</div>
        </div>`;
      $("translationCard").style.display = "block";
      $("translationMethodBadge").textContent = tr.method === "mymemory" ? "MyMemory API" : "Offline Dictionary";
      $("origLangLabel").textContent = `Original Text (${tr.sourceLang.name})`;
      $("origTextDisplay").textContent = tr.originalText;
      $("translatedTextDisplay").textContent = tr.translatedText;
      $("preservedTermsRow").innerHTML = tr.preservedTerms && tr.preservedTerms.length
        ? `<strong>Preserved scientific terms:</strong> ${tr.preservedTerms.map(t => `<span class="chip kept" style="margin-left:4px;">${escapeHtml(t)}</span>`).join("")}`
        : "";
    }

    // Metrics
    $("cleanStatsRow").innerHTML = `
      <div class="stat-box"><div class="stat-label">Raw Tokens</div><div class="stat-value">${an.stats.raw}</div><div class="stat-sub">${an.uniqueRawCount} unique</div></div>
      <div class="stat-box"><div class="stat-label">Vowels Removed</div><div class="stat-value" style="color:var(--danger);">${an.stats.vowelsRemoved}</div><div class="stat-sub">a, e, i, o, u, etc.</div></div>
      <div class="stat-box"><div class="stat-label">Fillers Removed</div><div class="stat-value" style="color:var(--warning);">${an.stats.fillersRemoved}</div><div class="stat-sub">Stopwords &amp; fillers</div></div>
      <div class="stat-box"><div class="stat-label">Kept Tokens</div><div class="stat-value" style="color:var(--success);">${an.stats.keptUnique}</div><div class="stat-sub">Clean meaningful words</div></div>
      <div class="stat-box"><div class="stat-label">Keywords Caught</div><div class="stat-value" style="color:var(--primary);">${an.stats.keywordsFound}</div><div class="stat-sub">Ready for GenBank</div></div>
    `;

    // Clouds
    $("vowelCountBadge").textContent = an.removedVowels.length;
    $("removedVowelsCloud").innerHTML = an.removedVowels.length
      ? an.removedVowels.map(t => `<span class="chip vowel">${escapeHtml(t)}</span>`).join("")
      : '<span class="helper-text">No vowel-only tokens found.</span>';

    $("fillerCountBadge").textContent = an.removedFillers.length;
    $("removedFillersCloud").innerHTML = an.removedFillers.length
      ? an.removedFillers.map(t => `<span class="chip filler">${escapeHtml(t)}</span>`).join("")
      : '<span class="helper-text">No filler/stopword tokens removed.</span>';

    $("noiseCountBadge").textContent = an.removedNoise.length;
    $("removedNoiseCloud").innerHTML = an.removedNoise.length
      ? an.removedNoise.map(t => `<span class="chip noise">${escapeHtml(t)}</span>`).join("")
      : '<span class="helper-text">No numbers or short noise tokens removed.</span>';

    $("keptCountBadge").textContent = an.keptTokens.length;
    $("keptTokensCloud").innerHTML = an.keptTokens.length
      ? an.keptTokens.map(t => `<span class="chip kept">${escapeHtml(t)}</span>`).join("")
      : '<span class="helper-text">No tokens remained after filtering.</span>';
  }

  // ---------- Render Step 3: Keywords ----------
  function renderStep3() {
    const an = state.analysis;
    if (!an) return;

    // Build category count map
    const counts = { all: an.keywords.length };
    for (const kw of an.keywords) {
      counts[kw.category] = (counts[kw.category] || 0) + 1;
    }

    const filterOrder = ["all", "human", "plant", "animal", "microbe", "fungi", "gene", "taxon"];
    $("kwFilterPills").innerHTML = filterOrder
      .filter(cat => cat === "all" || counts[cat])
      .map(cat => {
        const label = cat === "all" ? "All Keywords" : (Data.CATEGORIES[cat]?.label || cat);
        const active = state.activeCategoryFilter === cat ? "active" : "";
        return `<button class="filter-pill ${active}" data-cat="${cat}">${escapeHtml(label)} (${counts[cat] || 0})</button>`;
      }).join("");

    $("kwFilterPills").querySelectorAll(".filter-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        state.activeCategoryFilter = btn.dataset.cat;
        renderStep3();
      });
    });

    const filtered = state.activeCategoryFilter === "all"
      ? an.keywords
      : an.keywords.filter(k => k.category === state.activeCategoryFilter);

    if (!filtered.length) {
      $("kwGrid").innerHTML = `<div class="empty-state" style="grid-column:1/-1;">No keywords detected in this category. Add any scientific name or gene symbol above.</div>`;
    } else {
      $("kwGrid").innerHTML = filtered.map(kw => {
        const meta = Data.CATEGORIES[kw.category] || Data.CATEGORIES.taxon;
        const isSel = state.selectedKeyword && state.selectedKeyword.id === kw.id;
        return `
          <div class="kw-card ${isSel ? "selected" : ""}" data-kw-id="${escapeHtml(kw.id)}">
            <div class="kw-card-top">
              <span class="cat-badge" style="color:${meta.color};background:${meta.bg};">${escapeHtml(meta.label)}</span>
              ${kw.verified ? `<span class="verified-badge">✓ TaxID:${escapeHtml(kw.taxId)}</span>` : `<span class="helper-text">${Math.round(kw.confidence * 100)}%</span>`}
            </div>
            <div class="kw-name">${escapeHtml(kw.term)}</div>
            <div class="kw-meta">Query: <code class="mono">${escapeHtml(kw.searchQuery)}</code></div>
            <div class="kw-meta">${escapeHtml(kw.reason)}${kw.count > 1 ? ` · Seen ${kw.count}×` : ""}</div>
            <div class="conf-bar"><div style="width:${Math.round(kw.confidence * 100)}%;background:${meta.color};"></div></div>
          </div>`;
      }).join("");

      $("kwGrid").querySelectorAll(".kw-card").forEach(card => {
        card.addEventListener("click", () => {
          const kw = an.keywords.find(k => k.id === card.dataset.kwId);
          if (kw) {
            state.selectedKeyword = kw;
            renderStep3();
          }
        });
      });
    }

    if (state.selectedKeyword) {
      $("selectedKwBar").style.display = "block";
      $("selectedKwTitle").textContent = state.selectedKeyword.searchQuery;
      $("selectedKwMeta").textContent = `${Data.CATEGORIES[state.selectedKeyword.category]?.label || "Keyword"}${state.selectedKeyword.verified ? ` • Verified NCBI TaxID: ${state.selectedKeyword.taxId}` : ""} • Ready to search all 8 GenBank databases.`;
    } else {
      $("selectedKwBar").style.display = "none";
    }
  }

  function addCustomKeyword() {
    const val = $("customKeywordInput").value.trim();
    if (!val) return;
    if (!state.analysis) {
      state.analysis = { keywords: [] };
    }
    const id = "kw_custom_" + val.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    let existing = state.analysis.keywords.find(k => k.id === id);
    if (!existing) {
      existing = {
        id,
        term: val,
        searchQuery: val,
        category: /^[A-Z0-9-]{2,8}$/.test(val) ? "gene" : "taxon",
        confidence: 1.0,
        source: "custom",
        reason: "Manually added by user",
        count: 1,
        verified: false,
        taxId: null
      };
      state.analysis.keywords.unshift(existing);
    }
    state.selectedKeyword = existing;
    state.activeCategoryFilter = "all";
    $("customKeywordInput").value = "";
    renderStep3();
    toast(`Added "${val}" and selected it.`, "success");
  }

  async function verifyKeywords() {
    if (!state.analysis || !state.analysis.keywords.length) return;
    const btn = $("btnVerifyTaxonomy");
    btn.disabled = true;
    $("verifyProgressWrap").style.display = "block";
    try {
      await GenBank.verifyKeywordsWithTaxonomy(state.analysis.keywords, (p) => {
        $("verifyStatusText").textContent = `Verifying ${p.term} (${p.index}/${p.total}) against NCBI Taxonomy…`;
        $("verifyProgressFill").style.width = `${Math.round((p.index / p.total) * 100)}%`;
      });
      renderStep3();
      const verifiedCount = state.analysis.keywords.filter(k => k.verified).length;
      toast(`NCBI Taxonomy verified ${verifiedCount} organism keyword(s)!`, "success");
    } catch (err) {
      toast(`Taxonomy verification failed: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
      setTimeout(() => { $("verifyProgressWrap").style.display = "none"; }, 800);
    }
  }

  // ---------- Step 4: Search All GenBank Databases ----------
  async function runGenBankSearch() {
    if (!state.selectedKeyword) {
      toast("Select a keyword first.", "error");
      return;
    }
    const queryTerm = state.selectedKeyword.searchQuery;
    $("gbQueryHeading").textContent = queryTerm;
    state.maxUnlockedStep = Math.max(state.maxUnlockedStep, 4);
    goToStep(4);

    state.genbankResults = {};
    $("gbProgressWrap").style.display = "block";
    $("gbProgressFill").style.width = "0%";
    $("gbProgressCount").textContent = `0 / ${Data.NCBI_DBS.length}`;
    $("recordList").innerHTML = '<div class="empty-state"><span class="spinner"></span> Querying all NCBI GenBank databases…</div>';
    renderDbGrid();

    try {
      await GenBank.searchAllDatabases(queryTerm, Data.NCBI_DBS, (evt) => {
        const pct = Math.round((evt.index / evt.total) * 100);
        $("gbProgressFill").style.width = `${pct}%`;
        $("gbProgressCount").textContent = `${evt.index} / ${evt.total}`;
        if (evt.status === "searching") {
          $("gbProgressText").textContent = `Searching ${evt.label} (${evt.db})…`;
        } else if (evt.data) {
          state.genbankResults[evt.db] = evt.data;
          renderDbGrid();
          if (evt.db === state.activeDb) renderRecordList(evt.db);
        }
      });

      // Auto-select first DB that has records (preferring nuccore -> protein -> gene -> taxonomy)
      const pref = ["nuccore", "protein", "gene", "taxonomy", "pubmed", "assembly", "bioproject", "biosample"];
      const firstHit = pref.find(id => state.genbankResults[id] && state.genbankResults[id].items.length > 0) || "nuccore";
      state.activeDb = firstHit;
      renderDbGrid();
      renderRecordList(firstHit);

      const totalHits = Object.values(state.genbankResults).reduce((s, d) => s + (d.count || 0), 0);
      $("gbProgressText").textContent = `Completed — ${totalHits.toLocaleString()} total entries indexed across ${Data.NCBI_DBS.length} NCBI databases.`;
      toast(`Found ${totalHits.toLocaleString()} total GenBank/NCBI records for "${queryTerm}"!`, "success");
    } catch (err) {
      toast(`GenBank search error: ${err.message}`, "error");
    } finally {
      setTimeout(() => { $("gbProgressWrap").style.display = "none"; }, 1800);
    }
  }

  function renderDbGrid() {
    $("dbGrid").innerHTML = Data.NCBI_DBS.map(db => {
      const res = state.genbankResults[db.id];
      const countText = !res ? "…" : (res.error ? "Err" : res.count.toLocaleString());
      const active = state.activeDb === db.id ? "active" : "";
      return `
        <button class="db-tile ${active}" data-db="${db.id}">
          <div class="db-label">${escapeHtml(db.label)}</div>
          <div class="db-count">${countText}</div>
          <div class="db-desc">${escapeHtml(db.desc)}</div>
        </button>`;
    }).join("");

    $("dbGrid").querySelectorAll(".db-tile").forEach(tile => {
      tile.addEventListener("click", () => {
        state.activeDb = tile.dataset.db;
        renderDbGrid();
        renderRecordList(tile.dataset.db);
      });
    });
  }

  function renderRecordList(dbId) {
    const dbMeta = Data.NCBI_DBS.find(d => d.id === dbId) || { label: dbId };
    const data = state.genbankResults[dbId];
    $("activeDbTitle").textContent = `${dbMeta.label} Records${data ? ` (showing ${data.items.length} of ${data.count.toLocaleString()})` : ""}`;
    $("activeDbQuery").textContent = data ? `Entrez query: ${data.query}` : "";

    if (!data) {
      $("recordList").innerHTML = '<div class="empty-state">Waiting for results…</div>';
      return;
    }
    if (data.error) {
      $("recordList").innerHTML = `<div class="notice error">Failed to reach NCBI ${escapeHtml(dbMeta.label)}: ${escapeHtml(data.error)}</div>`;
      return;
    }
    if (!data.items.length) {
      $("recordList").innerHTML = `<div class="empty-state">No records found in <strong>${escapeHtml(dbMeta.label)}</strong> for this keyword.</div>`;
      return;
    }

    const canBlast = dbId === "nuccore" || dbId === "protein";

    $("recordList").innerHTML = data.items.map((rec, idx) => {
      const metaBits = [];
      if (rec.organism) metaBits.push(`<span><strong>Organism:</strong> ${escapeHtml(rec.organism)}</span>`);
      if (rec.length) metaBits.push(`<span><strong>Length:</strong> ${rec.length.toLocaleString()} ${dbId === "protein" ? "aa" : "bp"}</span>`);
      if (rec.molType) metaBits.push(`<span><strong>Type:</strong> ${escapeHtml(rec.molType.toUpperCase())}</span>`);
      if (rec.rank) metaBits.push(`<span><strong>Rank:</strong> ${escapeHtml(rec.rank)}</span>`);
      if (rec.division) metaBits.push(`<span><strong>Division:</strong> ${escapeHtml(rec.division)}</span>`);
      if (rec.commonName) metaBits.push(`<span><strong>Common:</strong> ${escapeHtml(rec.commonName)}</span>`);
      if (rec.chromosome) metaBits.push(`<span><strong>Chr:</strong> ${escapeHtml(rec.chromosome)} ${escapeHtml(rec.mapLocation || "")}</span>`);
      if (rec.authors) metaBits.push(`<span>${escapeHtml(rec.authors)}</span>`);
      if (rec.status) metaBits.push(`<span><strong>Status:</strong> ${escapeHtml(rec.status)}</span>`);
      if (rec.updateDate) metaBits.push(`<span><strong>Date:</strong> ${escapeHtml(rec.updateDate)}</span>`);

      return `
        <div class="record-card">
          <div class="record-main">
            <span class="record-acc">${escapeHtml(rec.accession)}</span>
            <h4 class="record-title">${escapeHtml(rec.title)}</h4>
            <div class="record-meta">${metaBits.join("")}</div>
            ${rec.summary ? `<p class="helper-text" style="margin:6px 0 0;">${escapeHtml(rec.summary.slice(0, 260))}${rec.summary.length > 260 ? "…" : ""}</p>` : ""}
          </div>
          <div class="record-actions">
            <button class="btn btn-sm" data-view-rec="${idx}">View Full Data</button>
            ${canBlast ? `<button class="btn btn-sm btn-primary" data-blast-rec="${idx}">BLAST &rarr;</button>` : ""}
            <a class="btn btn-sm btn-ghost" href="${escapeHtml(rec.url)}" target="_blank" rel="noopener noreferrer">NCBI &nearr;</a>
          </div>
        </div>`;
    }).join("");

    $("recordList").querySelectorAll("[data-view-rec]").forEach(btn => {
      btn.addEventListener("click", () => {
        const rec = data.items[parseInt(btn.dataset.viewRec, 10)];
        openRecordModal(rec);
      });
    });

    $("recordList").querySelectorAll("[data-blast-rec]").forEach(btn => {
      btn.addEventListener("click", () => {
        const rec = data.items[parseInt(btn.dataset.blastRec, 10)];
        sendRecordToBlast(rec);
      });
    });
  }

  // ---------- Full GenBank Record Modal ----------
  function highlightGenBank(text) {
    const safe = escapeHtml(text || "");
    return safe.replace(/^(LOCUS|DEFINITION|ACCESSION|VERSION|KEYWORDS|SOURCE|ORGANISM|REFERENCE|AUTHORS|TITLE|JOURNAL|COMMENT|FEATURES|ORIGIN|CONTIG|DBLINK|PROJECT)\b/gm, '<span class="gb-key">$1</span>');
  }

  async function openRecordModal(rec) {
    state.modalRecord = rec;
    state.modalTab = "flat";
    state.modalFlatText = "";
    state.modalFastaText = "";

    const canSeq = rec.db === "nuccore" || rec.db === "protein";
    $("recordModalTitle").textContent = `${rec.accession} — ${rec.title.slice(0, 72)}`;
    $("recordModalSubtitle").textContent = `${rec.db.toUpperCase()} • ${rec.organism || ""}`;
    $("modalTabFlat").classList.add("active");
    $("modalTabFasta").classList.remove("active");
    $("modalTabFasta").style.display = canSeq ? "inline-flex" : "none";
    $("btnModalSendBlast").style.display = canSeq ? "inline-flex" : "none";
    $("modalSeqStats").textContent = "";
    $("recordModalCode").textContent = "Fetching full record from NCBI GenBank…";
    $("recordModal").classList.add("open");
    $("recordModal").setAttribute("aria-hidden", "false");

    try {
      const flat = await GenBank.fetchFullRecord(rec.db, rec.uid, rec.db === "nuccore" ? "gb" : (rec.db === "protein" ? "gp" : "xml"));
      state.modalFlatText = flat;
      if (state.modalTab === "flat") {
        $("recordModalCode").innerHTML = rec.db === "nuccore" || rec.db === "protein" ? highlightGenBank(flat) : escapeHtml(flat);
      }
      if (canSeq) {
        const fasta = await GenBank.fetchFasta(rec.db, rec.uid);
        state.modalFastaText = fasta;
        const parsed = GenBank.parseFasta(fasta)[0];
        if (parsed) {
          const stats = GenBank.computeSequenceStats(parsed.sequence, rec.db === "protein" ? "protein" : "dna");
          $("modalSeqStats").textContent = stats.isNucleotide
            ? `${stats.length.toLocaleString()} bp • GC ${stats.gcPercent}%`
            : `${stats.length.toLocaleString()} aa`;
        }
      }
    } catch (err) {
      $("recordModalCode").textContent = `Error fetching record from NCBI: ${err.message}`;
    }
  }

  function closeRecordModal() {
    $("recordModal").classList.remove("open");
    $("recordModal").setAttribute("aria-hidden", "true");
  }

  // ---------- Step 5: BLAST Workflow ----------
  function renderBlastSeqStats(entry, isProtein) {
    if (!entry) {
      $("blastSeqStatsText").textContent = "";
      $("blastCompWrap").style.display = "none";
      return;
    }
    const stats = GenBank.computeSequenceStats(entry.sequence, isProtein ? "protein" : "dna");
    $("blastSeqStatsText").textContent = stats.isNucleotide
      ? `${stats.length.toLocaleString()} bp • GC ${stats.gcPercent}% • AT ${stats.atPercent}%`
      : `${stats.length.toLocaleString()} amino acids`;
    $("blastCompWrap").style.display = "block";
    $("blastCompBar").innerHTML = stats.composition
      .map(c => `<div title="${c.label}: ${c.count} (${c.pct}%)" style="width:${c.pct}%;background:${c.color};"></div>`)
      .join("");
    $("blastCompLegend").innerHTML = stats.composition
      .map(c => `<span><i class="comp-dot" style="background:${c.color};"></i>${escapeHtml(c.label)}: ${c.pct}%</span>`)
      .join("");
    $("btnOpenNcbiWebBlast").href = BLAST.buildWebBlastUrl(isProtein ? "blastp" : "blastn", entry.sequence);
  }

  async function sendRecordToBlast(rec) {
    const isProt = rec.db === "protein";
    $("blastProgramSelect").value = isProt ? "blastp" : "blastn";
    $("blastQueryBadge").textContent = rec.accession;
    $("blastQuerySeq").value = `>Loading ${rec.accession} from NCBI GenBank…`;
    state.maxUnlockedStep = Math.max(state.maxUnlockedStep, 5);
    goToStep(5);

    try {
      const fasta = await GenBank.fetchFasta(rec.db, rec.uid);
      const parsed = GenBank.parseFasta(fasta)[0];
      if (!parsed) throw new Error("Could not parse FASTA sequence.");
      state.blastQueryEntry = parsed;
      $("blastQuerySeq").value = fasta.trim();
      renderBlastSeqStats(parsed, isProt);
      toast(`Loaded ${parsed.accession} (${parsed.length.toLocaleString()} ${isProt ? "aa" : "bp"}) for BLAST.`, "success");
    } catch (err) {
      $("blastQuerySeq").value = "";
      toast(`Could not load FASTA for BLAST: ${err.message}`, "error");
    }
  }

  async function proceedToBlastFromStep4() {
    const prefDb = (state.genbankResults.nuccore && state.genbankResults.nuccore.items.length)
      ? "nuccore"
      : (state.genbankResults.protein && state.genbankResults.protein.items.length ? "protein" : null);

    if (prefDb && !state.blastQueryEntry) {
      await sendRecordToBlast(state.genbankResults[prefDb].items[0]);
    } else {
      state.maxUnlockedStep = Math.max(state.maxUnlockedStep, 5);
      goToStep(5);
    }
  }

  async function executeBlast() {
    const rawFasta = $("blastQuerySeq").value.trim();
    if (!rawFasta) {
      toast("Load a sequence from GenBank or paste a FASTA sequence first.", "error");
      return;
    }

    // Parse query (accepts raw sequence without header too!)
    const program = $("blastProgramSelect").value;
    const isProtein = program === "blastp";
    const engine = $("blastEngineSelect").value;
    const maxHits = parseInt($("blastMaxHits").value, 10) || 15;

    let queryEntry;
    if (rawFasta.startsWith(">")) {
      queryEntry = GenBank.parseFasta(rawFasta)[0];
    } else {
      const cleaned = rawFasta.replace(/\s+/g, "").toUpperCase();
      queryEntry = {
        accession: "USER_QUERY",
        description: "User-provided query sequence",
        organism: state.selectedKeyword ? state.selectedKeyword.searchQuery : "",
        sequence: cleaned,
        length: cleaned.length
      };
    }

    if (!queryEntry || queryEntry.sequence.length < 10) {
      toast("Query sequence is too short (minimum 10 residues/bases).", "error");
      return;
    }

    state.blastQueryEntry = queryEntry;
    $("blastQueryBadge").textContent = queryEntry.accession;
    renderBlastSeqStats(queryEntry, isProtein);

    const btn = $("btnRunBlast");
    btn.disabled = true;
    $("blastProgressWrap").style.display = "block";
    $("blastProgressFill").style.width = "5%";
    $("blastProgressText").textContent = "Starting BLAST matching…";
    $("blastProgressPct").textContent = "5%";
    $("blastResultsArea").style.display = "none";
    state.expandedHitRank = null;

    try {
      let result = null;
      let corsFallbackNote = "";

      if (engine === "ncbi-auto") {
        try {
          result = await BLAST.runLiveNcbiBlast({
            queryEntry,
            program,
            database: isProtein ? "nr" : "nt",
            maxHits,
            onProgress: (p) => {
              const pct = Math.round((p.progress || 0) * 100);
              $("blastProgressText").textContent = p.status;
              $("blastProgressPct").textContent = `${pct}%`;
              $("blastProgressFill").style.width = `${pct}%`;
            }
          });
        } catch (err) {
          corsFallbackNote = `${err.message} Automatically ran our fast real-alignment engine against live GenBank sequences instead.`;
          toast("NCBI Blast.cgi blocked by browser CORS — running local alignment vs GenBank pool.", "warning");
        }
      }

      if (!result) {
        // Build real GenBank subject pool from Step 4 records (+ optional gene-related search)
        const db = isProtein ? "protein" : "nuccore";
        const poolIds = [];
        if (state.genbankResults[db] && state.genbankResults[db].items.length) {
          for (const it of state.genbankResults[db].items) {
            if (it.length <= 250000) poolIds.push(it.uid);
          }
        }
        // Also fetch extra GenBank sequences for the query keyword/genus to broaden comparisons
        $("blastProgressText").textContent = "Fetching real GenBank subject pool for alignment…";
        $("blastProgressFill").style.width = "15%";
        try {
          const searchTerm = (state.selectedKeyword && state.selectedKeyword.searchQuery.split(" ")[0]) ||
            (queryEntry.description.split(/\s+/).slice(0, 2).join(" "));
          if (searchTerm) {
            const extra = await GenBank.searchDb(db, searchTerm, 12);
            for (const id of extra.ids) {
              if (!poolIds.includes(id)) poolIds.push(id);
            }
          }
        } catch (e) { /* keep existing poolIds */ }

        const uniqueIds = poolIds.slice(0, 18);
        if (!uniqueIds.length) {
          throw new Error("No GenBank subject sequences available to compare against.");
        }

        const multiFasta = await GenBank.fetchFasta(db, uniqueIds);
        const subjectEntries = GenBank.parseFasta(multiFasta).filter(s => s.sequence.length >= 20);
        // Ensure query is present so user can verify self-match 100% identity!
        if (!subjectEntries.some(s => s.accession === queryEntry.accession)) {
          subjectEntries.unshift(queryEntry);
        }

        result = await BLAST.runLocalBlast({
          queryEntry,
          subjectEntries,
          program,
          maxHits,
          onProgress: (p) => {
            const pct = Math.round(20 + (p.progress || 0) * 78);
            $("blastProgressText").textContent = p.status;
            $("blastProgressPct").textContent = `${pct}%`;
            $("blastProgressFill").style.width = `${pct}%`;
          }
        });
        if (corsFallbackNote) result.fallbackNote = corsFallbackNote;
      }

      state.blastResult = result;
      state.blastSort = { col: "rank", asc: true };
      renderBlastResults();
      $("blastProgressFill").style.width = "100%";
      $("blastProgressPct").textContent = "100%";
      $("blastProgressText").textContent = `Done — ${result.hits.length} match(es) ranked.`;
      toast(`BLAST completed: ${result.hits.length} match(es) found!`, "success");
    } catch (err) {
      toast(`BLAST error: ${err.message}`, "error");
      $("blastProgressText").textContent = err.message;
    } finally {
      btn.disabled = false;
      setTimeout(() => { $("blastProgressWrap").style.display = "none"; }, 1200);
    }
  }

  function renderAlignmentBlock(hit) {
    const lineLen = 60;
    const lines = [];
    let qPos = hit.qStart;
    let sPos = hit.sStart;

    for (let i = 0; i < hit.qSeq.length; i += lineLen) {
      const qChunk = hit.qSeq.slice(i, i + lineLen);
      const mChunk = hit.midline.slice(i, i + lineLen);
      const sChunk = hit.sSeq.slice(i, i + lineLen);

      const qConsumed = (qChunk.match(/[A-Za-z]/g) || []).length;
      const sConsumed = (sChunk.match(/[A-Za-z]/g) || []).length;
      const qEndChunk = qPos + Math.max(0, qConsumed - 1);
      const sEndChunk = sPos + Math.max(0, sConsumed - 1);

      let coloredMid = "";
      for (let k = 0; k < mChunk.length; k++) {
        const mc = mChunk[k];
        if (mc === "|") coloredMid += '<span class="aln-match">|</span>';
        else if (mc === "+") coloredMid += '<span class="aln-match">+</span>';
        else if (qChunk[k] === "-" || sChunk[k] === "-") coloredMid += '<span class="aln-gap"> </span>';
        else coloredMid += '<span class="aln-mismatch">.</span>';
      }

      const qLbl = String(qPos).padEnd(5, " ");
      const sLbl = String(sPos).padEnd(5, " ");
      lines.push(`<span class="aln-coord">Query  ${qLbl}</span> ${escapeHtml(qChunk)} <span class="aln-coord">${qEndChunk}</span>`);
      lines.push(`             ${coloredMid}`);
      lines.push(`<span class="aln-coord">Sbjct  ${sLbl}</span> ${escapeHtml(sChunk)} <span class="aln-coord">${sEndChunk}</span>`);
      lines.push("");

      qPos += qConsumed;
      sPos += sConsumed;
    }

    const header = `Score = ${hit.maxScore} bits (${hit.rawScore})   Expect = ${hit.eValueText}\nIdentities = ${hit.identities}/${hit.alignLen} (${hit.identityPct}%)   Gaps = ${hit.gaps}/${hit.alignLen}\n\n`;
    return header + lines.join("\n");
  }

  function renderBlastResults() {
    const res = state.blastResult;
    if (!res) return;
    $("blastResultsArea").style.display = "block";

    const isLive = res.mode === "ncbi-live";
    $("blastModeNotice").innerHTML = `
      <div class="notice ${isLive ? "success" : "info"}">
        <div>
          <strong>Engine: ${escapeHtml(res.modeLabel)}</strong><br/>
          ${res.fallbackNote ? `<em>${escapeHtml(res.fallbackNote)}</em><br/>` : ""}
          ${res.trimmed ? `Note: Query was trimmed to the first ${res.alignedWindowLength.toLocaleString()} residues for fast in-browser alignment. Click <strong>Open on Official NCBI BLAST</strong> above for whole-length server search.` : `Compared <strong>${escapeHtml(res.queryAccession)}</strong> (${res.queryLength.toLocaleString()} chars) against ${res.searchedCount} real GenBank sequence(s).`}
        </div>
      </div>`;

    $("blastSummaryMeta").textContent = `${res.program.toUpperCase()} • ${res.hits.length} hit(s)`;

    // Graphic distribution bars
    const qLen = Math.max(1, res.alignedWindowLength || res.queryLength);
    $("blastGraphic").innerHTML = `
      <div class="blast-ruler">
        <span>1</span>
        <span>${Math.round(qLen * 0.25)}</span>
        <span>${Math.round(qLen * 0.5)}</span>
        <span>${Math.round(qLen * 0.75)}</span>
        <span>${qLen}</span>
      </div>
      ${res.hits.slice(0, 12).map((h) => {
        const left = ((Math.min(h.qStart, h.qEnd) - 1) / qLen) * 100;
        const width = Math.max(2, ((Math.abs(h.qEnd - h.qStart) + 1) / qLen) * 100);
        const col = BLAST.getScoreColor(h.maxScore).color;
        return `<div class="blast-track" data-bar-rank="${h.rank}" title="${escapeHtml(h.accession)}: Score ${h.maxScore}, Identity ${h.identityPct}% (${h.qStart}–${h.qEnd})">
          <div class="blast-bar" style="left:${left.toFixed(1)}%;width:${Math.min(100 - left, width).toFixed(1)}%;background:${col};"></div>
        </div>`;
      }).join("") || '<div class="helper-text">No significant matches to display.</div>'}
    `;

    $("blastGraphic").querySelectorAll("[data-bar-rank]").forEach(track => {
      track.addEventListener("click", () => {
        const rank = parseInt(track.dataset.barRank, 10);
        state.expandedHitRank = state.expandedHitRank === rank ? null : rank;
        renderBlastTable();
      });
    });

    renderBlastTable();
  }

  function renderBlastTable() {
    const res = state.blastResult;
    if (!res) return;

    const sorted = [...res.hits].sort((a, b) => {
      const col = state.blastSort.col;
      const av = a[col];
      const bv = b[col];
      const cmp = typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av).localeCompare(String(bv));
      return state.blastSort.asc ? cmp : -cmp;
    });

    if (!sorted.length) {
      $("blastHitsBody").innerHTML = '<tr><td colspan="8" class="empty-state">No alignments scored above threshold. Try another sequence or Open on Official NCBI BLAST.</td></tr>';
      return;
    }

    const rows = [];
    sorted.forEach((h) => {
      const isExp = state.expandedHitRank === h.rank;
      const scoreBadge = BLAST.getScoreColor(h.maxScore);
      rows.push(`
        <tr class="hit-row ${isExp ? "expanded" : ""}" data-hit-rank="${h.rank}">
          <td><strong>${h.rank}</strong></td>
          <td class="mono"><a href="${escapeHtml(h.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();">${escapeHtml(h.accession)}</a>${h.isSelf ? ' <span class="verified-badge">QUERY</span>' : ""}</td>
          <td>
            <div style="font-weight:600;line-height:1.3;">${escapeHtml(h.description.slice(0, 120))}${h.description.length > 120 ? "…" : ""}</div>
            <div class="helper-text">${escapeHtml(h.organism)}</div>
          </td>
          <td><span class="cat-badge" style="color:#fff;background:${scoreBadge.color};">${h.maxScore}</span></td>
          <td>${h.queryCoverPct}%</td>
          <td class="mono">${escapeHtml(h.eValueText)}</td>
          <td><strong>${h.identityPct}%</strong></td>
          <td>${h.subjectLength.toLocaleString()}</td>
        </tr>
      `);
      if (isExp) {
        rows.push(`
          <tr class="align-drawer">
            <td colspan="8">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
                <span style="font-weight:700;color:#5eead4;">Pairwise Alignment: ${escapeHtml(res.queryAccession)} vs ${escapeHtml(h.accession)}</span>
                <a class="btn btn-sm" style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.2);color:#fff;" href="${escapeHtml(h.url)}" target="_blank" rel="noopener noreferrer">Open on NCBI &nearr;</a>
              </div>
              <pre class="align-pre">${renderAlignmentBlock(h)}</pre>
            </td>
          </tr>
        `);
      }
    });

    $("blastHitsBody").innerHTML = rows.join("");
    $("blastHitsBody").querySelectorAll(".hit-row").forEach(tr => {
      tr.addEventListener("click", () => {
        const rank = parseInt(tr.dataset.hitRank, 10);
        state.expandedHitRank = state.expandedHitRank === rank ? null : rank;
        renderBlastTable();
      });
    });
  }

  // ---------- Wire Events ----------
  function initEvents() {
    // Theme toggle
    $("btnThemeToggle").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") || "light";
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("bioscan_theme", next);
      updateThemeIcon(next);
    });

    // Settings modal
    $("btnOpenSettings").addEventListener("click", () => {
      $("settingsModal").classList.add("open");
      $("settingsModal").setAttribute("aria-hidden", "false");
    });
    $("btnCloseSettings").addEventListener("click", () => $("settingsModal").classList.remove("open"));
    $("btnSaveSettings").addEventListener("click", () => {
      const key = $("ncbiApiKeyInput").value.trim();
      localStorage.setItem("bioscan_ncbi_key", key);
      GenBank.setApiKey(key);
      $("settingsModal").classList.remove("open");
      toast(key ? "NCBI API key saved (10 req/s enabled)." : "Using default public NCBI rate limit (3 req/s).", "success");
    });
    $("btnClearApiKey").addEventListener("click", () => {
      $("ncbiApiKeyInput").value = "";
      localStorage.removeItem("bioscan_ncbi_key");
      GenBank.setApiKey("");
      toast("API key cleared.", "success");
    });

    // Stepper & goto buttons
    document.querySelectorAll(".step-btn").forEach(btn => {
      btn.addEventListener("click", () => goToStep(parseInt(btn.dataset.step, 10)));
    });
    document.querySelectorAll("[data-goto]").forEach(btn => {
      btn.addEventListener("click", () => goToStep(parseInt(btn.dataset.goto, 10)));
    });

    // Input mode tabs
    $("tabInputText").addEventListener("click", () => setInputMode("text"));
    $("tabInputImage").addEventListener("click", () => setInputMode("image"));

    // Samples
    document.querySelectorAll("[data-sample]").forEach(btn => {
      btn.addEventListener("click", () => {
        const s = Data.SAMPLES[btn.dataset.sample];
        if (s) {
          setInputMode("text");
          $("inputText").value = s.text;
          toast(`Loaded sample: ${s.title}`, "success");
        }
      });
    });
    $("btnClearInput").addEventListener("click", () => {
      $("inputText").value = "";
      $("ocrResultText").value = "";
      $("ocrPreviewWrap").style.display = "none";
      $("ocrProgressWrap").style.display = "none";
    });

    // Sample generated herbarium image
    $("btnSampleImage").addEventListener("click", () => {
      const dataUrl = OCR.createSampleSpecimenImage();
      runOcrOnImage(dataUrl);
    });

    // Dropzone & file input
    const dz = $("dropzone");
    dz.addEventListener("click", () => $("imageFileInput").click());
    $("imageFileInput").addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) runOcrOnImage(e.target.files[0]);
    });
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.type.startsWith("image/")) runOcrOnImage(file);
    });
    // Paste image shortcut
    document.addEventListener("paste", (e) => {
      if (state.currentStep !== 1) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const it of items) {
        if (it.type.startsWith("image/")) {
          setInputMode("image");
          runOcrOnImage(it.getAsFile());
          break;
        }
      }
    });

    // Step 1 -> 2
    $("btnProcessInput").addEventListener("click", processInput);

    // Step 3 actions
    $("btnAddCustomKeyword").addEventListener("click", addCustomKeyword);
    $("customKeywordInput").addEventListener("keydown", (e) => { if (e.key === "Enter") addCustomKeyword(); });
    $("btnVerifyTaxonomy").addEventListener("click", verifyKeywords);
    $("btnSearchGenBank").addEventListener("click", runGenBankSearch);

    // Step 4 actions
    $("btnExportGenBankJson").addEventListener("click", () => {
      const term = (state.selectedKeyword?.searchQuery || "genbank").replace(/[^a-z0-9]+/gi, "_");
      downloadFile(`${term}_genbank_all.json`, JSON.stringify({
        keyword: state.selectedKeyword,
        exportedAt: new Date().toISOString(),
        databases: state.genbankResults
      }, null, 2), "application/json");
      toast("Exported GenBank dataset as JSON.", "success");
    });
    $("btnProceedToBlast").addEventListener("click", proceedToBlastFromStep4);

    // Record Modal
    $("btnCloseRecordModal").addEventListener("click", closeRecordModal);
    $("btnModalCloseFooter").addEventListener("click", closeRecordModal);
    $("recordModal").addEventListener("click", (e) => { if (e.target === $("recordModal")) closeRecordModal(); });
    $("settingsModal").addEventListener("click", (e) => { if (e.target === $("settingsModal")) $("settingsModal").classList.remove("open"); });

    $("modalTabFlat").addEventListener("click", () => {
      state.modalTab = "flat";
      $("modalTabFlat").classList.add("active");
      $("modalTabFasta").classList.remove("active");
      const rec = state.modalRecord;
      $("recordModalCode").innerHTML = rec && (rec.db === "nuccore" || rec.db === "protein")
        ? highlightGenBank(state.modalFlatText)
        : escapeHtml(state.modalFlatText || "Not available.");
    });
    $("modalTabFasta").addEventListener("click", () => {
      state.modalTab = "fasta";
      $("modalTabFasta").classList.add("active");
      $("modalTabFlat").classList.remove("active");
      $("recordModalCode").textContent = state.modalFastaText || "FASTA not available for this database.";
    });
    $("btnModalCopy").addEventListener("click", () => {
      const txt = state.modalTab === "fasta" ? state.modalFastaText : state.modalFlatText;
      copyText(txt, state.modalTab === "fasta" ? "FASTA" : "GenBank record");
    });
    $("btnModalDownload").addEventListener("click", () => {
      if (!state.modalRecord) return;
      const ext = state.modalTab === "fasta" ? "fasta" : (state.modalRecord.db === "nuccore" ? "gb" : (state.modalRecord.db === "protein" ? "gp" : "xml"));
      const txt = state.modalTab === "fasta" ? state.modalFastaText : state.modalFlatText;
      downloadFile(`${state.modalRecord.accession}.${ext}`, txt);
      toast(`Downloaded ${state.modalRecord.accession}.${ext}`, "success");
    });
    $("btnModalSendBlast").addEventListener("click", () => {
      const rec = state.modalRecord;
      closeRecordModal();
      if (rec) sendRecordToBlast(rec);
    });

    // Step 5 BLAST actions
    $("btnRunBlast").addEventListener("click", executeBlast);
    $("btnCopyQueryFasta").addEventListener("click", () => copyText($("blastQuerySeq").value, "Query FASTA"));
    $("btnExportBlastCsv").addEventListener("click", () => {
      if (!state.blastResult || !state.blastResult.hits.length) return;
      const header = ["Rank", "Accession", "Organism", "Description", "BitScore", "QueryCoverPct", "EValue", "IdentityPct", "Gaps", "SubjectLength"];
      const lines = [header.join(",")].concat(
        state.blastResult.hits.map(h => [
          h.rank,
          `"${h.accession}"`,
          `"${(h.organism || "").replace(/"/g, '""')}"`,
          `"${(h.description || "").replace(/"/g, '""')}"`,
          h.maxScore,
          h.queryCoverPct,
          h.eValueText,
          h.identityPct,
          h.gaps,
          h.subjectLength
        ].join(","))
      );
      downloadFile("blast_matches.csv", lines.join("\n"), "text/csv");
      toast("Exported BLAST hits as CSV.", "success");
    });
    document.querySelectorAll("thead th[data-sort]").forEach(th => {
      th.addEventListener("click", () => {
        const col = th.dataset.sort;
        if (state.blastSort.col === col) state.blastSort.asc = !state.blastSort.asc;
        else state.blastSort = { col, asc: col === "rank" || col === "eValue" || col === "accession" };
        renderBlastTable();
      });
    });

    $("btnStartOver").addEventListener("click", () => goToStep(1));
  }

  // ---------- Boot ----------
  initTheme();
  initSettings();
  initEvents();
})();
