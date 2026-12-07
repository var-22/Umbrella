import Anthropic from '@anthropic-ai/sdk';

// "AI Writer" — users only ever see it as the app's premium AI feature.
// Engines, tried in the order of AI_PROVIDERS (default "gemini,gemma,claude"):
//  - gemini: Google Gemini API (fast, great in Indian languages). Needs GEMINI_API_KEY.
//  - gemma:  Google's open-source Gemma 4 on our own server through Ollama (free, private; the backup)
//  - claude: Anthropic's Claude API, if ANTHROPIC_API_KEY is set
// If an engine fails before writing anything (no key, daily limit reached, offline), the next one is used.
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'gemma4:e2b';
// Ollama address: from env, else try this machine, else the Docker host
const OLLAMA_CANDIDATES = process.env.OLLAMA_URL
  ? process.env.OLLAMA_URL.split(',').map((s) => s.trim()).filter(Boolean) // several allowed: first one that answers wins
  : ['http://localhost:11434', 'http://host.docker.internal:11434', 'http://localhost:21434', 'http://host.docker.internal:21434'];
let OLLAMA_URL = OLLAMA_CANDIDATES[0].replace(/\/$/, '');

const KEEP_ALIVE = process.env.AI_KEEP_ALIVE || '60m'; // keep the model loaded so replies start instantly
// small context window + short output = fast replies for short WhatsApp messages
const FAST_OPTIONS = { temperature: 0.6, num_predict: 320, num_ctx: Number(process.env.AI_NUM_CTX || 2048) };

const GEMINI_KEY = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
const PROVIDERS = (process.env.AI_PROVIDERS || 'gemini,gemma,claude').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
let geminiPausedUntil = 0; // after "limit reached", skip Gemini for a while instead of waiting on it every time

let client = null;
const getClient = () => (client ??= new Anthropic());
const hasClaudeKey = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const friendly = (msg, status = 503) => Object.assign(new Error(msg), { status });

const SYSTEM = `You write WhatsApp messages that a school sends to parents, one parent at a time.
Write only the message text, ready to send: no subject line, no quotes around it, no explanations.
Keep it short (2-5 sentences), warm, clear and respectful. Plain text only; WhatsApp *bold* is fine sparingly; at most one emoji.
Start with "Dear {parent_name}," and refer to the child as {student_name} where it makes sense. Keep these placeholders exactly as written; they are filled in per parent.
When the request says today, tomorrow, this/next weekday or a date, write the real date using today's date given below (for example "Monday, 14 December 2026"). Never write [date] when the date can be worked out.
Only if a detail is truly not given (an exact time, an amount, a venue) leave a short [bracketed placeholder] instead of inventing it.`;

const SCHOOL_TZ = process.env.SCHOOL_TZ || 'Asia/Kolkata';
const todayLine = () => {
  const now = new Date();
  const fmt = (d) => d.toLocaleDateString('en-IN', { timeZone: SCHOOL_TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const short = (d) => d.toLocaleDateString('en-IN', { timeZone: SCHOOL_TZ, weekday: 'long', day: 'numeric', month: 'long' });
  const week = Array.from({ length: 7 }, (_, i) => short(new Date(now.getTime() + (i + 1) * 86400000))).join('; ');
  return `Today is ${fmt(now)}. Tomorrow is ${fmt(new Date(now.getTime() + 86400000))}. Next 7 days: ${week}.`;
};

// Example shown to the small local model so it keeps the placeholders exactly
const EXAMPLE = `Example of the expected format:
Dear {parent_name},
This is a reminder that the Annual Day rehearsal for {student_name} is on Monday, 14 December 2026 at [time]. Please make sure your child arrives on time. Thank you!`;

const buildRequest = ({ prompt, tone = 'Friendly', language = 'English', current = '' }) =>
  [
    todayLine(),
    `Request: ${prompt}`,
    `Tone: ${tone}`,
    `Language: ${language}`,
    current ? `Existing draft to improve:\n${current}` : '',
    language !== 'English' ? `IMPORTANT: Write the entire message in ${language} script and language (keep {parent_name} and {student_name} as they are).` : '',
  ]
    .filter(Boolean)
    .join('\n');

const localMessages = (input) => [
  { role: 'system', content: `${SYSTEM}\nNever invent a parent or child name: always write {parent_name} and {student_name} with curly braces, even in other languages.\n\n${EXAMPLE}` },
  { role: 'user', content: buildRequest(input) },
];

// Clean up small-model habits: wrapping quotes, "Here is your message:" lead-ins, markdown fences,
// and placeholders written as [parent_name], (Parent Name), <student name> or an invented name.
export function tidy(text) {
  let t = String(text || '').trim();
  t = t.replace(/^```[a-z]*\n?|\n?```$/g, '').trim();
  t = t.replace(/^(here('| i)s|sure[,!]?|okay[,!]?)[^\n]*:\s*\n+/i, '').trim();
  if (/^["“].*["”]$/s.test(t)) t = t.slice(1, -1).trim();
  const fix = (word) => new RegExp(`[\\[(<{]\\s*${word}\\s*[\\])>}]`, 'gi');
  t = t.replace(fix("parent'?s?[ _-]?name"), '{parent_name}');
  t = t.replace(fix("(student|child|child'?s)[ _-]?name"), '{student_name}');
  // "Dear Sarah," → "Dear {parent_name}," when the model invented a name
  if (!t.includes('{parent_name}')) t = t.replace(/^(dear|प्रिय|அன்புள்ள|ప్రియమైన|ಪ್ರಿಯ)\s+[^,\n]{1,40},/i, (m, w) => `${w} {parent_name},`);
  return t;
}

async function ollamaReachable() {
  for (const base of OLLAMA_CANDIDATES) {
    try {
      const url = base.replace(/\/$/, '');
      const r = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) continue;
      OLLAMA_URL = url; // remember the address that works
      const { models = [] } = await r.json();
      const names = models.map((m) => m.name);
      return { ok: true, hasModel: names.some((n) => n === OLLAMA_MODEL || n.split(':')[0] === OLLAMA_MODEL) };
    } catch { /* try next */ }
  }
  return { ok: false };
}

const geminiReady = () => PROVIDERS.includes('gemini') && !!GEMINI_KEY() && Date.now() >= geminiPausedUntil;

// Single premium "AI Writer" status for the app (no model names)
export async function aiStatus() {
  if (geminiReady() && PROVIDERS[0] === 'gemini') return { available: true, engine: 'cloud' }; // no need to wake the local model
  const o = await ollamaReachable();
  const local = PROVIDERS.includes('gemma') && o.ok && o.hasModel;
  const cloud = geminiReady() || (PROVIDERS.includes('claude') && hasClaudeKey());
  return { available: local || cloud, engine: local ? 'local' : cloud ? 'cloud' : null };
}

// Kept for compatibility with older app builds
export async function aiProviders() {
  const s = await aiStatus();
  return [{ id: 'ai', label: 'AI Writer', detail: 'AI', available: s.available, reason: s.available ? null : 'Getting ready' }];
}

// Load the local model into memory ahead of time (at startup and when Compose opens).
// Skipped while Gemini is the first choice and available, so the server's memory stays free.
let warming = null;
export function warmUp() {
  if (!PROVIDERS.includes('gemma')) return Promise.resolve(false);
  if (PROVIDERS[0] === 'gemini' && geminiReady()) return Promise.resolve(false);
  if (warming) return warming;
  warming = (async () => {
    const o = await ollamaReachable();
    if (!o.ok || !o.hasModel) return false;
    await fetch(`${OLLAMA_URL}/api/generate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(180000),
      body: JSON.stringify({ model: OLLAMA_MODEL, prompt: '', keep_alive: KEEP_ALIVE, options: { num_ctx: FAST_OPTIONS.num_ctx } }),
    }).catch(() => {});
    return true;
  })().finally(() => setTimeout(() => { warming = null; }, 30000));
  return warming;
}

async function draftWithClaude(input) {
  const response = await getClient().beta.messages.create({
    model: process.env.CLAUDE_MODEL || 'claude-opus-5-5',
    max_tokens: 16000,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content: buildRequest(input) }],
  });
  if (response.stop_reason === 'refusal') throw friendly('The AI writer could not draft this message. Try rephrasing the request.', 422);
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  if (!text) throw friendly('The AI writer returned an empty draft. Please try again.', 502);
  return text;
}

// ---- Gemini (Google AI Studio API), streamed ----
async function streamGemini(input, onToken) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:streamGenerateContent?alt=sse`;
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY() },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${SYSTEM}\nNever invent a parent or child name: always write {parent_name} and {student_name} with curly braces, even in other languages.` }] },
        contents: [{ role: 'user', parts: [{ text: buildRequest(input) }] }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 2048 },
      }),
    });
  } catch {
    throw friendly('Gemini could not be reached');
  }
  if (!r.ok || !r.body) {
    const detail = await r.text().catch(() => '');
    if (r.status === 429) geminiPausedUntil = Date.now() + 10 * 60 * 1000; // limit reached: use the backup for 10 minutes
    if (r.status === 400 || r.status === 401 || r.status === 403) geminiPausedUntil = Date.now() + 60 * 60 * 1000; // bad key / model
    console.error('[ai] gemini', r.status, detail.slice(0, 300));
    throw friendly(`Gemini error ${r.status}`);
  }
  let full = '';
  let buf = '';
  const decoder = new TextDecoder();
  for await (const chunk of r.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      try {
        const data = JSON.parse(line.slice(5));
        const piece = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
        if (piece) { full += piece; onToken(piece); }
      } catch { /* incomplete line */ }
    }
  }
  const text = tidy(full);
  if (!text) throw friendly('Gemini returned an empty draft');
  return text;
}

// Streams the draft as it is written: onToken(piece) is called as words arrive.
// Tries each engine in AI_PROVIDERS order; moves to the next only if nothing was written yet.
export async function streamDraft(input, onToken) {
  let wrote = false;
  const tap = (piece) => { wrote = true; onToken(piece); };
  let lastError = null;
  for (const p of PROVIDERS) {
    try {
      if (p === 'gemini') {
        if (!geminiReady()) continue;
        return await streamGemini(input, tap);
      }
      if (p === 'gemma') {
        const o = await ollamaReachable();
        if (!o.ok || !o.hasModel) { lastError = friendly('The AI writer is getting ready. Please try again in a moment.'); continue; }
        return await streamGemma(input, tap);
      }
      if (p === 'claude') {
        if (!hasClaudeKey()) continue;
        const text = await draftWithClaude(input);
        tap(text);
        return text;
      }
    } catch (e) {
      if (wrote) throw e; // part of a draft is already on screen: don't mix in another engine's text
      console.error(`[ai] ${p} failed, trying the next engine:`, e.message);
      lastError = e;
    }
  }
  throw lastError || friendly('The AI writer is getting ready. Please try again in a moment.');
}

// ---- Gemma on our own server (Ollama), streamed ----
async function streamGemma(input, onToken) {
  let r;
  try {
    r = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120000),
      body: JSON.stringify({ model: OLLAMA_MODEL, stream: true, think: false, keep_alive: KEEP_ALIVE, options: FAST_OPTIONS, messages: localMessages(input) }),
    });
  } catch {
    throw friendly('The AI writer is not available right now. Please try again.');
  }
  if (!r.ok || !r.body) throw friendly('The AI writer is getting ready. Please try again in a moment.');
  let full = '';
  let buf = '';
  const decoder = new TextDecoder();
  for await (const chunk of r.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        const piece = JSON.parse(line)?.message?.content || '';
        if (piece) { full += piece; onToken(piece); }
      } catch { /* incomplete line */ }
    }
  }
  const text = tidy(full);
  if (!text) throw friendly('The AI writer returned an empty draft. Please try again.', 502);
  return text;
}

// Non-streaming version (same engine choice)
export async function draftMessage(input) {
  const text = await streamDraft(input, () => {});
  return { text };
}
