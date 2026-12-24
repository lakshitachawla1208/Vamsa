/* ==========================================================================
   BioScan & BLAST Studio — NCBI GenBank / Entrez E-Utilities Client
   Native browser CORS support (eutils.ncbi.nlm.nih.gov).
   Includes rate limiter, taxonomy verification, multi-DB search, summary
   fetcher, full GenBank flat-file (.gb) & FASTA fetcher, and sequence stats.
   ========================================================================== */
window.BioQuery = window.BioQuery || {};

window.BioQuery.GenBank = (function () {
  const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
  let apiKey = "";
  let lastRequestAt = 0;

  function setApiKey(key) {
    apiKey = (key || "").trim();
  }

  function getApiKey() {
    return apiKey;
  }

  function getMinIntervalMs() {
    return apiKey ? 130 : 380; // Polite NCBI rate limits (<=3 req/s without key)
  }

  async function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  async function eutilsFetch(endpoint, params, asText) {
    const now = Date.now();
    const wait = getMinIntervalMs() - (now - lastRequestAt);
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    const url = new URL(`${EUTILS}/${endpoint}`);
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
    url.searchParams.set("tool", "BioScanBlastStudio");
    url.searchParams.set("email", "bioscan-user@example.org");
    if (apiKey) url.searchParams.set("api_key", apiKey);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 16000);
    try {
      const resp = await fetch(url.toString(), { signal: ctrl.signal });
      if (!resp.ok) throw new Error(`NCBI HTTP ${resp.status}`);
      return asText ? await resp.text() : await resp.json();
    } finally {
      clearTimeout(timer);
    }
  }

  // Build smart Entrez search term for a keyword
  function buildQuery(term, db) {
    const clean = (term || "").trim();
    if (!clean) return "";
    if (db === "taxonomy") {
      return `"${clean}"[Scientific Name] OR "${clean}"[All Names]`;
    }
    // Check if binomial-looking (2+ words)
    if (/^[A-Z][a-z]+\s+[a-z]+/.test(clean) && (db === "nuccore" || db === "protein" || db === "biosample" || db === "bioproject" || db === "assembly")) {
      return `"${clean}"[Organism] OR "${clean}"[All Fields]`;
    }
    return `"${clean}"[All Fields]`;
  }

  async function searchDb(db, term, retmax) {
    const q = buildQuery(term, db);
    const json = await eutilsFetch("esearch.fcgi", {
      db,
      term: q,
      retmode: "json",
      retmax: retmax || 10,
      sort: db === "nuccore" || db === "protein" ? "relevance" : ""
    }, false);
    const res = json && json.esearchresult ? json.esearchresult : {};
    return {
      db,
      query: q,
      count: parseInt(res.count || "0", 10) || 0,
      ids: Array.isArray(res.idlist) ? res.idlist : []
    };
  }

  async function getSummaries(db, ids) {
    if (!ids || !ids.length) return [];
    const json = await eutilsFetch("esummary.fcgi", {
      db,
      id: ids.join(","),
      retmode: "json"
    }, false);
    const result = json && json.result ? json.result : {};
    const uids = Array.isArray(result.uids) ? result.uids : ids;
    return uids.map(uid => normalizeSummary(db, uid, result[uid] || {}));
  }

  function normalizeSummary(db, uid, raw) {
    if (db === "nuccore" || db === "protein") {
      return {
        db,
        uid,
        accession: raw.accessionversion || raw.caption || uid,
        title: raw.title || "Untitled sequence",
        organism: raw.organism || "Unknown organism",
        taxId: raw.taxid || null,
        length: raw.slen || 0,
        molType: raw.moltype || (db === "protein" ? "aa" : "dna"),
        topology: raw.topology || "",
        updateDate: raw.updatedate || raw.createdate || "",
        sourceDb: raw.sourcedb || "",
        bioproject: raw.projectid || "",
        comment: raw.subtype ? `${raw.subtype}: ${raw.subname || ""}` : "",
        url: `https://www.ncbi.nlm.nih.gov/${db}/${encodeURIComponent(raw.accessionversion || uid)}`
      };
    }
    if (db === "taxonomy") {
      return {
        db,
        uid,
        accession: `txid${uid}`,
        title: raw.scientificname || raw.commonname || `TaxID ${uid}`,
        organism: raw.scientificname || "",
        commonName: raw.commonname || "",
        rank: raw.rank || "",
        division: raw.division || "",
        taxId: uid,
        url: `https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=${uid}`
      };
    }
    if (db === "gene") {
      return {
        db,
        uid,
        accession: `GeneID:${uid}`,
        title: raw.description || raw.name || `Gene ${uid}`,
        symbol: raw.name || "",
        organism: (raw.organism && raw.organism.scientificname) || raw.organism || "",
        taxId: (raw.organism && raw.organism.taxid) || null,
        chromosome: raw.chromosome || "",
        mapLocation: raw.maplocation || "",
        summary: raw.summary || "",
        url: `https://www.ncbi.nlm.nih.gov/gene/${uid}`
      };
    }
    if (db === "pubmed") {
      const authors = Array.isArray(raw.authors) ? raw.authors.slice(0, 3).map(a => a.name).join(", ") : "";
      return {
        db,
        uid,
        accession: `PMID:${uid}`,
        title: raw.title || `PubMed ${uid}`,
        organism: raw.source || "",
        authors: authors + (Array.isArray(raw.authors) && raw.authors.length > 3 ? " et al." : ""),
        updateDate: raw.pubdate || "",
        url: `https://pubmed.ncbi.nlm.nih.gov/${uid}/`
      };
    }
    if (db === "assembly") {
      return {
        db,
        uid,
        accession: raw.assemblyaccession || uid,
        title: raw.assemblyname || raw.speciesname || `Assembly ${uid}`,
        organism: raw.speciesname || raw.organism || "",
        taxId: raw.taxid || null,
        status: raw.assemblystatus || "",
        coverage: raw.coverage || "",
        updateDate: raw.lastupdatedate || "",
        url: `https://www.ncbi.nlm.nih.gov/assembly/${uid}`
      };
    }
    if (db === "bioproject") {
      return {
        db,
        uid,
        accession: raw.project_acc || `PRJ:${uid}`,
        title: raw.project_title || raw.project_description || `BioProject ${uid}`,
        organism: raw.organism_name || "",
        taxId: raw.taxid || null,
        updateDate: raw.registration_date || "",
        summary: raw.project_description || "",
        url: `https://www.ncbi.nlm.nih.gov/bioproject/${uid}`
      };
    }
    if (db === "biosample") {
      return {
        db,
        uid,
        accession: raw.accession || uid,
        title: raw.title || `BioSample ${uid}`,
        organism: raw.organism || "",
        taxId: raw.taxonomy || null,
        updateDate: raw.modificationdate || raw.publicationdate || "",
        url: `https://www.ncbi.nlm.nih.gov/biosample/${uid}`
      };
    }
    return {
      db,
      uid,
      accession: raw.accessionversion || uid,
      title: raw.title || raw.name || `${db} record ${uid}`,
      organism: raw.organism || "",
      url: `https://www.ncbi.nlm.nih.gov/${db}/${uid}`
    };
  }

  // Search ALL GenBank / NCBI databases sequentially (rate-limited safely) with live progress callback
  async function searchAllDatabases(term, dbs, onProgress) {
    const results = {};
    for (let i = 0; i < dbs.length; i++) {
      const dbMeta = dbs[i];
      if (onProgress) {
        onProgress({ db: dbMeta.id, label: dbMeta.label, index: i, total: dbs.length, status: "searching" });
      }
      try {
        const sr = await searchDb(dbMeta.id, term, dbMeta.id === "nuccore" || dbMeta.id === "protein" ? 12 : 8);
        let items = [];
        if (sr.ids.length) {
          items = await getSummaries(dbMeta.id, sr.ids);
        }
        results[dbMeta.id] = {
          db: dbMeta.id,
          label: dbMeta.label,
          query: sr.query,
          count: sr.count,
          items,
          error: null
        };
      } catch (err) {
        results[dbMeta.id] = {
          db: dbMeta.id,
          label: dbMeta.label,
          query: buildQuery(term, dbMeta.id),
          count: 0,
          items: [],
          error: err.message || "Request failed"
        };
      }
      if (onProgress) {
        onProgress({ db: dbMeta.id, label: dbMeta.label, index: i + 1, total: dbs.length, status: "done", data: results[dbMeta.id] });
      }
    }
    return results;
  }

  // Fetch full GenBank flat file (.gb/.gp) or readable text for any record
  async function fetchFullRecord(db, id, rettype) {
    const rt = rettype || (db === "protein" ? "gp" : (db === "nuccore" ? "gb" : "xml"));
    return await eutilsFetch("efetch.fcgi", {
      db,
      id,
      rettype: rt,
      retmode: "text"
    }, true);
  }

  // Fetch FASTA sequence(s) for one or more UIDs/accessions
  async function fetchFasta(db, ids) {
    const idList = Array.isArray(ids) ? ids.join(",") : String(ids);
    return await eutilsFetch("efetch.fcgi", {
      db: db || "nuccore",
      id: idList,
      rettype: "fasta",
      retmode: "text"
    }, true);
  }

  // Parse multi-FASTA text into structured array
  function parseFasta(fastaText) {
    const entries = [];
    const blocks = (fastaText || "").split(/^>/m).filter(b => b.trim());
    for (const block of blocks) {
      const nl = block.indexOf("\n");
      if (nl === -1) continue;
      const header = block.slice(0, nl).trim();
      const seq = block.slice(nl + 1).replace(/\s+/g, "").toUpperCase();
      if (!seq) continue;
      const spaceIdx = header.indexOf(" ");
      const accession = spaceIdx > -1 ? header.slice(0, spaceIdx) : header;
      const description = spaceIdx > -1 ? header.slice(spaceIdx + 1).trim() : header;
      const orgMatch = description.match(/\[([^\]]+)\]\s*$/);
      entries.push({
        header,
        accession,
        description,
        organism: orgMatch ? orgMatch[1] : "",
        sequence: seq,
        length: seq.length
      });
    }
    return entries;
  }

  // Compute DNA/RNA or Protein sequence stats
  function computeSequenceStats(sequence, molType) {
    const seq = (sequence || "").toUpperCase().replace(/[^A-Z]/g, "");
    const len = seq.length || 1;
    const counts = {};
    for (const ch of seq) counts[ch] = (counts[ch] || 0) + 1;

    const isNucl = molType !== "protein" && molType !== "aa" &&
      (((counts.A || 0) + (counts.T || 0) + (counts.G || 0) + (counts.C || 0) + (counts.U || 0) + (counts.N || 0)) / len > 0.85);

    if (isNucl) {
      const gc = (((counts.G || 0) + (counts.C || 0)) / len) * 100;
      const at = (((counts.A || 0) + (counts.T || 0) + (counts.U || 0)) / len) * 100;
      return {
        isNucleotide: true,
        length: seq.length,
        gcPercent: gc.toFixed(1),
        atPercent: at.toFixed(1),
        composition: [
          { label: "A", count: counts.A || 0, pct: (((counts.A || 0) / len) * 100).toFixed(1), color: "#16a34a" },
          { label: "T/U", count: (counts.T || 0) + (counts.U || 0), pct: ((((counts.T || 0) + (counts.U || 0)) / len) * 100).toFixed(1), color: "#dc2626" },
          { label: "G", count: counts.G || 0, pct: (((counts.G || 0) / len) * 100).toFixed(1), color: "#d97706" },
          { label: "C", count: counts.C || 0, pct: (((counts.C || 0) / len) * 100).toFixed(1), color: "#2563eb" }
        ]
      };
    }

    // Top 5 amino acids
    const topAa = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([aa, c], idx) => ({
        label: aa,
        count: c,
        pct: ((c / len) * 100).toFixed(1),
        color: ["#0284c7", "#7c3aed", "#0d9488", "#ea580c", "#be185d", "#475569"][idx % 6]
      }));

    return {
      isNucleotide: false,
      length: seq.length,
      gcPercent: null,
      atPercent: null,
      composition: topAa
    };
  }

  // Verify candidate keywords against NCBI Taxonomy (updates verified/taxId/lineage)
  async function verifyKeywordsWithTaxonomy(keywords, onProgress) {
    const updated = [];
    const maxCheck = Math.min(keywords.length, 10);
    for (let i = 0; i < maxCheck; i++) {
      const kw = keywords[i];
      if (kw.category === "gene") {
        updated.push(kw);
        continue;
      }
      if (onProgress) onProgress({ index: i + 1, total: maxCheck, term: kw.searchQuery });
      try {
        const sr = await searchDb("taxonomy", kw.searchQuery, 1);
        if (sr.count > 0 && sr.ids[0]) {
          const [tax] = await getSummaries("taxonomy", [sr.ids[0]]);
          if (tax) {
            kw.verified = true;
            kw.taxId = tax.uid;
            kw.division = tax.division || "";
            kw.rank = tax.rank || "";
            kw.scientificVerified = tax.organism || kw.searchQuery;
            // Refine category from NCBI division if helpful
            const div = (tax.division || "").toLowerCase();
            if (kw.searchQuery.toLowerCase().includes("homo sapiens")) kw.category = "human";
            else if (div.includes("plant") || div.includes("viridiplantae")) kw.category = "plant";
            else if (div.includes("bacteria") || div.includes("virus") || div.includes("phage")) kw.category = "microbe";
            else if (div.includes("fungi")) kw.category = "fungi";
            else if (div.includes("mammal") || div.includes("vertebrate") || div.includes("invertebrate") || div.includes("rodent") || div.includes("primate")) {
              if (kw.category !== "human") kw.category = "animal";
            }
          }
        }
      } catch (e) {
        // Ignore individual network failures during batch verification
      }
      updated.push(kw);
    }
    return updated;
  }

  return {
    setApiKey,
    getApiKey,
    searchDb,
    getSummaries,
    searchAllDatabases,
    fetchFullRecord,
    fetchFasta,
    parseFasta,
    computeSequenceStats,
    verifyKeywordsWithTaxonomy
  };
})();
