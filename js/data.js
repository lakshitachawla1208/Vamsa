/* ==========================================================================
   BioScan & BLAST Studio — Curated Biological & Linguistic Knowledge Base
   Zero-dependency data module attached to window.BioQuery.Data
   ========================================================================== */
window.BioQuery = window.BioQuery || {};

window.BioQuery.Data = (function () {
  // Single vowels and vowel-only filler tokens removed during token cleaning
  const VOWEL_REGEX = /^[aeiouAEIOU]+$/;

  // Multilingual filler / discourse / stopword lists
  const FILLER_WORDS = new Set([
    // Conversational fillers
    "um", "uh", "er", "ah", "hmm", "hm", "eh", "oh", "well", "okay", "ok",
    "like", "basically", "actually", "literally", "totally", "really", "very",
    "just", "kind", "sort", "maybe", "perhaps", "anyway", "anyhow", "stuff",
    "things", "thing", "etc", "ets", "eg", "ie", "viz", "vs", "via", "per",
    "also", "too", "even", "still", "yet", "already", "almost", "quite",
    "rather", "pretty", "somewhat", "nearly", "merely", "simply", "mainly",
    "mostly", "often", "sometimes", "always", "never", "ever", "here", "there",
    "now", "then", "today", "yesterday", "tomorrow", "please", "thanks", "thank",
    "hello", "hi", "hey", "yes", "no", "yeah", "yep", "nope", "sure", "wow",
    "lol", "btw", "fyi", "imo", "tbh", "approx", "circa", "al", "et",

    // English stopwords
    "a", "an", "the", "and", "or", "but", "if", "while", "because", "as", "until",
    "of", "at", "by", "for", "with", "about", "against", "between", "into", "through",
    "during", "before", "after", "above", "below", "to", "from", "up", "down", "in",
    "out", "on", "off", "over", "under", "again", "further", "once", "when", "where",
    "why", "how", "all", "any", "both", "each", "few", "more", "most", "other", "some",
    "such", "nor", "not", "only", "own", "same", "so", "than", "can", "will", "would",
    "should", "could", "might", "must", "shall", "may", "do", "does", "did", "doing",
    "done", "be", "am", "is", "are", "was", "were", "being", "been", "have", "has",
    "had", "having", "i", "me", "my", "myself", "we", "our", "ours", "ourselves",
    "you", "your", "yours", "yourself", "yourselves", "he", "him", "his", "himself",
    "she", "her", "hers", "herself", "it", "its", "itself", "they", "them", "their",
    "theirs", "themselves", "what", "which", "who", "whom", "this", "that", "these",
    "those", "whose", "whether", "however", "therefore", "thus", "hence", "moreover",
    "furthermore", "meanwhile", "otherwise", "although", "though", "since", "unless",
    "within", "without", "among", "around", "across", "along", "behind", "beyond",
    "near", "toward", "towards", "upon", "found", "using", "used", "use", "show",
    "shows", "shown", "study", "studies", "studied", "sample", "samples", "sampled",
    "data", "paper", "report", "reported", "result", "results", "note", "notes",
    "noted", "called", "known", "common", "commonly", "many", "much", "several",
    "various", "different", "similar", "new", "old", "big", "small", "large", "high",
    "low", "good", "bad", "one", "two", "three", "four", "five", "six", "seven",
    "eight", "nine", "ten", "first", "second", "third", "last", "next", "make",
    "makes", "made", "take", "takes", "taken", "give", "gives", "given", "get",
    "gets", "got", "see", "seen", "look", "looks", "looking", "find", "finds",
    "include", "includes", "including", "included", "contain", "contains",
    "containing", "contained", "observed", "observe", "measured", "analyzed",
    "analysis", "collected", "collect", "isolated", "isolate", "present", "presence",
    "absence", "based", "related", "associated", "specific", "type", "types",
    "form", "forms", "part", "parts", "area", "areas", "region", "regions",
    "number", "group", "groups", "level", "levels", "case", "cases", "time", "year",
    "years", "day", "days", "way", "ways", "well", "also", "like", "very", "much",
    "species", "genus", "family", "order", "class", "phylum", "kingdom", "domain",
    "organism", "organisms", "living", "biological", "scientific", "name", "names",
    "text", "image", "line", "page", "figure", "fig", "table", "ref", "source",

    // Spanish / French / German / Portuguese / Italian common stopwords (kept so pre-translation noise is visible)
    "el", "la", "los", "las", "un", "una", "unos", "unas", "del", "al", "y", "o", "en",
    "es", "son", "por", "para", "con", "sin", "que", "de", "se", "su", "sus", "como",
    "le", "les", "des", "du", "et", "ou", "est", "sont", "dans", "pour", "par", "sur",
    "avec", "sans", "une", "ces", "ce", "cette", "qui", "mais", "plus", "très", "aux",
    "der", "die", "das", "und", "oder", "ist", "sind", "ein", "eine", "einem", "einen",
    "von", "zu", "mit", "auf", "für", "im", "in", "den", "des", "dem", "nicht", "auch",
    "uma", "com", "dos", "das", "em", "no", "na", "os", "as", "não", "são", "foi",
    "il", "lo", "gli", "di", "da", "che", "per", "con", "sono", "è", "alla", "dello"
  ]);

  // Language detection stopwords (scoring fallback for Latin-script languages)
  const LANG_SIGNATURES = {
    es: ["el", "la", "los", "las", "de", "del", "que", "en", "una", "para", "con", "por", "es", "son", "se", "como", "más", "pero", "sobre", "especie", "planta", "animal", "encontrado", "también", "entre", "esta", "este"],
    fr: ["le", "la", "les", "des", "une", "dans", "pour", "avec", "sur", "est", "sont", "pas", "plus", "que", "qui", "par", "cette", "ces", "être", "espèce", "plante", "chez", "très", "aussi", "elle", "nous"],
    de: ["der", "die", "das", "und", "ist", "sind", "ein", "eine", "mit", "auf", "für", "von", "zu", "nicht", "auch", "wie", "bei", "aus", "wird", "werden", "oder", "art", "pflanze", "tier", "mensch", "über", "nach"],
    pt: ["o", "a", "os", "as", "de", "do", "da", "em", "um", "uma", "para", "com", "por", "não", "são", "que", "mais", "como", "espécie", "planta", "também", "entre", "foi", "está", "sobre", "dos", "das"],
    it: ["il", "lo", "la", "i", "gli", "le", "di", "del", "della", "in", "che", "per", "con", "non", "sono", "è", "una", "come", "più", "anche", "specie", "pianta", "animale", "questa", "questo", "tra"],
    nl: ["de", "het", "een", "van", "in", "en", "is", "zijn", "op", "met", "voor", "dat", "die", "niet", "ook", "naar", "bij", "wordt", "soort", "plant", "dier", "mens"],
    id: ["yang", "dan", "di", "ke", "dari", "ini", "itu", "untuk", "dengan", "pada", "adalah", "tidak", "juga", "sebagai", "spesies", "tumbuhan", "hewan", "manusia"],
    tr: ["ve", "bir", "bu", "için", "ile", "olarak", "olan", "çok", "daha", "gibi", "var", "tür", "bitki", "hayvan", "insan", "değil", "ancak"]
  };

  const LANG_NAMES = {
    en: "English",
    hi: "Hindi",
    es: "Spanish",
    fr: "French",
    de: "German",
    pt: "Portuguese",
    it: "Italian",
    nl: "Dutch",
    ru: "Russian",
    ar: "Arabic",
    zh: "Chinese",
    ja: "Japanese",
    ko: "Korean",
    el: "Greek",
    he: "Hebrew",
    bn: "Bengali",
    ta: "Tamil",
    te: "Telugu",
    gu: "Gujarati",
    pa: "Punjabi",
    mr: "Marathi",
    th: "Thai",
    id: "Indonesian",
    tr: "Turkish",
    la: "Latin",
    auto: "Unknown"
  };

  // Offline multilingual → English biological terms (preserves scientific mapping when offline)
  const MULTILINGUAL_DICT = {
    // Hindi
    "मनुष्य": "human", "मानव": "human", "इंसान": "human",
    "तुलसी": "holy basil", "नीम": "neem", "बरगद": "banyan", "पीपल": "sacred fig",
    "आम": "mango", "धान": "rice", "चावल": "rice", "गेहूं": "wheat", "गेहूँ": "wheat",
    "मक्का": "maize", "हल्दी": "turmeric", "अदरक": "ginger", "कमल": "lotus",
    "बाघ": "tiger", "शेर": "lion", "हाथी": "elephant", "मोर": "peacock",
    "गाय": "cattle", "कुत्ता": "dog", "बिल्ली": "cat", "चूहा": "mouse",
    "मच्छर": "mosquito", "मधुमक्खी": "honeybee", "पौधा": "plant", "पौधे": "plants",
    "पशु": "animal", "जानवर": "animal", "जीवाणु": "bacterium", "विषाणु": "virus",
    "कवक": "fungus", "प्रजाति": "species", "वैज्ञानिक": "scientific", "नाम": "name",
    "और": "and", "का": "of", "की": "of", "के": "of", "में": "in", "है": "is", "हैं": "are",
    "एक": "a", "यह": "this", "वह": "that", "से": "from", "पर": "on", "को": "to",
    "अध्ययन": "study", "पाया": "found", "जाता": "is", "भारत": "India", "औषधीय": "medicinal",
    "पेड़": "tree", "फूल": "flower", "पत्ती": "leaf", "बीज": "seed", "जड़": "root",
    // Spanish
    "humano": "human", "humanos": "human", "hombre": "human",
    "tigre": "tiger", "león": "lion", "elefante": "elephant", "perro": "dog",
    "gato": "cat", "ratón": "mouse", "rata": "rat", "caballo": "horse",
    "mosca": "fly", "mosquito": "mosquito", "abeja": "honeybee", "ballena": "whale",
    "arroz": "rice", "trigo": "wheat", "maíz": "maize", "tomate": "tomato",
    "papa": "potato", "patata": "potato", "café": "coffee", "rosa": "rose",
    "pino": "pine", "roble": "oak", "girasol": "sunflower", "manzana": "apple",
    "bacteria": "bacterium", "virus": "virus", "hongo": "fungus", "levadura": "yeast",
    "especie": "species", "planta": "plant", "animal": "animal", "célula": "cell",
    "árbol": "tree", "semilla": "seed", "hoja": "leaf", "gen": "gene",
    // French
    "humain": "human", "humains": "human", "homme": "human",
    "tigre": "tiger", "lion": "lion", "éléphant": "elephant", "chien": "dog",
    "chat": "cat", "souris": "mouse", "cheval": "horse", "abeille": "honeybee",
    "riz": "rice", "blé": "wheat", "maïs": "maize", "tomate": "tomato",
    "pomme": "apple", "chêne": "oak", "pin": "pine", "tournesol": "sunflower",
    "bactérie": "bacterium", "champignon": "fungus", "levure": "yeast",
    "espèce": "species", "plante": "plant", "arbre": "tree", "gène": "gene",
    // German
    "mensch": "human", "menschen": "human", "hund": "dog", "katze": "cat",
    "maus": "mouse", "ratte": "rat", "pferd": "horse", "löwe": "lion",
    "tiger": "tiger", "elefant": "elephant", "biene": "honeybee",
    "reis": "rice", "weizen": "wheat", "mais": "maize", "kartoffel": "potato",
    "apfel": "apple", "eiche": "oak", "sonnenblume": "sunflower",
    "bakterium": "bacterium", "pilz": "fungus", "hefe": "yeast",
    "pflanze": "plant", "tier": "animal", "baum": "tree", "gen": "gene",
    // Chinese
    "人类": "human", "人": "human", "老虎": "tiger", "虎": "tiger", "狮子": "lion",
    "大象": "elephant", "小鼠": "mouse", "老鼠": "mouse", "大鼠": "rat",
    "狗": "dog", "猫": "cat", "蜜蜂": "honeybee", "水稻": "rice", "稻": "rice",
    "小麦": "wheat", "玉米": "maize", "番茄": "tomato", "拟南芥": "Arabidopsis thaliana",
    "银杏": "ginkgo", "竹子": "bamboo", "茶": "tea", "大豆": "soybean",
    "大肠杆菌": "Escherichia coli", "细菌": "bacterium", "病毒": "virus", "真菌": "fungus",
    "酵母": "yeast", "植物": "plant", "动物": "animal", "基因": "gene", "物种": "species",
    // Japanese
    "ヒト": "human", "人間": "human", "イネ": "rice", "マウス": "mouse",
    "ラット": "rat", "コムギ": "wheat", "トウモロコシ": "maize", "トマト": "tomato",
    "トラ": "tiger", "ライオン": "lion", "ゾウ": "elephant", "イヌ": "dog",
    "ネコ": "cat", "ミツバチ": "honeybee", "サクラ": "cherry blossom",
    "大腸菌": "Escherichia coli", "シロイヌナズナ": "Arabidopsis thaliana",
    "細菌": "bacterium", "ウイルス": "virus", "真菌": "fungus", "酵母": "yeast",
    // Russian
    "человек": "human", "мышь": "mouse", "крыса": "rat", "собака": "dog",
    "кошка": "cat", "тигр": "tiger", "лев": "lion", "слон": "elephant",
    "рис": "rice", "пшеница": "wheat", "кукуруза": "maize", "томат": "tomato",
    "бактерия": "bacterium", "вирус": "virus", "гриб": "fungus", "дрожжи": "yeast",
    // Arabic
    "إنسان": "human", "نمر": "tiger", "أسد": "lion", "فيل": "elephant",
    "فأر": "mouse", "كلب": "dog", "قط": "cat", "أرز": "rice", "قمح": "wheat",
    "ذرة": "maize", "نخيل": "date palm", "بكتيريا": "bacterium", "فيروس": "virus",
    // Portuguese
    "cachorro": "dog", "rato": "mouse", "elefante": "elephant", "baleia": "whale",
    "soja": "soybean", "milho": "maize", "trigo": "wheat", "arroz": "rice",
    "café": "coffee", "cana": "sugarcane", "onça": "jaguar", "fungo": "fungus"
  };

  // Common English names mapped to canonical Scientific Name + Category
  const COMMON_TO_SCIENTIFIC = {
    // Human & Primates
    "human": { sci: "Homo sapiens", category: "human" },
    "humans": { sci: "Homo sapiens", category: "human" },
    "homo": { sci: "Homo sapiens", category: "human" },
    "neanderthal": { sci: "Homo neanderthalensis", category: "human" },
    "denisovan": { sci: "Homo sapiens subsp. Denisova", category: "human" },
    "chimpanzee": { sci: "Pan troglodytes", category: "animal" },
    "chimp": { sci: "Pan troglodytes", category: "animal" },
    "bonobo": { sci: "Pan paniscus", category: "animal" },
    "gorilla": { sci: "Gorilla gorilla", category: "animal" },
    "orangutan": { sci: "Pongo pygmaeus", category: "animal" },
    "macaque": { sci: "Macaca mulatta", category: "animal" },

    // Animals
    "mouse": { sci: "Mus musculus", category: "animal" },
    "mice": { sci: "Mus musculus", category: "animal" },
    "rat": { sci: "Rattus norvegicus", category: "animal" },
    "tiger": { sci: "Panthera tigris", category: "animal" },
    "lion": { sci: "Panthera leo", category: "animal" },
    "leopard": { sci: "Panthera pardus", category: "animal" },
    "jaguar": { sci: "Panthera onca", category: "animal" },
    "snow leopard": { sci: "Panthera uncia", category: "animal" },
    "cheetah": { sci: "Acinonyx jubatus", category: "animal" },
    "elephant": { sci: "Elephas maximus", category: "animal" },
    "african elephant": { sci: "Loxodonta africana", category: "animal" },
    "asian elephant": { sci: "Elephas maximus", category: "animal" },
    "dog": { sci: "Canis lupus familiaris", category: "animal" },
    "wolf": { sci: "Canis lupus", category: "animal" },
    "cat": { sci: "Felis catus", category: "animal" },
    "cattle": { sci: "Bos taurus", category: "animal" },
    "cow": { sci: "Bos taurus", category: "animal" },
    "horse": { sci: "Equus caballus", category: "animal" },
    "pig": { sci: "Sus scrofa", category: "animal" },
    "sheep": { sci: "Ovis aries", category: "animal" },
    "goat": { sci: "Capra hircus", category: "animal" },
    "chicken": { sci: "Gallus gallus", category: "animal" },
    "peacock": { sci: "Pavo cristatus", category: "animal" },
    "zebrafish": { sci: "Danio rerio", category: "animal" },
    "fruit fly": { sci: "Drosophila melanogaster", category: "animal" },
    "drosophila": { sci: "Drosophila melanogaster", category: "animal" },
    "honeybee": { sci: "Apis mellifera", category: "animal" },
    "bee": { sci: "Apis mellifera", category: "animal" },
    "mosquito": { sci: "Anopheles gambiae", category: "animal" },
    "silkworm": { sci: "Bombyx mori", category: "animal" },
    "nematode": { sci: "Caenorhabditis elegans", category: "animal" },
    "frog": { sci: "Xenopus laevis", category: "animal" },
    "whale": { sci: "Balaenoptera musculus", category: "animal" },
    "blue whale": { sci: "Balaenoptera musculus", category: "animal" },
    "dolphin": { sci: "Tursiops truncatus", category: "animal" },
    "shark": { sci: "Carcharodon carcharias", category: "animal" },
    "salmon": { sci: "Salmo salar", category: "animal" },
    "cobra": { sci: "Naja naja", category: "animal" },
    "panda": { sci: "Ailuropoda melanoleuca", category: "animal" },
    "koala": { sci: "Phascolarctos cinereus", category: "animal" },
    "kangaroo": { sci: "Macropus rufus", category: "animal" },
    "rabbit": { sci: "Oryctolagus cuniculus", category: "animal" },
    "bat": { sci: "Rousettus aegyptiacus", category: "animal" },
    "octopus": { sci: "Octopus vulgaris", category: "animal" },

    // Plants
    "rice": { sci: "Oryza sativa", category: "plant" },
    "wheat": { sci: "Triticum aestivum", category: "plant" },
    "maize": { sci: "Zea mays", category: "plant" },
    "corn": { sci: "Zea mays", category: "plant" },
    "barley": { sci: "Hordeum vulgare", category: "plant" },
    "soybean": { sci: "Glycine max", category: "plant" },
    "tomato": { sci: "Solanum lycopersicum", category: "plant" },
    "potato": { sci: "Solanum tuberosum", category: "plant" },
    "arabidopsis": { sci: "Arabidopsis thaliana", category: "plant" },
    "thale cress": { sci: "Arabidopsis thaliana", category: "plant" },
    "neem": { sci: "Azadirachta indica", category: "plant" },
    "tulsi": { sci: "Ocimum tenuiflorum", category: "plant" },
    "holy basil": { sci: "Ocimum tenuiflorum", category: "plant" },
    "banyan": { sci: "Ficus benghalensis", category: "plant" },
    "sacred fig": { sci: "Ficus religiosa", category: "plant" },
    "peepal": { sci: "Ficus religiosa", category: "plant" },
    "mango": { sci: "Mangifera indica", category: "plant" },
    "turmeric": { sci: "Curcuma longa", category: "plant" },
    "ginger": { sci: "Zingiber officinale", category: "plant" },
    "lotus": { sci: "Nelumbo nucifera", category: "plant" },
    "ashwagandha": { sci: "Withania somnifera", category: "plant" },
    "aloe": { sci: "Aloe vera", category: "plant" },
    "moringa": { sci: "Moringa oleifera", category: "plant" },
    "cotton": { sci: "Gossypium hirsutum", category: "plant" },
    "sugarcane": { sci: "Saccharum officinarum", category: "plant" },
    "sunflower": { sci: "Helianthus annuus", category: "plant" },
    "banana": { sci: "Musa acuminata", category: "plant" },
    "apple": { sci: "Malus domestica", category: "plant" },
    "grape": { sci: "Vitis vinifera", category: "plant" },
    "coffee": { sci: "Coffea arabica", category: "plant" },
    "tea": { sci: "Camellia sinensis", category: "plant" },
    "bamboo": { sci: "Bambusa vulgaris", category: "plant" },
    "ginkgo": { sci: "Ginkgo biloba", category: "plant" },
    "oak": { sci: "Quercus robur", category: "plant" },
    "pine": { sci: "Pinus sylvestris", category: "plant" },
    "rose": { sci: "Rosa chinensis", category: "plant" },
    "onion": { sci: "Allium cepa", category: "plant" },
    "garlic": { sci: "Allium sativum", category: "plant" },
    "tobacco": { sci: "Nicotiana tabacum", category: "plant" },
    "date palm": { sci: "Phoenix dactylifera", category: "plant" },
    "coconut": { sci: "Cocos nucifera", category: "plant" },
    "cherry blossom": { sci: "Prunus serrulata", category: "plant" },

    // Microbes, Bacteria, Viruses & Fungi
    "yeast": { sci: "Saccharomyces cerevisiae", category: "fungi" },
    "ecoli": { sci: "Escherichia coli", category: "microbe" },
    "tuberculosis": { sci: "Mycobacterium tuberculosis", category: "microbe" },
    "malaria": { sci: "Plasmodium falciparum", category: "microbe" },
    "cholera": { sci: "Vibrio cholerae", category: "microbe" },
    "influenza": { sci: "Influenza A virus", category: "microbe" },
    "covid": { sci: "SARS-CoV-2", category: "microbe" },
    "sars-cov-2": { sci: "SARS-CoV-2", category: "microbe" },
    "coronavirus": { sci: "SARS-CoV-2", category: "microbe" },
    "hiv": { sci: "Human immunodeficiency virus 1", category: "microbe" },
    "ebola": { sci: "Zaire ebolavirus", category: "microbe" },
    "dengue": { sci: "Dengue virus", category: "microbe" },
    "penicillin": { sci: "Penicillium chrysogenum", category: "fungi" },
    "aspergillus": { sci: "Aspergillus niger", category: "fungi" },
    "candida": { sci: "Candida albicans", category: "fungi" }
  };

  // Known genera for accurate single-token & binomial categorization
  const KNOWN_GENERA = {
    // Human
    "homo": "human", "australopithecus": "human", "paranthropus": "human",
    // Plants
    "arabidopsis": "plant", "oryza": "plant", "triticum": "plant", "zea": "plant",
    "solanum": "plant", "glycine": "plant", "azadirachta": "plant", "ocimum": "plant",
    "ficus": "plant", "mangifera": "plant", "curcuma": "plant", "zingiber": "plant",
    "nelumbo": "plant", "withania": "plant", "aloe": "plant", "moringa": "plant",
    "gossypium": "plant", "saccharum": "plant", "helianthus": "plant", "musa": "plant",
    "malus": "plant", "vitis": "plant", "coffea": "plant", "camellia": "plant",
    "ginkgo": "plant", "quercus": "plant", "pinus": "plant", "rosa": "plant",
    "allium": "plant", "nicotiana": "plant", "hordeum": "plant", "brassica": "plant",
    "populus": "plant", "eucalyptus": "plant", "medicago": "plant", "lotus": "plant",
    "citrus": "plant", "capsicum": "plant", "phaseolus": "plant", "pisum": "plant",
    "cocos": "plant", "phoenix": "plant", "prunus": "plant", "bambusa": "plant",
    "mentha": "plant", "salvia": "plant", "artemisia": "plant", "taxus": "plant",
    "catharanthus": "plant", "rauwolfia": "plant", "cinchona": "plant", "piper": "plant",
    // Animals
    "pan": "animal", "gorilla": "animal", "pongo": "animal", "macaca": "animal",
    "mus": "animal", "rattus": "animal", "panthera": "animal", "felis": "animal",
    "canis": "animal", "bos": "animal", "equus": "animal", "sus": "animal",
    "ovis": "animal", "capra": "animal", "gallus": "animal", "pavo": "animal",
    "danio": "animal", "drosophila": "animal", "apis": "animal", "anopheles": "animal",
    "aedes": "animal", "culex": "animal", "bombyx": "animal", "caenorhabditis": "animal",
    "xenopus": "animal", "elephas": "animal", "loxodonta": "animal", "balaenoptera": "animal",
    "tursiops": "animal", "carcharodon": "animal", "salmo": "animal", "naja": "animal",
    "ailuropoda": "animal", "acinonyx": "animal", "oryctolagus": "animal", "ursus": "animal",
    "vulpes": "animal", "delphinus": "animal", "cervus": "animal", "columba": "animal",
    "octopus": "animal", "strongylocentrotus": "animal", "hydra": "animal", "taenia": "animal",
    // Microbes / Protists / Viruses
    "escherichia": "microbe", "bacillus": "microbe", "staphylococcus": "microbe",
    "streptococcus": "microbe", "pseudomonas": "microbe", "mycobacterium": "microbe",
    "salmonella": "microbe", "vibrio": "microbe", "clostridium": "microbe",
    "lactobacillus": "microbe", "rhizobium": "microbe", "agrobacterium": "microbe",
    "plasmodium": "microbe", "trypanosoma": "microbe", "leishmania": "microbe",
    "helicobacter": "microbe", "klebsiella": "microbe", "neisseria": "microbe",
    "borrelia": "microbe", "yersinia": "microbe", "thermus": "microbe",
    "synechocystis": "microbe", "chlamydomonas": "microbe", "paramecium": "microbe",
    "amoeba": "microbe", "giardia": "microbe", "toxoplasma": "microbe",
    "influenza": "microbe", "dengue": "microbe", "ebola": "microbe", "hepatitis": "microbe",
    "lentivirus": "microbe", "betacoronavirus": "microbe",
    // Fungi
    "saccharomyces": "fungi", "schizosaccharomyces": "fungi", "aspergillus": "fungi",
    "penicillium": "fungi", "candida": "fungi", "neurospora": "fungi",
    "cryptococcus": "fungi", "agaricus": "fungi", "fusarium": "fungi",
    "trichoderma": "fungi", "mucor": "fungi", "rhizopus": "fungi", "puccinia": "fungi"
  };

  // Abbreviated genus expansion (e.g., E. coli -> Escherichia coli)
  const ABBREV_GENUS = {
    "H.": "Homo",
    "E.": "Escherichia",
    "A.": "Arabidopsis",
    "M.": "Mus",
    "R.": "Rattus",
    "D.": "Drosophila",
    "C.": "Caenorhabditis",
    "S.": "Saccharomyces",
    "P.": "Plasmodium",
    "B.": "Bacillus",
    "O.": "Oryza",
    "Z.": "Zea",
    "T.": "Triticum",
    "F.": "Ficus"
  };

  const KNOWN_ABBREV_BINOMIALS = {
    "h. sapiens": { sci: "Homo sapiens", category: "human" },
    "e. coli": { sci: "Escherichia coli", category: "microbe" },
    "a. thaliana": { sci: "Arabidopsis thaliana", category: "plant" },
    "m. musculus": { sci: "Mus musculus", category: "animal" },
    "m. tuberculosis": { sci: "Mycobacterium tuberculosis", category: "microbe" },
    "r. norvegicus": { sci: "Rattus norvegicus", category: "animal" },
    "d. melanogaster": { sci: "Drosophila melanogaster", category: "animal" },
    "c. elegans": { sci: "Caenorhabditis elegans", category: "animal" },
    "s. cerevisiae": { sci: "Saccharomyces cerevisiae", category: "fungi" },
    "s. aureus": { sci: "Staphylococcus aureus", category: "microbe" },
    "p. falciparum": { sci: "Plasmodium falciparum", category: "microbe" },
    "p. aeruginosa": { sci: "Pseudomonas aeruginosa", category: "microbe" },
    "b. subtilis": { sci: "Bacillus subtilis", category: "microbe" },
    "o. sativa": { sci: "Oryza sativa", category: "plant" },
    "z. mays": { sci: "Zea mays", category: "plant" },
    "t. aestivum": { sci: "Triticum aestivum", category: "plant" },
    "a. indica": { sci: "Azadirachta indica", category: "plant" },
    "o. tenuiflorum": { sci: "Ocimum tenuiflorum", category: "plant" },
    "v. cholerae": { sci: "Vibrio cholerae", category: "microbe" },
    "c. albicans": { sci: "Candida albicans", category: "fungi" },
    "h. pylori": { sci: "Helicobacter pylori", category: "microbe" },
    "p. tigris": { sci: "Panthera tigris", category: "animal" },
    "p. leo": { sci: "Panthera leo", category: "animal" },
    "d. rerio": { sci: "Danio rerio", category: "animal" },
    "s. lycopersicum": { sci: "Solanum lycopersicum", category: "plant" },
    "s. typhi": { sci: "Salmonella typhi", category: "microbe" },
    "y. pestis": { sci: "Yersinia pestis", category: "microbe" },
    "g. max": { sci: "Glycine max", category: "plant" }
  };

  // Well-known molecular / genetic symbols
  const KNOWN_GENES = new Set([
    "BRCA1", "BRCA2", "TP53", "EGFR", "ACE2", "MYC", "GAPDH", "ACTB", "INS",
    "APOE", "CFTR", "HBB", "FOXP2", "KRAS", "PTEN", "CDK2", "CDK4", "TNF",
    "IL6", "VEGFA", "MAPK1", "MTOR", "SOD1", "CAT", "RB1", "MDM2", "SOX2",
    "OCT4", "NANOG", "CAS9", "CRISPR", "RBCL", "MATK", "COI", "COX1", "COX2",
    "CYTB", "ITS", "ITS1", "ITS2", "16S", "18S", "28S", "RRNA", "TRNL", "PSBA",
    "NADH", "ND1", "ND2", "HSP70", "HSP90", "GFP", "RFP", "CYP3A4", "AMY1"
  ]);

  // Taxonomic / biological Latin suffixes for heuristic detection
  const TAXON_SUFFIXES = [
    { re: /(aceae|phyta|ales|opsida)$/i, category: "plant" },
    { re: /(idae|iformes|zoa|morpha)$/i, category: "animal" },
    { re: /(mycota|mycetes|mycetales|aceae)$/i, category: "fungi" },
    { re: /(bacter|bacterium|coccus|bacillus|monas|plasma|virus|phage|spirillum|vibrio)$/i, category: "microbe" },
    { re: /(sapiens|neanderthalensis|erectus|habilis)$/i, category: "human" }
  ];

  // Category display metadata
  const CATEGORIES = {
    human:   { label: "Human Species",     color: "#7c3aed", bg: "rgba(124, 58, 237, 0.12)" },
    plant:   { label: "Plants",            color: "#15803d", bg: "rgba(21, 128, 61, 0.12)" },
    animal:  { label: "Animals",           color: "#0369a1", bg: "rgba(3, 105, 161, 0.12)" },
    microbe: { label: "Microbes & Viruses",color: "#b45309", bg: "rgba(180, 83, 9, 0.12)" },
    fungi:   { label: "Fungi",             color: "#be185d", bg: "rgba(190, 24, 93, 0.12)" },
    gene:    { label: "Genes & Markers",   color: "#0f766e", bg: "rgba(15, 118, 110, 0.12)" },
    taxon:   { label: "Scientific / Other",color: "#475569", bg: "rgba(71, 85, 105, 0.12)" }
  };

  // Ready-to-run sample inputs demonstrating English, Hindi, Spanish, and French workflows
  const SAMPLES = {
    english: {
      title: "Mixed Biodiversity Report (EN)",
      text: "Uh, so basically in this field study we collected tissue samples from a e i o u, you know, Azadirachta indica (neem) and Ocimum tenuiflorum, very commonly found near agricultural fields. We also observed Homo sapiens DNA contamination alongside Mus musculus, Panthera tigris, and Danio rerio. Molecular barcoding targeted rbcL, matK, COI, BRCA1, and 16S rRNA sequences while checking for Escherichia coli, Plasmodium falciparum, and Saccharomyces cerevisiae."
    },
    hindi: {
      title: "Multilingual Botanical Note (HI)",
      text: "यह एक वैज्ञानिक अध्ययन है जिसमें तुलसी (Ocimum tenuiflorum), नीम और आम के पौधे शामिल हैं। साथ ही बाघ, हाथी, चूहा और मनुष्य की प्रजाति का भी विश्लेषण किया गया है।"
    },
    spanish: {
      title: "Spanish Ecology Note (ES)",
      text: "En este estudio, o sea, básicamente analizamos muestras de plantas como el maíz (Zea mays), el arroz y el tomate. También encontramos ADN de tigre, ratón, humano y la bacteria Escherichia coli, junto con el gen BRCA1 y la levadura Saccharomyces cerevisiae."
    },
    french: {
      title: "French Genomics Snippet (FR)",
      text: "Dans cette étude biologique, nous avons séquencé le riz, le blé, la souris (Mus musculus), l'humain (Homo sapiens) et le champignon Aspergillus niger pour analyser les gènes TP53 et COI."
    }
  };

  // GenBank / NCBI Entrez database catalog
  const NCBI_DBS = [
    { id: "nuccore",    label: "Nucleotide",  short: "Nuccore",    desc: "GenBank DNA & RNA sequences" },
    { id: "protein",    label: "Protein",     short: "Protein",    desc: "GenPept & RefSeq protein records" },
    { id: "gene",       label: "Gene",        short: "Gene",       desc: "Annotated NCBI Gene entries" },
    { id: "taxonomy",   label: "Taxonomy",    short: "Taxonomy",   desc: "Lineage, rank & TaxID records" },
    { id: "biosample",  label: "BioSample",   short: "BioSample",  desc: "Biological source metadata" },
    { id: "bioproject", label: "BioProject",  short: "BioProject", desc: "Research projects & datasets" },
    { id: "assembly",   label: "Assembly",    short: "Assembly",   desc: "Assembled genome records" },
    { id: "pubmed",     label: "PubMed",      short: "PubMed",     desc: "Linked scientific literature" }
  ];

  return {
    VOWEL_REGEX,
    FILLER_WORDS,
    LANG_SIGNATURES,
    LANG_NAMES,
    MULTILINGUAL_DICT,
    COMMON_TO_SCIENTIFIC,
    KNOWN_GENERA,
    ABBREV_GENUS,
    KNOWN_ABBREV_BINOMIALS,
    KNOWN_GENES,
    TAXON_SUFFIXES,
    CATEGORIES,
    SAMPLES,
    NCBI_DBS
  };
})();
