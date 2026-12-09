import { NextRequest, NextResponse } from "next/server";

/**
 * POST /api/guardrail — Chatin Guardrail Layer v2 (Hybrid: Rule + LLM)
 *
 * Validates draft replies from chat-engine before sending to customer.
 *
 * Layer 1 (rule-based, 0ms, free): 6 keyword/regex checks
 *   1. Cancel intent
 *   2. Admin handoff
 *   3. Off-topic questions
 *   4. Name false positive
 *   5. Repeat detection
 *   6. Entity acknowledgment
 *
 * Layer 2 (LLM context, ~1-2s, token cost): MiMo deep context check
 *   - Only runs if Layer 1 found nothing
 *   - Catches ambiguous cases: Javanese dialect as name,
 *     cancel intent hidden in slang, off-topic disguised in long sentences
 *   - 3s timeout, fallback valid=true (never block on LLM failure)
 *
 * PURE VALIDATION — does NOT send any WhatsApp messages.
 */

// ─── LLM config ───
const MIMO_BASE_URL =
  process.env.MIMO_BASE_URL || "http://154.26.131.186:20128/v1";
const MIMO_API_KEY = process.env.MIMO_API_KEY || "";
// const rawModel = process.env.MIMO_MODEL || 'mimo/mimo-v2.5'
const MIMO_MODEL = process.env.MIMO_MODEL;
const LLM_TIMEOUT_MS = 30000;

// ─── Dialect / slang keyword maps ───
const DIALECT_KEYWORDS: Record<string, Record<string, string[]>> = {
  event_type: {
    Wedding: [
      "nikah",
      "wedding",
      "resepsi",
      "akad",
      "menikah",
      "pernikahan",
      "rabi",
      "rabine",
      "nikahan",
      "nikahane",
      "manten",
      "mantenan",
      "walimah",
      "walimatul",
      "pemberkatan",
      "matrimony",
      "ijab",
      "unduh mantu",
      "ngunduh mantu",
      "intimate wedding",
    ],
    Engagement: [
      "lamaran",
      "engagement",
      "tunangan",
      "melamar",
      "siraman",
      "tingjing",
      "sangjit",
      "teapai",
      "tea pai",
      "seserahan",
      "hantaran",
      "midodareni",
      "pengajian",
      "bridal shower",
    ],
  },
  venue_type: {
    Gedung: [
      "gedung",
      "hall",
      "ballroom",
      "masjid",
      "convention",
      "aula",
      "villa",
      "palace",
      "clubhouse",
      "indoor",
      "function hall",
      "ruang serbaguna",
    ],
    Hotel: [
      "hotel",
      "resort",
      "penginapan",
      "losmen",
      "homestay",
      "guest house",
      "guesthouse",
    ],
    Resto: [
      "resto",
      "restoran",
      "restaurant",
      "cafe",
      "kafe",
      "gallery",
      "pavilion",
    ],
    Rumah: [
      "rumah",
      "halaman",
      "garasi",
      "home",
      "kediaman",
      "outdoor",
      "taman",
      "garden",
      "pool",
      "poolside",
      "rooftop",
      "pantai",
      "beach",
      "kebun",
      "oma",
      "omah",
      "omahku",
      "omahku dewe",
      "nang oma",
      "nang omah",
      "sing omah",
      "grahan",
      "papan",
    ],
  },
};

// ─── Name extraction false-positive words ───
const NAME_FALSE_POSITIVES = new Set([
  "terimakasih",
  "terimakasih2",
  "terimakasihh",
  "makasihh",
  "thanks",
  "thank",
  "thankyou",
  "trims",
  "trmksh",
  "baik",
  "baiknya",
  "baiklah",
  "tentu",
  "mohon",
  "tolong",
  "bisa",
  "belum",
  "sudah",
  "maaf",
  "sorry",
  "mantap",
  "keren",
  "bagus",
  "noted",
  "done",
  "skip",
  "lanjut",
  "semua",
  "nanti",
  "sekarang",
  "besok",
  "kalo",
  "kalau",
  "jadi",
  "oke",
  "ok",
  "sip",
  "siap",
  "halo",
  "hai",
  "pagi",
  "siang",
  "sore",
  "malam",
  "kak",
  "min",
  "admin",
  "info",
  "tanya",
  "harga",
  "dong",
  "ya",
  "nih",
  "sih",
  "dekor",
  "dekorasi",
  "wedding",
  "nikah",
  "lamaran",
  "gedung",
  "rumah",
  "rabi",
  "oma",
  "omah",
  "candi",
  "sidoarjo",
  "surabaya",
  "malang",
  "gresik",
  "mojokerto",
  "tes",
  "test",
  "testing",
  "cek",
  "ping",
  "pp",
  "p",
  "spill",
  "nanya",
  "gajadi",
  "gakjadi",
  "batal",
  "cancel",
  "bioqu",
  "bioquu",
  "bioqquu",
  "link",
  "url",
  "web",
  "via",
  "http",
  "https",
  "www",
  "com",
  "id",
  "dot",
  // Agency digital keywords:
  "landing",
  "page",
  "landingpage",
  "company",
  "profile",
  "compro",
  "toko",
  "online",
  "ecommerce",
  "otomasi",
  "otomatisasi",
  "automation",
  "website",
  "bisnis",
  "budget",
  "deadline",
  "referensi",
]);

// ─── Cancel / stop intent regexes ───
const CANCEL_PATTERNS: RegExp[] = [
  /\b(?:gak|ga|nggak|ngak|tidak)\s*jadi\b/i,
  /\b(?:batal|batalkan|cancel)\b/i,
  /\b(?:stop\s+bot|berhenti|cukup\s+ya|sudah\s+cukup)\b/i,
  /\b(?:udah|sudah)\s*(?:dapet|dapat|ada|nemu)\s*(?:vendor|dekor|tempat|lain)\b/i,
  /\b(?:ga|gak|tidak|nggak)\s*(?:usah|perlu)\s+(?:lanjut|chat|hubungi)\b/i,
];

// ─── Admin handoff trigger regexes ───
const ADMIN_HANDOFF_PATTERNS: RegExp[] = [
  /\b(?:bicara|ngomong|chat|hubungi|kontak|telepon|telpon)\s+(?:sama|ke|dengan)?\s*(?:admin|cs|manusia|orang|staf|staff|operator)\b/i,
  /\b(?:mau|pengen|butuh|minta)\s+(?:ngomong|bicara|chat)?\s*(?:sama|ke|dengan)?\s*(?:admin|cs|manusia|orang asli|staff|staf|operator)\b/i,
  /\b(?:panggilkan|sambungkan|alihkan)\s+(?:ke\s+)?(?:admin|cs|manusia|orang)\b/i,
  /\b(?:bukan\s+bot|jangan\s+bot|gamau\s+bot|ga\s+mau\s+bot|bosen\s+bot|ini\s+bot\s+ya)\b/i,
  /\b(?:admin|cs)\s+(?:asli|manusia)\b/i,
  /\b(?:orang|manusia)\s+asli\b/i,
];

// ─── Common question patterns (off-topic from form flow) ───
const OFF_TOPIC_PATTERNS = [
  { pattern: /harga\s*(berapa|nya|an|dong|sih|kah)?/i, intent: "ask_price" },
  { pattern: /biaya\s*(berapa|nya|an|dong)?/i, intent: "ask_price" },
  { pattern: /berapa\s*(harga|biaya|tarif|ongkos|cost)/i, intent: "ask_price" },
  { pattern: /lokasi\s*(dimana|mana|nya|dong)?/i, intent: "ask_location" },
  { pattern: /alamat\s*(dimana|mana|nya|lengkap)?/i, intent: "ask_location" },
  {
    pattern: /dimana\s*(alamat|lokasi|kantor|tempat)/i,
    intent: "ask_location",
  },
  {
    pattern: /portofolio|portfolio|contoh\s*hasil|galeri/i,
    intent: "ask_portfolio",
  },
  { pattern: /buka\s*(jam|hari|kapan)/i, intent: "ask_hours" },
  { pattern: /jam\s*(berapa|operasional|buka|tutup)/i, intent: "ask_hours" },
  {
    pattern: /kontak\s*(wa|whatsapp|hp|telepon|phone)/i,
    intent: "ask_contact",
  },
  { pattern: /promo|diskon|potongan|cashback/i, intent: "ask_promo" },
  {
    pattern:
      /dp|down\s*payment|cicilan|kredit|bayar\s*(gimana|bagaimana|dimana)/i,
    intent: "ask_payment",
  },
];

interface GuardrailRequest {
  user_message: string;
  draft_reply: string;
  chat_history?: Array<{ role: string; content: string }>;
  lead_data?: Record<string, string>;
  bot_rules?: {
    business_name?: string;
    fields?: Array<{
      key: string;
      label: string;
      type: string;
      required: boolean;
      keywords?: Record<string, string[]>;
    }>;
    pricelist_links?: Record<string, string>;
  };
}

interface GuardrailResponse {
  valid: boolean;
  reason?: string;
  corrected_reply?: string;
  extracted_entities?: Record<string, string>;
  intent?: string;
  confidence?: number;
}

function extractEntitiesFromMessage(message: string): Record<string, string> {
  const lower = message.toLowerCase();
  const entities: Record<string, string> = {};

  // Extract event_type
  for (const [value, keywords] of Object.entries(DIALECT_KEYWORDS.event_type)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      entities.event_type = value;
      break;
    }
  }

  // Extract venue_type
  for (const [value, keywords] of Object.entries(DIALECT_KEYWORDS.venue_type)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      entities.venue_type = value;
      break;
    }
  }

  // Extract date (Indonesian format)
  const monthMap: Record<string, string> = {
    januari: "01",
    februari: "02",
    maret: "03",
    april: "04",
    mei: "05",
    juni: "06",
    juli: "07",
    agustus: "08",
    september: "09",
    oktober: "10",
    november: "11",
    desember: "12",
    jan: "01",
    feb: "02",
    mar: "03",
    apr: "04",
    jun: "06",
    jul: "07",
    agu: "08",
    agus: "08",
    sep: "09",
    okt: "10",
    nov: "11",
    des: "12",
  };
  const dateMatch = lower.match(
    /(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|agus|sep|okt|nov|des)\s*(\d{4})?/,
  );
  if (dateMatch) {
    const day = dateMatch[1].padStart(2, "0");
    const month = monthMap[dateMatch[2]] || "01";
    const year = dateMatch[3] || new Date().getFullYear().toString();
    entities.event_date = `${year}-${month}-${day}`;
  }

  // Extract location (common Indonesian cities)
  const cities = [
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
    "sidoarjo",
    "gresik",
    "mojokerto",
    "lamongan",
    "tuban",
    "bojonegoro",
    "bali",
    "denpasar",
    "medan",
    "makassar",
    "palembang",
    "batam",
  ];
  for (const city of cities) {
    if (lower.includes(city)) {
      entities.location = city.charAt(0).toUpperCase() + city.slice(1);
      break;
    }
  }

  return entities;
}

function detectIntent(message: string): string {
  const lower = message.toLowerCase().trim();

  // Cancel intent
  if (CANCEL_PATTERNS.some((p) => p.test(message))) return "cancel";

  // Admin handoff
  if (ADMIN_HANDOFF_PATTERNS.some((p) => p.test(message)))
    return "admin_handoff";

  // Off-topic questions
  for (const { pattern, intent } of OFF_TOPIC_PATTERNS) {
    if (pattern.test(message)) return intent;
  }

  // Greeting
  const greetingWords = [
    "halo",
    "hi",
    "hello",
    "hai",
    "hey",
    "pagi",
    "siang",
    "sore",
    "malam",
    "selamat",
    "permisi",
    "assalam",
    "p ",
  ];
  if (greetingWords.some((g) => lower.startsWith(g) || lower === g))
    return "greeting";

  // Thank you / acknowledgment
  if (
    /^(ok|oke|sip|siap|baik|noted|terima\s*kasih|makasih|thanks|mantap|bagus|keren)/.test(
      lower,
    )
  )
    return "acknowledgment";

  // Providing data (has entities)
  const entities = extractEntitiesFromMessage(message);
  if (Object.keys(entities).length > 0) return "providing_data";

  return "unknown";
}

function isNameFalsePositive(name: string): boolean {
  if (!name) return false;
  const lower = name.toLowerCase().trim();
  if (/https?:|\.id|\.com|\.net|\.org|\.me|\.link|\/|bioqu/i.test(lower))
    return true;
  const clean = lower.replace(/[^a-z\s]/g, "").trim();
  const words = clean.split(/\s+/);
  return (
    words.every((w) => NAME_FALSE_POSITIVES.has(w)) ||
    words.some((w) => ["bioqu", "bioquu", "url", "link"].includes(w))
  );
}

function isDraftRepeatingHistory(
  draft: string,
  history: Array<{ role: string; content: string }>,
): boolean {
  if (!history || history.length === 0) return false;
  const recentBotMessages = history
    .filter((h) => h.role === "assistant" || h.role === "bot")
    .slice(-3)
    .map((h) => h.content.trim());

  // Check if draft is identical or very similar to any recent bot message
  return recentBotMessages.some((prev) => {
    if (prev === draft) return true;
    // Check if >70% overlap (simple similarity)
    const shorter = prev.length < draft.length ? prev : draft;
    const longer = prev.length < draft.length ? draft : prev;
    if (shorter.length < 20) return false;
    return longer.includes(
      shorter.substring(0, Math.floor(shorter.length * 0.7)),
    );
  });
}

function buildCorrectedReply(
  intent: string,
  entities: Record<string, string>,
  leadData: Record<string, string>,
  businessName: string,
  botRules?: GuardrailRequest["bot_rules"],
): string {
  const name = leadData?.name || leadData?.contact_name || "";

  switch (intent) {
    case "cancel":
      return `Baik Kak, tidak apa-apa 😊\nKalau butuh info lagi nanti, silakan chat kembali ya!`;

    case "admin_handoff":
      return ""; // empty = handover to admin

    case "ask_price": {
      const links = botRules?.pricelist_links || {};
      const linkEntries = Object.entries(links).filter(([, url]) =>
        Boolean(url),
      );
      if (linkEntries.length > 0) {
        const [title, url] = linkEntries[0];
        return `Untuk info harga, Kakak bisa cek katalog kami di sini ya:\n📄 ${title}\n${url}\n\nAda yang ingin ditanyakan lagi? 😊`;
      }
      return `Mohon maaf Kak, info harga lengkap akan dijelaskan oleh tim admin kami. Sebentar ya, akan kami hubungkan 😊`;
    }

    case "ask_location":
      return `Untuk lokasi dan alamat lengkap ${businessName}, akan diinfokan oleh tim admin kami ya Kak. Sebentar ya 😊`;

    case "ask_portfolio": {
      const links = botRules?.pricelist_links || {};
      const linkEntries = Object.entries(links).filter(([, url]) => Boolean(url));
      if (linkEntries.length > 0) {
        const [title, url] = linkEntries[0];
        return `Untuk portofolio dan contoh hasil karya ${businessName}, Kakak bisa lihat katalog kami di sini ya:\n📄 ${title}\n${url}\n\nTim admin kami juga akan mengirimkan contoh hasil karya sesuai kebutuhan acara Kakak ya 😊`;
      }
      return `Untuk portofolio dan contoh hasil karya ${businessName}, akan dikirimkan oleh tim admin kami ya Kak. Sebentar ya 😊`;
    }

    case "ask_hours":
      return `Jam operasional ${businessName} akan diinfokan oleh tim admin kami ya Kak. Sebentar ya 😊`;

    case "ask_contact":
      return `Kakak sudah terhubung langsung dengan ${businessName} di sini. Ada yang bisa dibantu? 😊`;

    case "ask_promo":
      return `Info promo terbaru akan diinfokan oleh tim admin kami ya Kak. Sebentar ya 😊`;

    case "ask_payment":
      return `Info cara pembayaran dan DP akan dijelaskan oleh tim admin kami ya Kak. Sebentar ya 😊`;

    case "acknowledgment":
      return `Siap Kak! 😊 Kalau ada yang ditanyakan lagi, silakan ya.`;

    default:
      return "";
  }
}

// ═══════════════════════════════════════════════════════════════
// LAYER 2: LLM Context Check (fallback for ambiguous cases)
// ═══════════════════════════════════════════════════════════════

interface LlmValidationResult {
  valid: boolean;
  reason: string;
  corrected_reply: string;
  intent: string;
  extracted_entities?: Record<string, string>;
}

// Helper: Extract valid JSON object from reasoning or conversational wrapper via balanced brace scanning
function extractFirstValidJsonObject(
  str: string,
): Record<string, unknown> | null {
  if (!str) return null;
  let openIdx = -1;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\") {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === "{") {
        if (depth === 0) openIdx = i;
        depth++;
      } else if (char === "}") {
        depth--;
        if (depth === 0 && openIdx !== -1) {
          const candidate = str.substring(openIdx, i + 1);
          try {
            const parsed = JSON.parse(candidate);
            if (
              typeof parsed === "object" &&
              parsed !== null &&
              ("valid" in parsed || "intent" in parsed)
            ) {
              return parsed;
            }
          } catch {}
          openIdx = -1;
        }
      }
    }
  }
  return null;
}

/**
 * Call MiMo LLM to check draft reply against conversation context.
 * Only called when Layer 1 (rule-based) found no issues.
 * Timeout: 15s. On failure, returns valid=true (never block).
 */
async function llmContextCheck(
  userMessage: string,
  draftReply: string,
  history: Array<{ role: string; content: string }>,
  leadData: Record<string, string>,
  botRules?: GuardrailRequest["bot_rules"],
): Promise<LlmValidationResult> {
  const businessName = botRules?.business_name || "Bisnis Kami";
  const fields = botRules?.fields || [];
  const fieldSummary = fields
    .map(
      (f) =>
        `${f.key} (${f.label}, ${f.type}, ${f.required ? "wajib" : "opsional"})`,
    )
    .join(", ");
  const currentData =
    Object.entries(leadData)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ") || "Belum ada data";

  const rawPricelistLinks = botRules?.pricelist_links || {};
  const pricelistSummary =
    Object.entries(rawPricelistLinks)
      .map(([title, url]) => `- ${title}: ${url}`)
      .join("\n") || "(tidak ada)";

  // Build complete chronological history (last 10 messages)
  const recentHistory = history
    .slice(-10)
    .map((h) => {
      const roleLabel = h.role === "user" ? "Pelanggan" : "Bot";
      return `[${roleLabel}]: ${h.content}`;
    })
    .join("\n");

  const systemPrompt = `Evaluator Chat WhatsApp (${businessName}).
Verifikasi DRAFT REPLY terhadap USER MESSAGE & RIWAYAT.

ATURAN UTAMA:
1. NAMA: Hanya sah jika pelanggan eksplisit sebut nama orang asli (contoh: "Claudia", "Silvi", "Budi").
   - Link/URL/domain (misal "bioqu", "bioqu.id"), sapaan ("halo", "p"), jenis acara ("wedding"), atau lokasi ("gedung") BUKAN NAMA.
   - Jika belum ada nama manusia, panggil "Kak" saja. DILARANG panggil "Kak Bioqu" dsb. (Jika salah, valid=false & betulkan).
2. INTENT & PERTANYAAN:
   - Batal ("gajadi", "batal") -> valid=false, intent="cancel", corrected_reply="Baik Kak, tidak apa-apa 😊 Silakan chat lagi jika butuh info!"
   - Minta admin -> valid=false, intent="admin_handoff", corrected_reply=""
   - Tanya harga/lokasi/jam -> pastikan dijawab ramah & sertakan info katalog jika ada.
3. Gaya santun & natural WhatsApp Indonesia.

FORMAT JSON SAJA:
{"valid":true/false,"reason":"alasan singkat","corrected_reply":"balasan jika valid=false, kosongkan jika valid=true","intent":"greeting|providing_data|inquiry_price|cancel|admin_handoff|other","extracted_entities":{"name":"","event_date":"","event_type":"","venue_type":""}}`;

  const userPrompt = `KATALOG:
${pricelistSummary}

RIWAYAT:
${recentHistory || "-"}

DATA TERKUMPUL: ${currentData}
USER: "${userMessage}"
DRAFT BOT: "${draftReply}"`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

    const res = await fetch(`${MIMO_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(MIMO_API_KEY ? { Authorization: `Bearer ${MIMO_API_KEY}` } : {}),
      },
      body: JSON.stringify({
        model: MIMO_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.1,
        max_tokens: 350,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      clearTimeout(timeout);
      console.warn(
        `[guardrail] LLM returned ${res.status}, fallback to rule checks`,
      );
      return { valid: true, reason: "", corrected_reply: "", intent: "" };
    }

    const rawText = await res.text();
    clearTimeout(timeout);
    // Strip trailing data: [DONE] or SSE markers from the proxy
    const cleanedRaw = rawText.replace(/data:\s*\[DONE\][\s\S]*$/i, "").trim();

    // Safely parse JSON from LLM response payload
    let content = "";
    let reasoningContent = "";
    try {
      const payloadMatch = cleanedRaw.match(/\{[\s\S]*\}/);
      if (payloadMatch) {
        const data = JSON.parse(payloadMatch[0]);
        content = data.choices?.[0]?.message?.content?.trim() || "";
        reasoningContent =
          data.choices?.[0]?.message?.reasoning_content?.trim() || "";
      }
    } catch {
      console.warn(
        "[guardrail] LLM response payload not valid JSON, fallback to rule checks",
      );
      return { valid: true, reason: "", corrected_reply: "", intent: "" };
    }

    // Extract valid JSON object from content first, or fallback to reasoningContent
    const parsedObj =
      extractFirstValidJsonObject(content) ||
      extractFirstValidJsonObject(reasoningContent);

    if (parsedObj) {
      return {
        valid: parsedObj.valid === true,
        reason: (parsedObj.reason as string) || "",
        corrected_reply: (parsedObj.corrected_reply as string) || "",
        intent: (parsedObj.intent as string) || "",
        extracted_entities:
          typeof parsedObj.extracted_entities === "object" &&
          parsedObj.extracted_entities !== null
            ? (parsedObj.extracted_entities as Record<string, string>)
            : undefined,
      };
    }

    return { valid: true, reason: "", corrected_reply: "", intent: "" };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      console.warn(
        `[guardrail] LLM timeout (${LLM_TIMEOUT_MS / 1000}s), fallback to rule checks`,
      );
    } else {
      console.warn(
        "[guardrail] LLM error, fallback to rule checks:",
        err instanceof Error ? err.message : err,
      );
    }
    return { valid: true, reason: "", corrected_reply: "", intent: "" };
  }
}

// ═══════════════════════════════════════════════════════════════
// MAIN ENDPOINT
// ═══════════════════════════════════════════════════════════════

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as GuardrailRequest;

    if (!body.user_message) {
      return NextResponse.json(
        {
          error: "Missing 'user_message' in request body.",
        },
        { status: 400 },
      );
    }

    const {
      user_message,
      draft_reply = "",
      chat_history = [],
      lead_data = {},
      bot_rules,
    } = body;

    const businessName = bot_rules?.business_name || "Bisnis Kami";
    const intent = detectIntent(user_message);
    const entities = extractEntitiesFromMessage(user_message);

    // ═══ LAYER 1: MIMO LLM Context Intelligence (Evaluates ALL bot replies) ═══
    if (MIMO_API_KEY && draft_reply) {
      const llmResult = await llmContextCheck(
        user_message,
        draft_reply,
        chat_history,
        lead_data,
        bot_rules,
      );

      if (!llmResult.valid) {
        console.log(
          `[guardrail] 🤖 MIMO flagged/corrected reply: ${llmResult.reason} (intent=${llmResult.intent})`,
        );
        return NextResponse.json({
          valid: false,
          reason: `[MIMO] ${llmResult.reason}`,
          corrected_reply: llmResult.corrected_reply || undefined,
          extracted_entities:
            llmResult.extracted_entities ||
            (Object.keys(entities).length > 0 ? entities : undefined),
          intent: llmResult.intent || intent,
          confidence: 0.95,
        } satisfies GuardrailResponse);
      } else if (llmResult.reason) {
        console.log(
          `[guardrail] 🤖 MIMO approved draft reply: ${llmResult.reason}`,
        );
        return NextResponse.json({
          valid: true,
          reason: `[MIMO] Disetujui: ${llmResult.reason}`,
          intent: llmResult.intent || intent,
          extracted_entities:
            llmResult.extracted_entities ||
            (Object.keys(entities).length > 0 ? entities : undefined),
          confidence: 0.95,
        } satisfies GuardrailResponse);
      }
    }

    // ═══ LAYER 2: Fallback Rule-based checks (runs if MIMO is offline or not configured) ═══

    // ── Check 1: Cancel intent ──
    if (intent === "cancel") {
      return NextResponse.json({
        valid: false,
        reason: "User wants to cancel / stop the conversation.",
        corrected_reply: buildCorrectedReply(
          "cancel",
          entities,
          lead_data,
          businessName,
        ),
        intent,
        confidence: 0.95,
      } satisfies GuardrailResponse);
    }

    // ── Check 2: Admin handoff ──
    if (intent === "admin_handoff") {
      return NextResponse.json({
        valid: false,
        reason: "User requested to speak with a human admin.",
        corrected_reply: "", // empty = handover
        intent,
        confidence: 0.95,
      } satisfies GuardrailResponse);
    }

    // ── Check 3: Off-topic questions ──
    if (
      [
        "ask_price",
        "ask_location",
        "ask_portfolio",
        "ask_hours",
        "ask_contact",
        "ask_promo",
        "ask_payment",
      ].includes(intent)
    ) {
      return NextResponse.json({
        valid: false,
        reason: `User asked about ${intent.replace("ask_", "")} — draft reply doesn't address this.`,
        corrected_reply: buildCorrectedReply(
          intent,
          entities,
          lead_data,
          businessName,
          bot_rules,
        ),
        intent,
        confidence: 0.85,
      } satisfies GuardrailResponse);
    }

    // ── Check 4: Name extraction false positive ──
    const extractedName = lead_data?.name || lead_data?.contact_name || "";
    if (extractedName && isNameFalsePositive(extractedName)) {
      // Draft uses a false-positive name — fix it
      const correctedDraft = draft_reply
        .replace(new RegExp(`Kak\\s+${extractedName}`, "gi"), "Kak")
        .replace(new RegExp(`\\b${extractedName}\\b`, "gi"), "")
        .replace(/\s{2,}/g, " ")
        .trim();

      return NextResponse.json({
        valid: false,
        reason: `Name "${extractedName}" is a false positive (common word, not a real name).`,
        corrected_reply:
          correctedDraft ||
          `Halo Kak! 👋 Ada yang bisa ${businessName} bantu? 😊`,
        extracted_entities: entities,
        intent,
        confidence: 0.95,
      } satisfies GuardrailResponse);
    }

    // ── Check 5: Draft repeating itself ──
    if (draft_reply && isDraftRepeatingHistory(draft_reply, chat_history)) {
      if (Object.keys(entities).length > 0) {
        const parts: string[] = [`Terima kasih infonya Kak! 😊`];
        if (entities.event_type)
          parts.push(`Jenis acara: *${entities.event_type}*`);
        if (entities.venue_type) parts.push(`Lokasi: *${entities.venue_type}*`);
        if (entities.event_date)
          parts.push(`Tanggal: *${entities.event_date}*`);
        if (entities.location) parts.push(`Kota: *${entities.location}*`);

        const requiredFields =
          bot_rules?.fields?.filter((f) => f.required) || [];
        const knownKeys = new Set([
          ...Object.keys(lead_data),
          ...Object.keys(entities),
        ]);
        const missing = requiredFields.filter(
          (f) =>
            !knownKeys.has(f.key) &&
            f.key !== "name" &&
            f.key !== "contact_name",
        );

        if (missing.length > 0) {
          parts.push(`\nMohon bantu lengkapi:`);
          for (const f of missing) {
            parts.push(`${f.label}:`);
          }
        } else {
          parts.push(
            `\nData sudah lengkap! Tim admin kami akan segera menghubungi Kakak 😊`,
          );
        }

        return NextResponse.json({
          valid: false,
          reason:
            "Draft reply is repeating previous bot message. User already provided data.",
          corrected_reply: parts.join("\n"),
          extracted_entities: entities,
          intent: "providing_data",
          confidence: 0.9,
        } satisfies GuardrailResponse);
      }

      return NextResponse.json({
        valid: false,
        reason:
          "Draft reply is repeating previous bot message. Sending brief acknowledgment instead.",
        corrected_reply: `Siap Kak! 😊 Kalau ada info yang mau ditambahkan, silakan ya.`,
        intent: "acknowledgment",
        confidence: 0.8,
      } satisfies GuardrailResponse);
    }

    // ── All checks passed — draft is valid ──
    return NextResponse.json({
      valid: true,
      reason: MIMO_API_KEY
        ? "Draft passed all MIMO + rule checks."
        : "Draft passed all rule checks.",
      intent,
      extracted_entities:
        Object.keys(entities).length > 0 ? entities : undefined,
      confidence: 0.95,
    } satisfies GuardrailResponse);
  } catch (error) {
    console.error("[guardrail] Error:", error);
    return NextResponse.json(
      {
        error: "Guardrail internal error.",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

// GET health check
export async function GET() {
  return NextResponse.json({
    status: "guardrail alive",
    version: "2.0.0",
    mode: MIMO_API_KEY ? "hybrid (rule + llm)" : "rule-only",
    checks: [
      "cancel_intent",
      "admin_handoff",
      "off_topic_questions",
      "name_false_positive",
      "repeat_detection",
      "entity_acknowledgment",
      ...(MIMO_API_KEY ? ["llm_context_check"] : []),
    ],
  });
}
