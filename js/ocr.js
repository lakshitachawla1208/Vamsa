/* ==========================================================================
   BioScan & BLAST Studio — Image OCR Module
   Supports upload, drag-and-drop, clipboard paste, sample specimen label
   generation, and multi-language OCR via Tesseract.js.
   ========================================================================== */
window.BioQuery = window.BioQuery || {};

window.BioQuery.OCR = (function () {
  let tesseractPromise = null;

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;

    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.async = true;
      script.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("Tesseract library failed to initialize."));
      };
      script.onerror = () => {
        tesseractPromise = null;
        reject(new Error("Could not load OCR engine (Tesseract.js) from CDN. Check internet connection or paste text directly."));
      };
      document.head.appendChild(script);
    });
    return tesseractPromise;
  }

  // Generate a crisp botanical herbarium label image on Canvas so users can test OCR in 1 click
  function createSampleSpecimenImage() {
    const canvas = document.createElement("canvas");
    canvas.width = 920;
    canvas.height = 460;
    const ctx = canvas.getContext("2d");

    // Warm archival paper background
    ctx.fillStyle = "#faf7f0";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Double botanical border
    ctx.strokeStyle = "#2f4f3e";
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(30, 30, canvas.width - 60, canvas.height - 60);

    // Header
    ctx.fillStyle = "#1b3a2d";
    ctx.font = "bold 30px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("FIELD BIODIVERSITY HERBARIUM LABEL", canvas.width / 2, 82);

    ctx.strokeStyle = "#6b7d72";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(80, 102);
    ctx.lineTo(canvas.width - 80, 102);
    ctx.stroke();

    // Clean, high-contrast OCR-friendly text
    ctx.textAlign = "left";
    ctx.fillStyle = "#1a1f1c";
    ctx.font = "24px Arial, sans-serif";
    const lines = [
      "Specimen 1: Azadirachta indica (Neem leaf extract)",
      "Specimen 2: Ocimum tenuiflorum (Holy basil)",
      "Co-occurring fauna: Panthera tigris and Apis mellifera",
      "Control reference: Homo sapiens and Mus musculus",
      "Target markers: rbcL, matK, COI, and Escherichia coli 16S rRNA",
      "Notes: Uh, collected basically near dry tropical forest area."
    ];
    let y = 158;
    for (const line of lines) {
      ctx.fillText(line, 66, y);
      y += 46;
    }

    ctx.fillStyle = "#56635b";
    ctx.font = "italic 18px Georgia, serif";
    ctx.textAlign = "right";
    ctx.fillText("Sample Generated Image — Ready for OCR", canvas.width - 54, canvas.height - 46);

    return canvas.toDataURL("image/png");
  }

  async function recognizeImage(imageSource, ocrLang, onProgress) {
    if (onProgress) onProgress({ status: "Loading OCR engine…", progress: 0.05 });
    const Tesseract = await loadTesseract();

    const lang = ocrLang || "eng";
    if (onProgress) onProgress({ status: `Initializing ${lang.toUpperCase()} OCR model…`, progress: 0.15 });

    const result = await Tesseract.recognize(imageSource, lang, {
      logger: (m) => {
        if (onProgress && m && m.status) {
          const pct = typeof m.progress === "number" ? m.progress : 0;
          onProgress({
            status: m.status.replace(/^\w/, c => c.toUpperCase()),
            progress: Math.min(0.99, 0.15 + pct * 0.84)
          });
        }
      }
    });

    const text = (result && result.data && result.data.text ? result.data.text : "").trim();
    const confidence = result && result.data && typeof result.data.confidence === "number"
      ? Math.round(result.data.confidence)
      : null;

    return {
      text,
      confidence,
      words: (result && result.data && result.data.words ? result.data.words.length : 0)
    };
  }

  return {
    createSampleSpecimenImage,
    recognizeImage
  };
})();
