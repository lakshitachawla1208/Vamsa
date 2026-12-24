/* ==========================================================================
   BioScan & BLAST Studio — Dual-Mode BLAST Engine
   1. Live NCBI BLAST Common URL API (blast.ncbi.nlm.nih.gov/Blast.cgi)
   2. Built-in Real In-Browser BLAST Engine (k-mer seeded banded Smith-Waterman
      local alignment against real fetched GenBank sequences) used whenever
      chosen or when browser CORS blocks Blast.cgi.
   ========================================================================== */
window.BioQuery = window.BioQuery || {};

window.BioQuery.BLAST = (function () {
  const NCBI_BLAST_URL = "https://blast.ncbi.nlm.nih.gov/Blast.cgi";

  // Simplified amino acid similarity groups for conservative '+' marking & scoring
  const AA_GROUPS = [
    new Set(["I", "L", "V", "M"]),
    new Set(["F", "Y", "W"]),
    new Set(["K", "R", "H"]),
    new Set(["D", "E"]),
    new Set(["N", "Q"]),
    new Set(["S", "T"]),
    new Set(["A", "G", "P"])
  ];

  function scorePair(a, b, isProtein) {
    if (a === b) return isProtein ? 4 : 2;
    if (a === "N" || b === "N" || a === "X" || b === "X") return 0;
    if (isProtein) {
      for (const grp of AA_GROUPS) {
        if (grp.has(a) && grp.has(b)) return 1;
      }
      return -2;
    }
    return -3;
  }

  function isConservative(a, b, isProtein) {
    if (!isProtein || a === b) return false;
    for (const grp of AA_GROUPS) {
      if (grp.has(a) && grp.has(b)) return true;
    }
    return false;
  }

  // Build k-mer index for a sequence to locate the best seed diagonal quickly
  function findBestSeedOffset(query, subject, k) {
    const qMap = new Map();
    const step = query.length > 900 ? 2 : 1;
    for (let i = 0; i <= query.length - k; i += step) {
      const kmer = query.slice(i, i + k);
      if (kmer.includes("N") || kmer.includes("X")) continue;
      if (!qMap.has(kmer)) qMap.set(kmer, []);
      if (qMap.get(kmer).length < 4) qMap.get(kmer).push(i);
    }

    const diagCounts = new Map();
    let bestDiag = 0;
    let bestHits = 0;
    let sampleQ = 0;
    let sampleS = 0;

    for (let j = 0; j <= subject.length - k; j++) {
      const kmer = subject.slice(j, j + k);
      const qPositions = qMap.get(kmer);
      if (!qPositions) continue;
      for (const i of qPositions) {
        const d = j - i;
        const bin = Math.round(d / 8) * 8;
        const c = (diagCounts.get(bin) || 0) + 1;
        diagCounts.set(bin, c);
        if (c > bestHits) {
          bestHits = c;
          bestDiag = d;
          sampleQ = i;
          sampleS = j;
        }
      }
    }
    return { bestDiag, bestHits, sampleQ, sampleS };
  }

  // Banded Smith-Waterman local alignment around the best seed window
  function localAlign(queryRaw, subjectRaw, isProtein, kmerSize) {
    const query = queryRaw.toUpperCase().replace(/[^A-Z]/g, "");
    const subject = subjectRaw.toUpperCase().replace(/[^A-Z]/g, "");
    if (!query || !subject) return null;

    const k = kmerSize || (isProtein ? 3 : 8);
    const seed = findBestSeedOffset(query, subject, k);

    // Slice focused windows around the best seed diagonal so alignment stays fast & sharp
    const maxWin = 1050;
    let qStartOff = 0;
    let sStartOff = 0;
    let qSub = query;
    let sSub = subject;

    if (query.length > maxWin || subject.length > maxWin) {
      if (seed.bestHits > 0) {
        qStartOff = Math.max(0, Math.min(query.length - maxWin, seed.sampleQ - Math.floor(maxWin / 2)));
        sStartOff = Math.max(0, Math.min(subject.length - maxWin, seed.sampleS - Math.floor(maxWin / 2)));
      } else {
        qStartOff = 0;
        sStartOff = 0;
      }
      qSub = query.slice(qStartOff, qStartOff + maxWin);
      sSub = subject.slice(sStartOff, sStartOff + maxWin);
    }

    const m = qSub.length;
    const n = sSub.length;
    const gapPenalty = isProtein ? -5 : -4;

    // Int32 flat matrices for speed
    const H = new Int32Array((m + 1) * (n + 1));
    const trace = new Uint8Array((m + 1) * (n + 1)); // 0=stop, 1=diag, 2=up(gap in s), 3=left(gap in q)

    let maxScore = 0;
    let maxI = 0;
    let maxJ = 0;
    const stride = n + 1;

    for (let i = 1; i <= m; i++) {
      const qi = qSub.charCodeAt(i - 1);
      const qChar = qSub[i - 1];
      const rowOffset = i * stride;
      const prevRowOffset = (i - 1) * stride;
      for (let j = 1; j <= n; j++) {
        const sChar = sSub[j - 1];
        const diagScore = H[prevRowOffset + j - 1] + (qi === sSub.charCodeAt(j - 1) ? (isProtein ? 4 : 2) : scorePair(qChar, sChar, isProtein));
        const upScore = H[prevRowOffset + j] + gapPenalty;
        const leftScore = H[rowOffset + j - 1] + gapPenalty;

        let best = 0;
        let dir = 0;
        if (diagScore > best) { best = diagScore; dir = 1; }
        if (upScore > best) { best = upScore; dir = 2; }
        if (leftScore > best) { best = leftScore; dir = 3; }

        H[rowOffset + j] = best;
        trace[rowOffset + j] = dir;

        if (best > maxScore) {
          maxScore = best;
          maxI = i;
          maxJ = j;
        }
      }
    }

    // Traceback
    let i = maxI;
    let j = maxJ;
    const qArr = [];
    const sArr = [];
    const midArr = [];
    let identities = 0;
    let positives = 0;
    let gaps = 0;

    while (i > 0 && j > 0) {
      const idx = i * stride + j;
      const dir = trace[idx];
      if (dir === 0 || H[idx] === 0) break;
      if (dir === 1) {
        const qc = qSub[i - 1];
        const sc = sSub[j - 1];
        qArr.push(qc);
        sArr.push(sc);
        if (qc === sc) {
          midArr.push("|");
          identities++;
          positives++;
        } else if (isConservative(qc, sc, isProtein)) {
          midArr.push("+");
          positives++;
        } else {
          midArr.push(" ");
        }
        i--;
        j--;
      } else if (dir === 2) {
        qArr.push(qSub[i - 1]);
        sArr.push("-");
        midArr.push(" ");
        gaps++;
        i--;
      } else {
        qArr.push("-");
        sArr.push(sSub[j - 1]);
        midArr.push(" ");
        gaps++;
        j--;
      }
    }

    qArr.reverse();
    sArr.reverse();
    midArr.reverse();

    const alignLen = qArr.length || 1;
    const identityPct = (identities / alignLen) * 100;
    const queryCovered = maxI - i;
    const queryCoverPct = Math.min(100, (queryCovered / Math.max(1, query.length)) * 100);

    // Karlin-Altschul-style bit-score & E-value approximation for transparent ranking
    const lambda = isProtein ? 0.267 : 0.625;
    const K = isProtein ? 0.041 : 0.41;
    const bitScore = Math.max(0, (lambda * maxScore - Math.log(K)) / Math.LN2);
    const searchSpace = Math.max(1000, query.length * subject.length);
    const eValue = Math.max(0, K * searchSpace * Math.exp(-lambda * maxScore));

    return {
      rawScore: maxScore,
      bitScore: Number(bitScore.toFixed(1)),
      eValue,
      identities,
      positives,
      alignLen,
      gaps,
      identityPct: Number(identityPct.toFixed(1)),
      queryCoverPct: Number(queryCoverPct.toFixed(1)),
      qStart: qStartOff + i + 1,
      qEnd: qStartOff + maxI,
      sStart: sStartOff + j + 1,
      sEnd: sStartOff + maxJ,
      qSeq: qArr.join(""),
      midline: midArr.join(""),
      sSeq: sArr.join(""),
      seedHits: seed.bestHits
    };
  }

  function formatEValue(val) {
    if (val === 0 || val < 1e-180) return "0.0";
    if (val < 0.001) return val.toExponential(1);
    if (val < 1) return val.toFixed(3);
    return val.toFixed(1);
  }

  // NCBI BLAST standard bit-score color band
  function getScoreColor(bitScore) {
    if (bitScore >= 200) return { color: "#dc2626", label: "≥ 200" };     // Red
    if (bitScore >= 80)  return { color: "#d946ef", label: "80–200" };    // Magenta
    if (bitScore >= 50)  return { color: "#16a34a", label: "50–80" };     // Green
    if (bitScore >= 40)  return { color: "#2563eb", label: "40–50" };     // Blue
    return { color: "#334155", label: "< 40" };                           // Black/Slate
  }

  // Run built-in local BLAST against real GenBank subject entries
  async function runLocalBlast({ queryEntry, subjectEntries, program, maxHits, wordSize, onProgress }) {
    const isProtein = program === "blastp";
    const kmer = parseInt(wordSize, 10) || (isProtein ? 3 : 8);
    // Keep query aligned window fast & crisp (still show original full length)
    const querySeq = queryEntry.sequence.slice(0, 1200);
    const trimmed = queryEntry.sequence.length > 1200;

    const hits = [];
    const total = subjectEntries.length;

    for (let idx = 0; idx < total; idx++) {
      const subj = subjectEntries[idx];
      if (onProgress) {
        onProgress({
          status: `Aligning against ${subj.accession} (${idx + 1}/${total})…`,
          progress: (idx + 1) / Math.max(1, total)
        });
      }
      // Yield to browser paint loop so progress bar animates smoothly
      await new Promise(r => setTimeout(r, 12));

      const aln = localAlign(querySeq, subj.sequence, isProtein, kmer);
      if (!aln || aln.rawScore <= 0) continue;

      hits.push({
        rank: 0,
        accession: subj.accession,
        description: subj.description || subj.header || subj.accession,
        organism: subj.organism || "GenBank entry",
        subjectLength: subj.length,
        isSelf: subj.accession === queryEntry.accession,
        maxScore: aln.bitScore,
        totalScore: aln.bitScore,
        rawScore: aln.rawScore,
        queryCoverPct: aln.queryCoverPct,
        eValue: aln.eValue,
        eValueText: formatEValue(aln.eValue),
        identityPct: aln.identityPct,
        identities: aln.identities,
        positives: aln.positives,
        alignLen: aln.alignLen,
        gaps: aln.gaps,
        qStart: aln.qStart,
        qEnd: aln.qEnd,
        sStart: aln.sStart,
        sEnd: aln.sEnd,
        qSeq: aln.qSeq,
        midline: aln.midline,
        sSeq: aln.sSeq,
        url: `https://www.ncbi.nlm.nih.gov/${isProtein ? "protein" : "nuccore"}/${encodeURIComponent(subj.accession)}`
      });
    }

    hits.sort((a, b) => b.maxScore - a.maxScore || b.identityPct - a.identityPct);
    const sliced = hits.slice(0, maxHits || 20).map((h, i) => Object.assign(h, { rank: i + 1 }));

    return {
      mode: "local",
      modeLabel: "In-Browser Local Alignment (against live GenBank sequences)",
      program,
      database: isProtein ? "GenBank Protein Pool" : "GenBank Nucleotide Pool",
      queryAccession: queryEntry.accession,
      queryDescription: queryEntry.description,
      queryLength: queryEntry.length,
      alignedWindowLength: querySeq.length,
      trimmed,
      rid: null,
      hits: sliced,
      searchedCount: total
    };
  }

  // Parse NCBI BlastOutput XML into unified hit format
  function parseBlastXml(xmlText, program, queryEntry, rid) {
    const doc = new DOMParser().parseFromString(xmlText, "text/xml");
    const hitNodes = Array.from(doc.querySelectorAll("Hit"));
    const queryLen = parseInt(doc.querySelector("BlastOutput_query-len")?.textContent || String(queryEntry.length), 10);
    const isProtein = program === "blastp";

    const hits = hitNodes.map((hitNode, idx) => {
      const accession = hitNode.querySelector("Hit_accession")?.textContent || hitNode.querySelector("Hit_id")?.textContent || `Hit_${idx + 1}`;
      const def = hitNode.querySelector("Hit_def")?.textContent || accession;
      const subjectLength = parseInt(hitNode.querySelector("Hit_len")?.textContent || "0", 10);
      const hsps = Array.from(hitNode.querySelectorAll("Hsp"));
      const top = hsps[0];
      if (!top) return null;

      const bitScore = parseFloat(top.querySelector("Hsp_bit-score")?.textContent || "0");
      const rawScore = parseInt(top.querySelector("Hsp_score")?.textContent || "0", 10);
      const eValue = parseFloat(top.querySelector("Hsp_evalue")?.textContent || "99");
      const identities = parseInt(top.querySelector("Hsp_identity")?.textContent || "0", 10);
      const positives = parseInt(top.querySelector("Hsp_positive")?.textContent || String(identities), 10);
      const alignLen = parseInt(top.querySelector("Hsp_align-len")?.textContent || "1", 10);
      const gaps = parseInt(top.querySelector("Hsp_gaps")?.textContent || "0", 10);
      const qStart = parseInt(top.querySelector("Hsp_query-from")?.textContent || "1", 10);
      const qEnd = parseInt(top.querySelector("Hsp_query-to")?.textContent || "1", 10);
      const sStart = parseInt(top.querySelector("Hsp_hit-from")?.textContent || "1", 10);
      const sEnd = parseInt(top.querySelector("Hsp_hit-to")?.textContent || "1", 10);
      const qSeq = top.querySelector("Hsp_qseq")?.textContent || "";
      const sSeq = top.querySelector("Hsp_hseq")?.textContent || "";
      const midline = top.querySelector("Hsp_midline")?.textContent || "";
      const totalScore = hsps.reduce((sum, h) => sum + parseFloat(h.querySelector("Hsp_bit-score")?.textContent || "0"), 0);
      const cover = Math.min(100, (Math.abs(qEnd - qStart) + 1) / Math.max(1, queryLen) * 100);
      const orgMatch = def.match(/\[([^\]]+)\]/);

      return {
        rank: idx + 1,
        accession,
        description: def,
        organism: orgMatch ? orgMatch[1] : "",
        subjectLength,
        isSelf: accession === queryEntry.accession.split(".")[0],
        maxScore: Number(bitScore.toFixed(1)),
        totalScore: Number(totalScore.toFixed(1)),
        rawScore,
        queryCoverPct: Number(cover.toFixed(1)),
        eValue,
        eValueText: formatEValue(eValue),
        identityPct: Number(((identities / alignLen) * 100).toFixed(1)),
        identities,
        positives,
        alignLen,
        gaps,
        qStart,
        qEnd,
        sStart,
        sEnd,
        qSeq,
        midline,
        sSeq,
        url: `https://www.ncbi.nlm.nih.gov/${isProtein ? "protein" : "nuccore"}/${encodeURIComponent(accession)}`
      };
    }).filter(Boolean);

    return {
      mode: "ncbi-live",
      modeLabel: `Live NCBI BLAST (RID: ${rid})`,
      program,
      database: isProtein ? "nr" : "nt",
      queryAccession: queryEntry.accession,
      queryDescription: queryEntry.description,
      queryLength: queryLen,
      alignedWindowLength: queryLen,
      trimmed: false,
      rid,
      hits,
      searchedCount: hits.length
    };
  }

  // Attempt Live NCBI BLAST Common URL API (note: browsers often block CORS on blast.ncbi.nlm.nih.gov)
  async function runLiveNcbiBlast({ queryEntry, program, database, maxHits, onProgress }) {
    const queryFasta = `>${queryEntry.accession}\n${queryEntry.sequence.slice(0, 4000)}`;
    const body = new URLSearchParams({
      CMD: "Put",
      PROGRAM: program || "blastn",
      DATABASE: database || (program === "blastp" ? "nr" : "nt"),
      QUERY: queryFasta,
      HITLIST_SIZE: String(maxHits || 15),
      TOOL: "BioScanBlastStudio",
      EMAIL: "bioscan-user@example.org"
    });

    if (onProgress) onProgress({ status: "Submitting query to live NCBI BLAST servers…", progress: 0.1 });

    let putText;
    try {
      const putResp = await fetch(NCBI_BLAST_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString()
      });
      if (!putResp.ok) throw new Error(`HTTP ${putResp.status}`);
      putText = await putResp.text();
    } catch (err) {
      const e = new Error("Live NCBI BLAST was blocked by browser CORS policy or unreachable.");
      e.isCors = true;
      throw e;
    }

    const ridMatch = putText.match(/RID\s*=\s*([A-Z0-9]+)/i);
    const rtoeMatch = putText.match(/RTOE\s*=\s*(\d+)/i);
    if (!ridMatch) {
      throw new Error("NCBI BLAST did not return a valid Request ID (RID).");
    }
    const rid = ridMatch[1];
    const rtoe = rtoeMatch ? Math.min(20, Math.max(5, parseInt(rtoeMatch[1], 10))) : 8;

    if (onProgress) onProgress({ status: `Queued on NCBI (RID: ${rid}). Waiting ~${rtoe}s…`, progress: 0.25 });
    await new Promise(r => setTimeout(r, rtoe * 1000));

    // Poll up to 8 times (~64s)
    for (let attempt = 1; attempt <= 8; attempt++) {
      if (onProgress) onProgress({ status: `Checking NCBI BLAST job ${rid} (poll ${attempt}/8)…`, progress: 0.25 + attempt * 0.08 });
      const checkUrl = `${NCBI_BLAST_URL}?CMD=Get&FORMAT_OBJECT=SearchInfo&RID=${encodeURIComponent(rid)}`;
      const checkText = await (await fetch(checkUrl)).text();
      if (/Status=READY/i.test(checkText)) {
        if (/ThereAreHits=yes/i.test(checkText) || !/ThereAreHits=no/i.test(checkText)) {
          const xmlUrl = `${NCBI_BLAST_URL}?CMD=Get&FORMAT_TYPE=XML&RID=${encodeURIComponent(rid)}`;
          const xmlText = await (await fetch(xmlUrl)).text();
          return parseBlastXml(xmlText, program, queryEntry, rid);
        }
        return {
          mode: "ncbi-live",
          modeLabel: `Live NCBI BLAST (RID: ${rid})`,
          program,
          database,
          queryAccession: queryEntry.accession,
          queryDescription: queryEntry.description,
          queryLength: queryEntry.length,
          rid,
          hits: [],
          searchedCount: 0
        };
      }
      if (/Status=FAILED|Status=UNKNOWN/i.test(checkText)) {
        throw new Error(`NCBI BLAST job ${rid} failed or expired.`);
      }
      await new Promise(r => setTimeout(r, 8000));
    }
    throw new Error(`NCBI BLAST job ${rid} is still running on NCBI servers — open it directly using RID ${rid}.`);
  }

  // Generate direct NCBI Web BLAST URL (always works in any browser tab)
  function buildWebBlastUrl(program, sequence) {
    const page = program === "blastp" ? "Proteins" : "Nucleotides";
    const base = `https://blast.ncbi.nlm.nih.gov/Blast.cgi?PAGE=${page}&PROGRAM=${encodeURIComponent(program || "blastn")}`;
    // Keep URL within safe browser limits
    const seq = (sequence || "").slice(0, 1400);
    return seq ? `${base}&QUERY=${encodeURIComponent(seq)}` : base;
  }

  return {
    localAlign,
    runLocalBlast,
    runLiveNcbiBlast,
    buildWebBlastUrl,
    getScoreColor,
    formatEValue
  };
})();
