/**
 * lead-parser.ts — Template-driven lead data extractor with Typo Detection & Fuzzy Matching
 *
 * Works with ANY industry: the BotField[] config tells it what to look for.
 * Users define fields via industry templates (wedding_decor, rental, clinic, shop, generic).
 *
 * Two field types affect extraction:
 *  - 'keyword': matches keywords in text (with Levenshtein fuzzy typo tolerance)
 *    e.g. field "event_type" with keywords: { Wedding: ["nikah", "wedding"], Engagement: ["lamaran"] }
 *  - 'text': extracts freeform text using regex patterns
 *  - 'date': extracts Indonesian dates
 *  - 'location': matches city/area names
 *  - 'select': detects if text matches one of the options
 */

import type { BotField } from "./db";

// ─── Indonesian date parser ───

const MONTH_NAMES: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agus: 8,
  september: 9,
  sep: 9,
  oktober: 10,
  okt: 10,
  november: 11,
  nov: 11,
  desember: 12,
  des: 12,
};

const GREETING_WORDS = [
  "halo",
  "hallo",
  "hi",
  "hello",
  "hay",
  "hey",
  "helo",
  "pagi",
  "siang",
  "sore",
  "malam",
  "selamat",
  "permisi",
  "misi",
  "punten",
  "kulonuwun",
  "sampurasun",
  "assalam",
  "assalamualaikum",
  "samlikum",
  "min",
  "mimin",
  "kak",
  "kakak",
  "mas",
  "mbak",
  "gan",
  "bos",
  "om",
  "tante",
  "p",
  "pp",
  "ping",
  "hai",
  "bro",
  "sis",
  "tes",
  "test",
  "testing",
  "cek",
  "info",
  "tanya",
  "nanya",
  "spill",
  "pricelist",
  "pl",
  "katalog",
  "paket",
  "harga",
  "biaya",
  "buka",
  "bisa",
  "mau",
  "boleh",
  "bioqu",
  "bioquu",
  "bioqquu",
  "bioquuuu",
  "link",
  "via",
];

const NAME_PATTERNS = [
  // 1. WhatsApp form copy-paste / label matching: "👤 *Nama* (wajib) _(Nama lengkap)_: Claudia", "*Nama*: Claudia"
  /(?:^|\n)\s*(?:[^\w\n\r*]{0,4}\s*)?(?:\d+[.)]\s*)?\*?nama(?:\s*lengkap)?\b[^\n\r:=]*[:=-]\s*([^\n\r.,!?:]{1,40})/i,

  // 2. atas nama / a.n / a/n (stops at periods, commas, colons or before words like tgl/tanggal/untuk/di)
  /(?:atas\s+nama|a[./]n)\s*:?\s*([A-Za-z'-]{2,25}(?:\s+[A-Za-z'-]{2,25}){0,2})/i,

  // 3. nama saya / namaku
  /(?:^|\n|[.!?]\s*|(?:halo|hai|hallo|pagi|siang|sore|malam)\s*,?\s*)(?:nama\s*(?:saya|aku)?|namaku)\s*:?\s+([A-Za-z'-]{2,25}(?:\s+[A-Za-z'-]{2,25}){0,2})/i,

  // 4. saya / aku / gw / gue (must be anchored to line/sentence/greeting start)
  /(?:^|\n|[.!?]\s*|(?:halo|hai|hallo|pagi|siang|sore|malam)\s*,?\s*)(?:saya|aku|namaku|gw|gue)\s+([A-Za-z'-]{2,25}(?:\s+[A-Za-z'-]{2,25}){0,2})/i,

  // 5. dengan / perkenalkan (must be anchored to start of line/sentence/greeting to prevent matching mid-sentence prepositions like "tertarik dengan...")
  /(?:^|\n|[.!?]\s*|(?:halo|hai|hallo|pagi|siang|sore|malam)\s*,?\s*)(?:dengan|perkenalkan(?:\s*,?\s*(?:nama\s*(?:saya|aku)?|namaku|saya|aku))?)\s*:?\s+([A-Za-z'-]{2,25}(?:\s+[A-Za-z'-]{2,25}){0,2})/i,

  // 6. 1. Claudia (Numbered list format without "nama" label)
  /(?:^|\n)\s*1[.)]\s*([A-Za-z'-]{2,25}(?:\s+[A-Za-z'-]{2,25}){0,2})/i,

  // 7. 👤 Claudia (Emoji bullet without label)
  /(?:^|\n)\s*👤\s*([A-Za-z'-]{2,25}(?:\s+[A-Za-z'-]{2,25}){0,2})/i,
];

const NAME_STOP_WORDS = [
  "mau",
  "tanya",
  "buka",
  "booking",
  "saya",
  "adalah",
  "untuk",
  "dengan",
  "yang",
  "dari",
  "ke",
  "di",
  "dan",
  "atau",
  "ini",
  "itu",
  "bagaimana",
  "gimana",
  "kenapa",
  "kapan",
  "dimana",
  "siapa",
  "tanggal",
  "tgl",
  "tglnya",
  "tanggalnya",
  "jenis",
  "acara",
  "lokasi",
  "tempat",
  "venue",
  "alamat",
  "hp",
  "wa",
  "telepon",
  "email",
  "nomor",
  "pesanan",
  "budget",
  "harga",
  "pembayaran",
  "keterangan",
  "catatan",
  "item",
  "produk",
  "kak",
  "kakak",
  "min",
  "mimin",
  "mas",
  "mbak",
  "om",
  "tante",
  "sis",
  "bro",
  "pak",
  "bu",
  "halo",
  "hai",
  "pagi",
  "siang",
  "sore",
  "malam",
  "terima",
  "makasih",
  "info",
  "infonya",
  "ya",
  "dong",
  "sih",
  "nih",
  "oke",
  "ok",
  "sip",
  "siap",
  "wajib",
  "opsional",
  "dekor",
  "dekorasi",
  "pl",
  "pricelist",
  "katalog",
  "paket",
  "sewa",
  "rental",
  "lengkap",
  "contoh",
  "nikah",
  "nikahan",
  "pernikahan",
  "wedding",
  "lamaran",
  "tingjing",
  "sangjit",
  "akad",
  "resepsi",
  "siraman",
  "midodareni",
  "gedung",
  "rumah",
  "hotel",
  "ballroom",
  "resto",
  "restoran",
  "restaurant",
  "pemberkatan",
  "matrimony",
  // Cancel, negation, and handoff stop words:
  "gajadi",
  "gakjadi",
  "ga jadi",
  "gak jadi",
  "nggak jadi",
  "ngak jadi",
  "tidak jadi",
  "tidakjadi",
  "batal",
  "cancel",
  "skip",
  "tidak",
  "nggak",
  "ngak",
  "ga",
  "gak",
  "enggak",
  "engga",
  "ndak",
  "ora",
  "stop",
  "cukup",
  "selesai",
  "udah",
  "sudah",
  "belum",
  "blm",
  "terimakasih",
  "makasih",
  "makasi",
  "trims",
  "thanks",
  "thank",
  "thankyou",
  "sorry",
  "maaf",
  "admin",
  "cs",
  "orang",
  "manusia",
  "tes",
  "test",
  "testing",
  "cek",
  "ping",
  "pp",
  "p",
  "spill",
  "nanya",
  "bioqu",
  "bioquu",
  "bioqquu",
  "bioquuuu",
  "bio",
  "link",
  "tautan",
  "url",
  "web",
  "website",
  "via",
  "http",
  "https",
  "www",
  "com",
  "id",
  "co",
  "net",
  "me",
  "app",
  "iklan",
  "ads",
  "ig",
  "instagram",
  "tiktok",
  "fb",
  "facebook",
  "daftar",
  // Pronouns & conversational subjects:
  "aku",
  "kau",
  "gua",
  "gw",
  "gue",
  "ane",
  "kita",
  "kami",
  "kamu",
  "anda",
  "dia",
  "lu",
  "loe",
  "boss",
  "bos",
  // Action verbs & intention (prevents "Kak Butuh", "Kak Pengen", "Kak Cari", etc.):
  "bisa",
  "dapat",
  "kalo",
  "kalau",
  "berapa",
  "ingin",
  "pengen",
  "pengin",
  "kepengen",
  "kepingin",
  "butuh",
  "membutuhkan",
  "perlu",
  "memerlukan",
  "cari",
  "mencari",
  "minat",
  "berminat",
  "tertarik",
  "penasaran",
  "suka",
  "rencana",
  "merencanakan",
  "pesan",
  "order",
  "sewa",
  "rental",
  "beli",
  "akan",
  "bakal",
  "hendak",
  "niat",
  "berniat",
  "bermaksud",
  "harap",
  "berharap",
  "mohon",
  "tolong",
  "minta",
  "bantu",
  "bantuan",
  "kasih",
  "beri",
  "kirim",
  "tau",
  "tahu",
  "ketemu",
  "lihat",
  "liat",
  "nonton",
  "baca",
  "dengar",
  "coba",
  "nyoba",
  "pilih",
  "ambil",
  "hubungi",
  "kontak",
  "chat",
  // Time & relative states:
  "lagi",
  "sedang",
  "baru",
  "telah",
  "masih",
  "sempat",
  "lusa",
  "kemarin",
  "dulu",
  "pas",
  "waktu",
  "saat",
  "ketika",
  "depan",
  "belakang",
  "lalu",
  "skrg",
  // Relative locations & particles:
  "sini",
  "disini",
  "situ",
  "disitu",
  "sana",
  "disana",
  "daerah",
  "aja",
  "saja",
  "deh",
  "kan",
  "kok",
  "loh",
  "lho",
  "lah",
  "kah",
  "pun",
  "pula",
  "banget",
  "bgt",
  "sekali",
  "terlalu",
  "agak",
  "sedikit",
  "banyak",
  "kurang",
  "lebih",
  "kira",
  "sekitar",
  "sama",
  "buat",
  "pada",
  "tentang",
  "soal",
  "mengenai",
  "tapi",
  "tetapi",
  "namun",
  "karena",
  "sebab",
  "sehingga",
  "cuma",
  "hanya",
  "sekedar",
  "iseng",
  // Business, media & transaction terms:
  "portofolio",
  "portfolio",
  "brosur",
  "layanan",
  "jasa",
  "produk",
  "foto",
  "video",
  "hasil",
  "review",
  "testimoni",
  "kantor",
  "biaya",
  "tarif",
  "ongkos",
  "diskon",
  "promo",
  "dp",
  "bayar",
  "lunas",
  "kirimkan",
  "berikan",
  "tolongkan",
  "jelaskan",
  "konsultasi",
  // False positive indicators:
  "anonim",
  "anonymous",
  "rahasia",
  "user",
  "customer",
  "guest",
  "none",
  "null",
  "undefined",
  "nama",
  // Agency digital & project inquiry terms:
  "landing",
  "page",
  "landingpage",
  "company",
  "profile",
  "compro",
  "toko",
  "online",
  "ecommerce",
  "olshop",
  "otomasi",
  "otomatisasi",
  "automation",
  "automasi",
  "bisnis",
  "buat",
  "bikin",
  "deadline",
  "referensi",
  "kebutuhan",
  "juta",
  "jt",
  "ribu",
  "rb",
  "bulan",
  "minggu",
  "tahun",
];

const LOCATIONS = [
  "jakarta",
  "bandung",
  "surabaya",
  "bekasi",
  "tangerang",
  "depok",
  "bogor",
  "semarang",
  "yogyakarta",
  "jogja",
  "malang",
  "solo",
  "medan",
  "makassar",
  "bali",
  "denpasar",
  "palembang",
  "batam",
  "pekanbaru",
  "manado",
  "cibubur",
  "bsd",
  "serpong",
  "pondok indah",
  "kelapa gading",
  "pik",
  "kemang",
  "cilandak",
  "menteng",
  "senayan",
  "kuningan",
  "sudirman",
];

// ─── Helper: Escape Regex ───
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks if the message text contains an explicit form line corresponding to field.label or field.key,
 * e.g. "👤 *Nama* (wajib) _(Nama lengkap)_: Claudia"
 *      "💒 *Jenis Acara* (wajib) _(Wedding / Lamaran)_: Wedding"
 *      "🏛️ *Tempat / Venue* (wajib) _(Gedung / Rumah)_: Rumah"
 *      "📅 *Tanggal Acara* (opsional) _(contoh: 20 Oktober 2026)_: 19 Oktober 2026"
 */
function extractExplicitFormLine(
  text: string,
  field: BotField,
): string | undefined {
  const labelLower = field.label.toLowerCase();
  const keyLower = field.key.toLowerCase().replace(/_/g, " ");
  const labelWords = field.label
    .toLowerCase()
    .split(/[\s/()]+/)
    .filter((w) => w.length >= 3);

  // Line-by-line check using the last outer colon/equal separator
  const lines = text.split(/[\n\r]+/);
  for (const line of lines) {
    const lastColonIdx = line.lastIndexOf(":");
    const lastEqualsIdx = line.lastIndexOf("=");
    const splitIdx = Math.max(lastColonIdx, lastEqualsIdx);

    if (splitIdx > 0) {
      const leftPart = line.substring(0, splitIdx).toLowerCase();
      const rightPart = line.substring(splitIdx + 1).trim();

      const isMatch =
        leftPart.includes(labelLower) ||
        leftPart.includes(keyLower) ||
        (labelWords.length > 0 && labelWords.some((w) => leftPart.includes(w)));

      if (isMatch && rightPart.length > 0) {
        return rightPart;
      }
    }
  }

  const labelEscaped = escapeRegex(field.label);
  const keyEscaped = escapeRegex(field.key.replace(/_/g, " "));
  const labelWordPattern = labelWords.map(escapeRegex).join("|");

  // Fallback regex pattern matching
  const patterns = [
    new RegExp(
      `(?:^|\\n)\\s*(?:[^\\w\\n\\r*]{0,4}\\s*)?(?:\\d+[.)]\\s*)?\\*?(?:${labelEscaped}|${labelWordPattern})\\b.*?(?::|=|\\s-\\s)\\s*([^\\n\\r]+)`,
      "i",
    ),
    new RegExp(
      `(?:^|\\n)\\s*(?:[^\\w\\n\\r*]{0,4}\\s*)?(?:\\d+[.)]\\s*)?\\*?${keyEscaped}\\b.*?(?::|=|\\s-\\s)\\s*([^\\n\\r]+)`,
      "i",
    ),
  ];

  for (const pat of patterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      const val = m[1].trim();
      if (val.length > 0) return val;
    }
  }
  return undefined;
}

/**
 * Check if a word is a stop word or derived from a stop word with Indonesian affixes/suffixes
 */
export function isStopWord(w: string): boolean {
  const clean = w.toLowerCase().replace(/[^a-z]/g, "");
  if (!clean || clean.length < 2) return true;
  if (NAME_STOP_WORDS.includes(clean)) return true;

  // Indonesian common suffixes: -nya, -ku, -mu, -kan, -an, -i
  if (clean.endsWith("nya") && clean.length > 5 && NAME_STOP_WORDS.includes(clean.slice(0, -3))) return true;
  if (clean.endsWith("ku") && clean.length > 4 && NAME_STOP_WORDS.includes(clean.slice(0, -2))) return true;
  if (clean.endsWith("mu") && clean.length > 4 && NAME_STOP_WORDS.includes(clean.slice(0, -2))) return true;
  if (clean.endsWith("kan") && clean.length > 5 && NAME_STOP_WORDS.includes(clean.slice(0, -3))) return true;
  if (clean.endsWith("an") && clean.length > 4 && NAME_STOP_WORDS.includes(clean.slice(0, -2))) return true;
  if (clean.endsWith("i") && clean.length > 4 && NAME_STOP_WORDS.includes(clean.slice(0, -1))) return true;

  return false;
}

/**
 * Clean and format person name, stripping emojis and stop words
 */
function cleanExtractedName(raw: string): string | undefined {
  if (!raw) return undefined;
  const firstPart = raw.split(/[\n\r:,]/)[0].trim();

  // If text contains URL, domain extension, path slash, or bio link, it is NEVER a person's name
  if (/https?:\/\/|\.id\b|\.com\b|\.me\b|\.co\b|\.link\b|www\.|\/|bioqu|linktr/i.test(firstPart)) {
    return undefined;
  }

  const rawWords = firstPart
    .split(/\s+/)
    .map((w) => w.toLowerCase().replace(/[^a-z]/g, ""))
    .filter(Boolean);
  if (rawWords.length === 0) return undefined;

  // Stop scanning as soon as we encounter a stop word or sentence keyword (e.g. "Claudia mau tanya" -> "Claudia", "butuh dekor" -> none)
  const nameWords: string[] = [];
  for (const w of rawWords) {
    if (isStopWord(w)) {
      break; // Stop at first stop word / conversational verb!
    }
    if (w.length >= 2) {
      nameWords.push(w);
    }
  }

  // A valid human name is 1 to 3 words
  if (nameWords.length >= 1 && nameWords.length <= 3) {
    const cleanName = nameWords.join(" ");
    return cleanName.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return undefined;
}

// ─── Lightweight Levenshtein Distance for Typo Detection ───

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= b.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // deletion
        matrix[i][j - 1] + 1, // insertion
        matrix[i - 1][j - 1] + cost, // substitution
      );
    }
  }
  return matrix[a.length][b.length];
}

const GREETING_OR_CONVERSATIONAL_WORDS = [
  "halo",
  "hallo",
  "hello",
  "hai",
  "helo",
  "admin",
  "min",
  "kak",
  "kakak",
  "bro",
  "sis",
  "selamat",
  "pagi",
  "siang",
  "sore",
  "malam",
  "assalamualaikum",
  "info",
  "tanya",
  "minta",
  "boleh",
  "bisa",
  "tolong",
  "mau",
  "dong",
  "ya",
  "pesan",
  "katalog",
  "pricelist",
  "dekor",
  "dekorasi",
  "paket",
  "biaya",
  "harga",
  "kontak",
  "hubungi",
];

/**
 * Fuzzy check if text word matches target keyword (tolerating typos)
 * e.g. "Engagnment" -> matches "Engagement"
 */
function isFuzzyMatch(textWord: string, targetKeyword: string): boolean {
  const w = textWord.toLowerCase().trim();
  const k = targetKeyword.toLowerCase().trim();

  if (w === k) return true;

  // If text word is a common greeting or conversational word, do NOT fuzzy match against domain keywords
  if (
    GREETING_OR_CONVERSATIONAL_WORDS.includes(w) &&
    !GREETING_OR_CONVERSATIONAL_WORDS.includes(k)
  ) {
    return false;
  }

  // Allow substring match only if keyword is at least 4 chars and word is not a greeting
  if (k.length >= 4 && (w.includes(k) || (w.length >= 5 && k.includes(w)))) {
    return true;
  }

  // Apply Levenshtein fuzzy matching for words >= 4 characters to allow common 1-letter typos
  // (e.g. "rmah" -> "rumah", "nikh" -> "nikah", "lmaran" -> "lamaran")
  if (w.length >= 4 && k.length >= 4) {
    const maxLen = Math.max(w.length, k.length);
    const dist = levenshteinDistance(w, k);
    // Allow up to 2 typos for words >= 7 chars, or 1 typo for words 4-6 chars
    const maxAllowedDist = maxLen >= 7 ? 2 : 1;
    if (dist <= maxAllowedDist) return true;
  }
  return false;
}

// ─── Core extraction ───

export interface LeadData {
  field_values: Record<string, string>; // { field_key: extracted_value }
  is_complete: boolean; // all required fields filled
  missing_fields: string[]; // list of missing required field keys
}

/**
 * Extract one field's value from a single message text.
 */
export function extractFieldValue(text: string, field: BotField): string | undefined {
  const lower = text.toLowerCase();

  switch (field.type) {
    case "keyword": {
      let keywordsMap = field.keywords;
      if (!keywordsMap || Object.keys(keywordsMap).length === 0) {
        if (field.placeholder) {
          const parts = field.placeholder
            .split(/[\/,|]+/)
            .map((p) => p.trim())
            .filter(Boolean);
          if (parts.length > 0) {
            keywordsMap = {};
            for (const p of parts) {
              keywordsMap[p] = [p.toLowerCase()];
            }
          }
        }
      }
      if (!keywordsMap) return undefined;

      const explicit = extractExplicitFormLine(text, field);
      const targetText = explicit ? explicit.toLowerCase() : lower;
      const words = targetText
        .split(/[\s:,\-._/\n\r]+/)
        .filter((w) => w.length >= 3);

      for (const [value, keywords] of Object.entries(keywordsMap)) {
        // 1. Direct substring match
        if (keywords.some((k) => targetText.includes(k.toLowerCase()))) {
          return value;
        }
        // 2. Typo-tolerant Fuzzy match word-by-word against keywords
        for (const kw of keywords) {
          if (words.some((word) => isFuzzyMatch(word, kw))) {
            return value;
          }
        }
      }

      // If explicit line didn't yield a match, fallback to searching the whole message
      if (explicit) {
        const allWords = lower
          .split(/[\s:,\-._/\n\r]+/)
          .filter((w) => w.length >= 3);
        for (const [value, keywords] of Object.entries(keywordsMap)) {
          if (keywords.some((k) => lower.includes(k.toLowerCase()))) {
            return value;
          }
          for (const kw of keywords) {
            if (allWords.some((word) => isFuzzyMatch(word, kw))) {
              return value;
            }
          }
        }
      }
      return undefined;
    }

    case "select": {
      // 1. If select field has keywords configured, check keywords first (including typo fuzzy match)
      if (field.keywords && Object.keys(field.keywords).length > 0) {
        const explicit = extractExplicitFormLine(text, field);
        const targetText = explicit ? explicit.toLowerCase() : lower;
        const words = targetText
          .split(/[\s:,\-._/\n\r]+/)
          .filter((w) => w.length >= 3);

        for (const [value, keywords] of Object.entries(field.keywords)) {
          if (keywords.some((k) => targetText.includes(k.toLowerCase()))) {
            return value;
          }
          for (const kw of keywords) {
            if (words.some((word) => isFuzzyMatch(word, kw))) {
              return value;
            }
          }
        }
      }

      let optionsList = field.options;
      if (!optionsList || optionsList.length === 0) {
        if (field.placeholder) {
          optionsList = field.placeholder
            .split(/[\/,|]+/)
            .map((p) => p.trim())
            .filter(Boolean);
        }
      }
      if (!optionsList || optionsList.length === 0) return undefined;
      const explicit = extractExplicitFormLine(text, field);
      const targetText = explicit ? explicit.toLowerCase() : lower;
      for (const opt of optionsList) {
        if (targetText.includes(opt.toLowerCase())) {
          return opt;
        }
      }

      // 2. Fuzzy match against options
      const words = targetText
        .split(/[\s:,\-._/\n\r]+/)
        .filter((w) => w.length >= 3);
      for (const opt of optionsList) {
        const optWords = opt.toLowerCase().split(/[\s/()]+/).filter((w) => w.length >= 3);
        if (words.some((w) => optWords.some((ow) => isFuzzyMatch(w, ow)))) {
          return opt;
        }
      }

      if (explicit) {
        for (const opt of optionsList) {
          if (lower.includes(opt.toLowerCase())) {
            return opt;
          }
        }
      }
      return undefined;
    }

    case "date": {
      const explicit = extractExplicitFormLine(text, field);
      if (explicit) {
        const parsed = parseIndonesianDate(explicit);
        if (parsed) return parsed;
      }
      return parseIndonesianDate(text);
    }

    case "location": {
      const explicit = extractExplicitFormLine(text, field);
      const targetText = explicit ? explicit.toLowerCase() : lower;
      for (const loc of LOCATIONS) {
        if (targetText.includes(loc)) {
          return loc.replace(/\b\w/g, (c) => c.toUpperCase());
        }
      }
      if (explicit) {
        for (const loc of LOCATIONS) {
          if (lower.includes(loc)) {
            return loc.replace(/\b\w/g, (c) => c.toUpperCase());
          }
        }
        if (explicit.length >= 3 && explicit.length <= 60) {
          return explicit.replace(/\b\w/g, (c) => c.toUpperCase());
        }
      }
      return undefined;
    }

    case "text": {
      // Name extraction (special case: "text" field with key "name" or "contact_name")
      if (field.key === "name" || field.key === "contact_name") {
        // 1. Check explicit form line first (e.g. "👤 Nama (wajib): Claudia")
        const explicit = extractExplicitFormLine(text, field);
        if (explicit) {
          const cleaned = cleanExtractedName(explicit);
          if (cleaned) return cleaned;
        }

        // 2. Check regex patterns
        for (const pat of NAME_PATTERNS) {
          const m = text.match(pat);
          if (m && m[1]) {
            const cleaned = cleanExtractedName(m[1]);
            if (cleaned) return cleaned;
          }
        }

        // 3. Freeform line-by-line check (e.g. "Claudia\nWedding\nSby" or standalone "claudia")
        const trimmed = text.trim();
        const lines = trimmed
          .split(/[\n\r]+/)
          .map((l) => l.trim())
          .filter(Boolean);

        for (const line of lines) {
          // Skip if line contains numbers, colons, emojis, slashes, or is too long/short
          if (/\d/.test(line) || line.includes(":") || line.includes("/") || line.includes(".") || line.length > 35 || line.length < 2)
            continue;

          // Skip if line has more than 3 words (names are at most 3 words, sentences have more)
          if (line.trim().split(/\s+/).length > 3)
            continue;

          // Skip if line looks like a link, domain, or bio link
          if (/https?:\/\/|\.id\b|\.com\b|\.me\b|\.co\b|\.link\b|www\.|\/|bioqu|linktr/i.test(line))
            continue;

          const lineLower = line.toLowerCase().replace(/[^a-z]/g, "");

          // Skip if line matches greetings, inquiries, testing, or stop words
          if (GREETING_WORDS.some((gw) => lineLower === gw || lineLower.startsWith(gw + ' ') || lineLower.endsWith(' ' + gw)))
            continue;

          if (isStopWord(lineLower))
            continue;

          // Skip if line parses as date
          if (parseIndonesianDate(line)) continue;

          // Skip if line matches city location
          if (LOCATIONS.some((loc) => lineLower.includes(loc)))
            continue;

          const cleaned = cleanExtractedName(line);
          if (cleaned && !isStopWord(cleaned.toLowerCase()) && !GREETING_WORDS.includes(cleaned.toLowerCase())) {
            return cleaned;
          }
        }

        return undefined;
      }

      // Generic text field:
      const explicit = extractExplicitFormLine(text, field);
      if (explicit) return explicit.trim();
      if (text.length <= 80 && !text.includes("\n")) return text.trim();
      return undefined;
    }

    default:
      return undefined;
  }
}

/**
 * Check if a message is a pure greeting (no data content).
 */
export function isGreeting(text: string, fields: BotField[]): boolean {
  const lower = text.toLowerCase().trim();
  if (!lower) return false;

  // 1. Check if message contains explicit form line or explicit name pattern
  for (const field of fields) {
    if (extractExplicitFormLine(text, field)) return false;
    if (
      (field.key === "name" || field.key === "contact_name") &&
      NAME_PATTERNS.some((p) => p.test(text))
    )
      return false;
  }

  // 2. Check if words in message contain greeting/test keywords
  const words = lower.split(/[\s,!.?_/-]+/).filter(Boolean);
  const hasGreetingWord = words.some((w) => GREETING_WORDS.includes(w));
  if (hasGreetingWord && lower.length <= 80 && !text.includes('\n')) {
    return true;
  }

  // 3. Short 1-2 word opening phrases (<= 25 chars without colons, digits, or linebreaks)
  if (lower.length <= 25 && !text.includes(':') && !/\d/.test(text) && !text.includes('\n')) {
    return true;
  }

  return false;
}

/**
 * Extract all fields from a single message.
 */
export function extractFromText(
  text: string,
  fields: BotField[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const field of fields) {
    const val = extractFieldValue(text, field);
    if (val) result[field.key] = val;
  }
  return result;
}

/**
 * Accumulate lead data from conversation history + existing DB data.
 */
export function accumulateLeadData(
  history: Array<{ role: string; content: string }>,
  currentMessage: string,
  fields: BotField[],
  existingData: Record<string, string> = {},
): LeadData {
  const accumulated: Record<string, string> = { ...existingData };

  // If this is the start of a conversation and the current message is a greeting/test, do not extract any field values
  if (history.length <= 1 && Object.keys(existingData).length === 0 && isGreeting(currentMessage, fields)) {
    return {
      field_values: {},
      is_complete: false,
      missing_fields: fields.filter(f => f.required).map(f => f.key),
    };
  }

  // Extract backwards from history (older to newer)
  for (const item of history) {
    if (item.role === "user" && item.content) {
      // Do not extract names/data from pure greetings or trigger-only messages in history!
      if (isGreeting(item.content, fields)) continue;

      const extracted = extractFromText(item.content, fields);
      for (const [k, v] of Object.entries(extracted)) {
        if (v) accumulated[k] = v;
      }
    }
  }

  // Current message (highest priority)
  const current = extractFromText(currentMessage, fields);
  for (const [k, v] of Object.entries(current)) {
    if (v) {
      // If name is already established from history, only overwrite if current message explicitly has "nama" label
      if ((k === "name" || k === "contact_name") && accumulated[k]) {
        const nameField = fields.find((f) => f.key === k);
        const hasExplicitName = nameField ? extractExplicitFormLine(currentMessage, nameField) : null;
        const hasPatternName = NAME_PATTERNS.some((p) => p.test(currentMessage));
        if (!hasExplicitName && !hasPatternName) {
          continue;
        }
      }
      accumulated[k] = v;
    }
  }

  // Apply defaults for missing fields that have default_value
  for (const field of fields) {
    if (!accumulated[field.key] && field.default_value) {
      const nameKey = fields.find(
        (f) => f.key === "name" || f.key === "contact_name",
      )?.key;
      const hasName = nameKey ? !!accumulated[nameKey] : true;
      const requiredKeys = fields
        .filter((f) => f.required && f.key !== nameKey)
        .map((f) => f.key);
      const hasAnyRequired = requiredKeys.some((k) => !!accumulated[k]);
      if (hasName && hasAnyRequired) {
        const defVal = field.default_value === "Belum pasti" ? "Belum Dikonfirmasi" : field.default_value;
        accumulated[field.key] = defVal;
      }
    }
  }

  // Determine package: join of all "select"/"keyword" field values
  const selectValues = fields
    .filter(
      (f) =>
        (f.type === "keyword" || f.type === "select") && accumulated[f.key],
    )
    .map((f) => accumulated[f.key]);
  const pkg = selectValues.length > 0 ? selectValues.join(" + ") : undefined;
  if (pkg) accumulated._package = pkg;

  // Check completeness
  const missing_fields = fields
    .filter((f) => f.required && !accumulated[f.key])
    .map((f) => f.key);
  const is_complete = missing_fields.length === 0;

  return { field_values: accumulated, is_complete, missing_fields };
}

// ─── Date parser ───

function parseIndonesianDate(text: string): string | undefined {
  const lower = text.toLowerCase();

  const isoMatch = lower.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const d = new Date(
      parseInt(isoMatch[1]),
      parseInt(isoMatch[2]) - 1,
      parseInt(isoMatch[3]),
    );
    if (!isNaN(d.getTime()))
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }

  const slashMatch = lower.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (slashMatch) {
    const d = new Date(
      parseInt(slashMatch[3]),
      parseInt(slashMatch[2]) - 1,
      parseInt(slashMatch[1]),
    );
    if (!isNaN(d.getTime()))
      return `${slashMatch[3]}-${slashMatch[2].padStart(2, "0")}-${slashMatch[1].padStart(2, "0")}`;
  }

  for (const [monthName, monthNum] of Object.entries(MONTH_NAMES)) {
    const pattern = new RegExp(`(\\d{1,2})\\s+${monthName}(\\s+(\\d{4}))?`);
    const m = lower.match(pattern);
    if (m) {
      const day = parseInt(m[1]);
      const year = m[3] ? parseInt(m[3]) : new Date().getFullYear();
      const d = new Date(year, monthNum - 1, day);
      if (!isNaN(d.getTime())) {
        return `${year}-${String(monthNum).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      }
    }
  }

  return undefined;
}
