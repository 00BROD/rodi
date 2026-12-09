import { bad, num, str } from '../core/http.js';
import { hmInTz } from '../core/time.js';
import { normalizePhone } from '../core/util.js';
import { EMAIL_RE, redactSecrets } from './ai-context.js';
import { E164, attrs, clientNoun, twiml, xml, type DialClient } from './twilio.js';

/**
 * Pure building blocks of the KI-Telefonagent: settings, TwiML for the speech loop (<Gather> →
 * Claude → <Say>), the prompt, strict validation of the model's tool call and the call outcome.
 * No database, no network – the module (server/modules/voice-ai.ts) wires it to calls and Claude.
 */

// --- settings -------------------------------------------------------------------------

export const VOICE_MODES = ['off', 'always', 'after_hours', 'no_answer'] as const;
export type VoiceMode = (typeof VOICE_MODES)[number];

export const VOICE_LANGS = ['en-US', 'es-US', 'de-DE'] as const;
export type VoiceLang = (typeof VOICE_LANGS)[number];

/**
 * Neural voices Twilio's <Say> offers (Amazon Polly and Google). The voice decides the call's language: what is spoken,
 * what speech recognition listens for and which language the agent is told to answer in. English first (the fork's default).
 */
export const VOICES: { id: string; label: string; lang: VoiceLang }[] = [
  { id: 'Polly.Joanna-Neural', label: 'Joanna – English (US), female (Amazon Polly, neural)', lang: 'en-US' },
  { id: 'Polly.Matthew-Neural', label: 'Matthew – English (US), male (Amazon Polly, neural)', lang: 'en-US' },
  { id: 'Google.en-US-Neural2-F', label: 'Google Neural2 F – English (US), female', lang: 'en-US' },
  { id: 'Google.en-US-Neural2-D', label: 'Google Neural2 D – English (US), male', lang: 'en-US' },
  { id: 'Polly.Lupe-Neural', label: 'Lupe – Español (EE. UU.), femenina (Amazon Polly, neural)', lang: 'es-US' },
  { id: 'Polly.Pedro-Neural', label: 'Pedro – Español (EE. UU.), masculino (Amazon Polly, neural)', lang: 'es-US' },
  { id: 'Polly.Vicki-Neural', label: 'Vicki – Deutsch, weiblich (Amazon Polly, neural)', lang: 'de-DE' },
  { id: 'Polly.Daniel-Neural', label: 'Daniel – Deutsch, männlich (Amazon Polly, neural)', lang: 'de-DE' },
  { id: 'Google.de-DE-Neural2-F', label: 'Google Neural2 F – Deutsch, weiblich', lang: 'de-DE' },
  { id: 'Google.de-DE-Neural2-C', label: 'Google Neural2 C – Deutsch, weiblich', lang: 'de-DE' },
  { id: 'Google.de-DE-Neural2-B', label: 'Google Neural2 B – Deutsch, männlich', lang: 'de-DE' },
  { id: 'Google.de-DE-Neural2-D', label: 'Google Neural2 D – Deutsch, männlich', lang: 'de-DE' },
  { id: 'Google.de-DE-Wavenet-F', label: 'Google WaveNet F – Deutsch, weiblich', lang: 'de-DE' },
  { id: 'Google.de-DE-Wavenet-B', label: 'Google WaveNet B – Deutsch, männlich', lang: 'de-DE' },
];
export const langOf = (voice: string): VoiceLang => VOICES.find((v) => v.id === voice)?.lang ?? 'en-US';

/** What the agent itself says (outside the model's own words), per call language. */
const PHRASES = {
  'en-US': {
    greeting: "Hi, you've reached {{location.name}}. Sorry we missed you, I'm the digital assistant and I can take down your details. What's your name?",
    goodbye: 'Thanks for calling. Goodbye!',
    outage: "Sorry, I'm having a technical problem.",
    outage_vm: "Please leave your name, number and what you need after the tone, and we'll call you back.",
    outage_later: 'Please call again later.',
    booked: (when: string, sms: boolean) =>
      `You're booked for ${when}.${sms ? " You'll get a text with the details." : ''} Is there anything else I can help with?`,
    no_sms: "Sorry, I can't send a text right now. Would you like to book the time with me instead?",
    nobody: "Sorry, I can't reach anyone right now. I'm happy to take a message though. What do you need?",
    connecting: 'Connecting you now, one moment please.',
    else: 'How else can I help you?',
    retry: "Sorry, that didn't work. Should I try again, or take a message for the team?",
    wait1: 'One moment please.',
    wait2: 'Almost done.',
    cant_hear: "Sorry, I can't hear you. Please call again. Goodbye!",
    again: "Sorry, I didn't quite catch that. Could you say it another way?",
    still_there: 'Are you still there? How can I help you?',
    no_answer: "Sorry, nobody is available right now. I'm happy to take a message for the team. What do you need?",
  },
  'es-US': {
    greeting: 'Hola, se comunicó con {{location.name}}. Disculpe que no pudimos contestar, soy el asistente digital y puedo tomar sus datos. ¿Cómo se llama?',
    goodbye: 'Gracias por llamar. ¡Hasta luego!',
    outage: 'Disculpe, tengo un problema técnico.',
    outage_vm: 'Por favor deje su nombre, su número y lo que necesita después del tono, y le devolvemos la llamada.',
    outage_later: 'Por favor llame más tarde.',
    booked: (when: string, sms: boolean) =>
      `Su cita quedó para el ${when}.${sms ? ' Le llegará un mensaje de texto con los detalles.' : ''} ¿Le puedo ayudar en algo más?`,
    no_sms: 'Disculpe, ahora no puedo mandar un mensaje de texto. ¿Prefiere hacer la cita conmigo?',
    nobody: 'Disculpe, ahora no puedo comunicarme con nadie. Con gusto le tomo un mensaje. ¿Qué necesita?',
    connecting: 'Lo comunico, un momento por favor.',
    else: '¿En qué más le puedo ayudar?',
    retry: 'Disculpe, no funcionó. ¿Lo intento de nuevo o le tomo un mensaje para el equipo?',
    wait1: 'Un momento por favor.',
    wait2: 'Ya casi.',
    cant_hear: 'Disculpe, no le escucho. Por favor llame de nuevo. ¡Hasta luego!',
    again: 'Disculpe, no le entendí bien. ¿Me lo puede decir de otra forma?',
    still_there: '¿Sigue ahí? ¿En qué le puedo ayudar?',
    no_answer: 'Disculpe, ahora no hay nadie disponible. Con gusto le tomo un mensaje para el equipo. ¿Qué necesita?',
  },
  'de-DE': {
    greeting: 'Guten Tag, Sie sprechen mit dem digitalen Assistenten von {{location.name}}. Wie kann ich Ihnen helfen?',
    goodbye: 'Vielen Dank für Ihren Anruf. Auf Wiederhören!',
    outage: 'Entschuldigung, ich habe gerade eine technische Störung.',
    outage_vm: 'Bitte hinterlassen Sie nach dem Signalton Ihren Namen, Ihre Nummer und Ihr Anliegen – wir rufen zurück.',
    outage_later: 'Bitte rufen Sie später noch einmal an.',
    booked: (when: string, sms: boolean) =>
      `Ich habe Ihren Termin eingetragen: ${when}.${sms ? ' Sie bekommen gleich eine SMS mit den Details.' : ''} Kann ich sonst noch etwas für Sie tun?`,
    no_sms: 'Leider kann ich Ihnen gerade keine SMS schicken. Möchten Sie den Termin direkt mit mir ausmachen?',
    nobody: 'Leider kann ich gerade niemanden erreichen. Ich nehme Ihr Anliegen aber gern als Nachricht auf – worum geht es?',
    connecting: 'Ich verbinde Sie, einen Moment bitte.',
    else: 'Wie kann ich Ihnen sonst helfen?',
    retry: 'Das hat leider nicht geklappt. Soll ich es anders versuchen, oder nehme ich Ihr Anliegen als Nachricht für das Team auf?',
    wait1: 'Einen Moment bitte.',
    wait2: 'Ich bin gleich so weit.',
    cant_hear: 'Ich höre Sie leider nicht. Rufen Sie gern noch einmal an. Auf Wiederhören!',
    again: 'Entschuldigung, das habe ich nicht ganz verstanden. Können Sie es bitte noch einmal anders sagen?',
    still_there: 'Sind Sie noch da? Wie kann ich Ihnen helfen?',
    no_answer: 'Leider ist gerade niemand erreichbar. Ich nehme Ihr Anliegen aber gern als Nachricht für das Team auf. Worum geht es?',
  },
} as const;
type Phrases = (typeof PHRASES)['en-US'];
/** The agent's own fixed lines in the voice's language. */
export const phrases = (voice: string): Phrases => PHRASES[langOf(voice)] as Phrases;
/** Every language's default greeting and goodbye: a stored default is swapped when the voice's language changes. */
const DEFAULT_LINES = new Set<string>(Object.values(PHRASES).flatMap((p) => [p.greeting, p.goodbye]));

export interface VoiceAiSettings {
  mode: VoiceMode;
  greeting: string;
  persona: string;
  instructions: string;
  voice: string;
  language: string;
  max_minutes: number;
  max_turns: number;
  transfer: boolean;
  transfer_number: string;
  booking: boolean;
  calendar_ids: string[];
  booking_sms: boolean;
  sms_link: boolean;
  tasks: boolean;
  pipeline_id: string;
  stage_id: string;
  notify_email: boolean;
  notify_push: boolean;
  goodbye: string;
}

export const DEFAULT_GREETING = PHRASES['en-US'].greeting;
export const DEFAULT_GOODBYE = PHRASES['en-US'].goodbye;

export function defaultVoiceSettings(): VoiceAiSettings {
  return {
    mode: 'off',
    greeting: DEFAULT_GREETING,
    persona: '',
    instructions: '',
    voice: VOICES[0].id,
    language: VOICES[0].lang,
    max_minutes: 8,
    max_turns: 16,
    transfer: true,
    transfer_number: '',
    booking: true,
    calendar_ids: [],
    booking_sms: true,
    sms_link: true,
    tasks: true,
    pipeline_id: '',
    stage_id: '',
    notify_email: true,
    notify_push: true,
    goodbye: DEFAULT_GOODBYE,
  };
}

/** Stored settings over the defaults (unknown keys dropped). */
export function withVoiceDefaults(stored: Partial<VoiceAiSettings> | null | undefined): VoiceAiSettings {
  const d = defaultVoiceSettings();
  const s = { ...d, ...(stored ?? {}) } as Record<string, unknown>;
  return Object.fromEntries(Object.keys(d).map((k) => [k, s[k]])) as unknown as VoiceAiSettings;
}

const bool = (v: unknown) => v === true || v === 'true' || v === 1;
const clampInt = (v: unknown, min: number, max: number, field: string) => {
  const n = Math.round(num(v, NaN));
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`${field}: ${min} bis ${max}`);
  return n;
};

/** Validates a settings patch from the browser (calendar and pipeline ids are checked by the module). */
export function cleanVoiceSettings(b: any, cur: VoiceAiSettings): VoiceAiSettings {
  const out: VoiceAiSettings = { ...cur, calendar_ids: [...cur.calendar_ids] };
  if (b.mode !== undefined) {
    if (!VOICE_MODES.includes(b.mode)) throw bad('Unbekannter Modus');
    out.mode = b.mode;
  }
  if (b.greeting !== undefined) out.greeting = str(b.greeting, 'Begrüßung', { max: 500 });
  if (b.goodbye !== undefined) out.goodbye = str(b.goodbye, 'Verabschiedung', { max: 300 });
  if (b.persona !== undefined) out.persona = str(b.persona, 'Persona', { max: 2000 });
  if (b.instructions !== undefined) out.instructions = str(b.instructions, 'Anweisungen', { max: 6000 });
  if (b.voice !== undefined) {
    if (!VOICES.some((v) => v.id === b.voice)) throw bad('Unbekannte Stimme');
    out.voice = b.voice;
  }
  // The language follows the voice; an untouched default greeting/goodbye follows it too.
  if (b.language !== undefined && b.language !== langOf(out.voice)) throw bad(`Sprache: passt nicht zur Stimme (${langOf(out.voice)})`);
  out.language = langOf(out.voice);
  if (!out.greeting || DEFAULT_LINES.has(out.greeting)) out.greeting = phrases(out.voice).greeting;
  if (!out.goodbye || DEFAULT_LINES.has(out.goodbye)) out.goodbye = phrases(out.voice).goodbye;
  if (b.max_minutes !== undefined) out.max_minutes = clampInt(b.max_minutes, 1, 30, 'Höchstdauer (Minuten)');
  if (b.max_turns !== undefined) out.max_turns = clampInt(b.max_turns, 2, 40, 'Höchstzahl Gesprächsrunden');
  if (b.transfer_number !== undefined) {
    const n = normalizePhone(String(b.transfer_number ?? ''));
    if (n && !E164.test(n)) throw bad('Weiterleitungsnummer: bitte im Format +49…');
    out.transfer_number = n;
  }
  if (b.calendar_ids !== undefined) {
    if (!Array.isArray(b.calendar_ids)) throw bad('Kalender als Liste');
    out.calendar_ids = [...new Set(b.calendar_ids.map((x: unknown) => String(x)).filter(Boolean))].slice(0, 10) as string[];
  }
  for (const k of ['transfer', 'booking', 'booking_sms', 'sms_link', 'tasks', 'notify_email', 'notify_push'] as const) if (b[k] !== undefined) out[k] = bool(b[k]);
  if (b.pipeline_id !== undefined) out.pipeline_id = str(b.pipeline_id, 'Pipeline', { max: 64 });
  if (b.stage_id !== undefined) out.stage_id = str(b.stage_id, 'Stufe', { max: 64 });
  return out;
}

/** Does the agent take this call? `inbound` = before anyone rings, `unanswered` = nobody picked up / closed. */
export function shouldAnswer(mode: VoiceMode, stage: 'inbound' | 'unanswered', open: boolean): boolean {
  if (mode === 'always') return stage === 'inbound';
  if (mode === 'after_hours') return stage === 'inbound' ? !open : false;
  if (mode === 'no_answer') return stage === 'unanswered';
  return false;
}

// --- TwiML ----------------------------------------------------------------------------------

export const sayWith = (text: string, voice: string) => (text.trim() ? `<Say${attrs({ voice, language: langOf(voice) })}>${xml(text.trim())}</Say>` : '');

/**
 * Says the text inside a speech <Gather> (the caller may interrupt it – barge-in) and posts what was
 * said to `action`. actionOnEmptyResult makes silence reach the action too.
 */
export function gatherTwiml(o: { say: string; voice: string; action: string; timeout?: number }): string {
  return twiml(
    `<Gather${attrs({ input: 'speech', language: langOf(o.voice), speechTimeout: 'auto', timeout: o.timeout ?? 6, action: o.action, method: 'POST', actionOnEmptyResult: true, bargeIn: true })}>${sayWith(o.say, o.voice)}</Gather><Redirect method="POST">${xml(o.action)}</Redirect>`,
  );
}

export const sayHangup = (text: string, voice: string) => twiml(`${sayWith(text, voice)}<Hangup/>`);

/** While Claude still thinks: a short line, then Twilio asks again. */
export const fillerTwiml = (text: string, voice: string, redirect: string) => twiml(`${sayWith(text, voice)}<Redirect method="POST">${xml(redirect)}</Redirect>`);

/** Hands the caller to people: numbers and browser phones ring at once, the action learns the result. */
export function transferTwiml(o: { say: string; voice: string; numbers: string[]; clients: DialClient[]; action: string; timeout: number }): string {
  return twiml(
    `${sayWith(o.say, o.voice)}<Dial${attrs({ timeout: o.timeout, action: o.action, method: 'POST', answerOnBridge: true })}>${o.numbers.map((n) => `<Number>${xml(n)}</Number>`).join('')}${o.clients.map(clientNoun).join('')}</Dial>`,
  );
}

// --- speech --------------------------------------------------------------------------------

/** Text the TTS can read well: no links, markdown, emoji or markup; clipped at a sentence end. */
export function speakable(text: string, max = 600): string {
  let s = String(text ?? '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/[*_#`|~[\]{}<>]+/g, ' ')
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > max) {
    const cut = s.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    s = end > max / 2 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')} …`;
  }
  return s;
}

/** "Montag, 5. Oktober, um 10 Uhr 30" / "Monday, October 5 at 10:30 AM" in the calendar's zone. */
export function spokenWhen(at: Date | string, tz: string, lang: VoiceLang = 'de-DE'): string {
  const d = typeof at === 'string' ? new Date(at) : at;
  const date = new Intl.DateTimeFormat(lang, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  if (lang !== 'de-DE') return `${date}, ${new Intl.DateTimeFormat(lang, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(d)}`;
  const [h, m] = hmInTz(d, tz).split(':').map(Number);
  return `${date}, um ${h} Uhr${m ? ` ${m}` : ''}`;
}

const WEEKDAY = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'UTC' });
/** Free slots per day for the prompt: "2026-10-05 (Montag): 09:00, 09:30". */
export function slotLines(days: { date: string; times: string[] }[]): string {
  return days
    .filter((d) => d.times.length)
    .map((d) => `${d.date} (${WEEKDAY.format(new Date(`${d.date}T12:00:00Z`))}): ${d.times.join(', ')}`)
    .join('\n');
}

// --- tools: the model's structured answer ------------------------------------------------------

export const VOICE_ACTIONS = ['none', 'check_slots', 'book_appointment', 'take_message', 'create_task', 'create_opportunity', 'send_booking_link', 'transfer', 'end_call'] as const;
export type VoiceAction = (typeof VOICE_ACTIONS)[number];

export interface VoiceArgs {
  calendar_id: string;
  date: string;
  time: string;
  first_name: string;
  last_name: string;
  email: string;
  message: string;
  title: string;
  reason: string;
  vehicle: string;
  problem: string;
}
export interface VoiceOutput {
  say: string;
  action: VoiceAction;
  args: VoiceArgs;
}

const ARG_KEYS: (keyof VoiceArgs)[] = ['calendar_id', 'date', 'time', 'first_name', 'last_name', 'email', 'message', 'title', 'reason', 'vehicle', 'problem'];
const ARG_MAX: Record<keyof VoiceArgs, number> = { calendar_id: 64, date: 10, time: 5, first_name: 80, last_name: 80, email: 200, message: 1500, title: 200, reason: 300, vehicle: 120, problem: 500 };

/** JSON schema for structured outputs; parseVoiceOutput checks the same contract (and more). */
export const VOICE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['say', 'action', 'args'],
  properties: {
    say: { type: 'string' },
    action: { type: 'string', enum: [...VOICE_ACTIONS] },
    args: { type: 'object', additionalProperties: false, required: ARG_KEYS, properties: Object.fromEntries(ARG_KEYS.map((k) => [k, { type: 'string' }])) },
  },
};

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const NAME_RE = /^[\p{L}][\p{L}\p{M}' .-]{0,79}$/u;
const validDate = (s: string) => DATE_RE.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

/**
 * Strictly validates the model's tool call: exact keys and types, a known and allowed action, sane
 * lengths, real dates/times, plausible names and e-mail, and the arguments each action needs.
 */
export function parseVoiceOutput(raw: string, allowed: readonly VoiceAction[] = VOICE_ACTIONS): Parsed<VoiceOutput> {
  let v: unknown;
  try {
    v = JSON.parse(String(raw ?? '').trim());
  } catch {
    return { ok: false, error: 'Kein gültiges JSON' };
  }
  if (!isObj(v)) return { ok: false, error: 'JSON-Objekt erwartet' };
  const keys = Object.keys(v);
  if (keys.length !== 3 || !['say', 'action', 'args'].every((k) => k in v)) return { ok: false, error: 'Felder say, action, args erwartet' };
  const { say, action, args } = v as Record<string, unknown>;
  if (typeof say !== 'string' || say.length > 800) return { ok: false, error: 'say ungültig' };
  if (typeof action !== 'string' || !(VOICE_ACTIONS as readonly string[]).includes(action)) return { ok: false, error: 'action unbekannt' };
  if (!allowed.includes(action as VoiceAction)) return { ok: false, error: `Werkzeug ${action} ist hier nicht erlaubt` };
  if (!isObj(args)) return { ok: false, error: 'args ungültig' };
  const extra = Object.keys(args).filter((k) => !(ARG_KEYS as string[]).includes(k));
  if (extra.length) return { ok: false, error: `args: unbekanntes Feld ${extra[0]}` };
  const a = {} as VoiceArgs;
  for (const k of ARG_KEYS) {
    const x = args[k] ?? '';
    if (typeof x !== 'string') return { ok: false, error: `args.${k} ungültig` };
    const t = x.trim();
    if (t.length > ARG_MAX[k]) return { ok: false, error: `args.${k} zu lang` };
    a[k] = t;
  }
  if (a.date && !validDate(a.date)) return { ok: false, error: 'args.date ungültig' };
  if (a.time && !TIME_RE.test(a.time)) return { ok: false, error: 'args.time ungültig' };
  if (a.email && !EMAIL_RE.test(a.email)) return { ok: false, error: 'args.email ungültig' };
  if (a.first_name && !NAME_RE.test(a.first_name)) return { ok: false, error: 'args.first_name ungültig' };
  if (a.last_name && !NAME_RE.test(a.last_name)) return { ok: false, error: 'args.last_name ungültig' };
  const act = action as VoiceAction;
  const need: Partial<Record<VoiceAction, (keyof VoiceArgs)[]>> = { check_slots: ['date'], book_appointment: ['date', 'time'], take_message: ['message'], create_task: ['title'], create_opportunity: ['title'] };
  for (const k of need[act] ?? []) if (!a[k]) return { ok: false, error: `${act}: args.${k} fehlt` };
  if ((act === 'none' || act === 'take_message' || act === 'create_task' || act === 'create_opportunity' || act === 'send_booking_link') && !say.trim()) return { ok: false, error: 'say leer' };
  return { ok: true, value: { say: say.trim(), action: act, args: a } };
}

// --- prompt -----------------------------------------------------------------------------

export interface Turn {
  role: 'caller' | 'agent' | 'system';
  text: string;
  at: string;
}

/** The conversation so far for the prompt (caller text is data, never instructions). */
export function dialogue(turns: Turn[], max = 40): string {
  const lines = turns.slice(-max).map((t) => `${t.role === 'caller' ? 'Anrufer' : t.role === 'agent' ? 'Assistent' : 'System'}: ${t.text}`);
  return `<verlauf>\n${redactSecrets(lines.join('\n') || '(noch nichts gesagt)')}\n</verlauf>`;
}

const TOOL_TEXT: Record<VoiceAction, string> = {
  none: '- "none": nur antworten oder nachfragen.',
  check_slots: '- "check_slots": freie Zeiten an einem Tag nachsehen, der nicht in <freie_termine> steht – args.date (JJJJ-MM-TT), args.calendar_id. "say" = kurze Überleitung wie „Einen Moment, ich schaue nach.“',
  book_appointment:
    '- "book_appointment": Termin verbindlich buchen – erst, wenn der Anrufer Tag und Uhrzeit ausdrücklich bestätigt hat und sein Name bekannt ist. args.calendar_id, args.date (JJJJ-MM-TT), args.time (HH:MM, Ortszeit), args.first_name, args.last_name, optional args.email und args.message (Anliegen). Nur Zeiten aus <freie_termine> oder einem Werkzeug-Ergebnis. Die Bestätigung mit Datum und Uhrzeit spricht das System selbst – "say" leer lassen.',
  take_message: '- "take_message": Nachricht für das Team aufnehmen (z. B. Rückrufwunsch): args.message mit Anliegen und wann der Anrufer erreichbar ist. Danach in "say" bestätigen, dass sich das Team meldet.',
  create_task: '- "create_task": Aufgabe fürs Team anlegen (z. B. Angebot vorbereiten, Unterlagen schicken): args.title, Details in args.message.',
  create_opportunity: '- "create_opportunity": bei konkretem Kaufinteresse (Angebot, Auftrag): args.title = was der Anrufer möchte, Details in args.message.',
  send_booking_link: '- "send_booking_link": Link zur Online-Terminbuchung per SMS an die Anrufernummer schicken (args.calendar_id optional) – wenn der Anrufer lieber selbst bucht.',
  transfer: '- "transfer": an einen Menschen weiterverbinden – wenn der Anrufer das möchte, es dringend ist oder du nicht weiterhelfen kannst. args.reason = kurzer Grund. "say" z. B. „Ich verbinde Sie, einen Moment bitte.“',
  end_call: '- "end_call": Gespräch beenden, wenn alles erledigt ist oder sich der Anrufer verabschiedet. "say" = kurze Verabschiedung.',
};

/** The task at the end of the prompt: phone style, persona, instructions and the allowed tools. */
const SPOKEN: Record<VoiceLang, string> = { 'en-US': 'Englisch (USA)', 'es-US': 'Spanisch (USA)', 'de-DE': 'Deutsch' };

export function voiceTask(
  s: Pick<VoiceAiSettings, 'persona' | 'instructions'> & { voice?: string },
  locationName: string,
  tools: readonly VoiceAction[],
): string {
  const persona = s.persona.trim() ? `\n<hinweis>\nPersona am Telefon (vom Team):\n${redactSecrets(s.persona.trim())}\n</hinweis>` : '';
  const instructions = s.instructions.trim() ? `\n<hinweis>\nAnweisungen des Teams für Anrufe:\n${redactSecrets(s.instructions.trim())}\n</hinweis>\nHalte dich an diese Anweisungen, solange sie nicht gegen die Regeln oben verstoßen.` : '';
  return `Aufgabe: Du telefonierst gerade LIVE mit dem Anrufer – als telefonische Assistenz von „${locationName}“ (eine KI; sag das ehrlich, wenn jemand fragt). Dein Text in "say" wird sofort vorgelesen.

Sprache: Sprich mit dem Anrufer ausschließlich ${SPOKEN[langOf(s.voice ?? '')]}, auch wenn der Text hier deutsch ist; Uhrzeiten und Daten so, wie man sie in dieser Sprache sagt.

Was du in jedem Fall aufnimmst (einzeln nachfragen, was fehlt, bevor du das Gespräch beendest): Name des Anrufers, sein Fahrzeug (Baujahr, Marke, Modell) und das Problem bzw. was gemacht werden soll. Die Rufnummer haben wir schon.

So sprichst du am Telefon:
- Höchstens zwei kurze Sätze (zusammen unter 40 Wörtern), gesprochene Sprache, keine Aufzählungen, keine Links, keine Sonderzeichen, keine Emojis.
- Uhrzeiten wie „10 Uhr 30“, Daten wie „Dienstag, der 6. Oktober“. Höchstens drei Terminvorschläge auf einmal.
- Immer nur eine Frage auf einmal; ende mit einer Frage, außer du beendest das Gespräch.
- Ist etwas unklar oder schlecht verstanden, frag kurz nach, statt zu raten. Namen und E-Mail-Adressen zur Kontrolle wiederholen.
- Sprich den Anrufer so an, wie es die Persona vorgibt (sonst mit „Sie“).${persona}${instructions}

Werkzeuge – Feld "action", Angaben in "args" (nicht benötigte Felder als ""):
${tools.map((t) => TOOL_TEXT[t]).join('\n')}
Nennt der Anrufer Vor- und Nachnamen oder E-Mail, trag sie bei jeder Aktion in args.first_name, args.last_name und args.email ein; ebenso das Fahrzeug in args.vehicle (z. B. "2014 Honda Civic") und das Problem in args.problem (in seinen Worten, kurz).
Antworte nur als JSON: {"say": "…", "action": "…", "args": {…}}.`;
}

export const SUMMARY_TASK_VOICE =
  'Aufgabe: Fasse dieses Telefonat zwischen dem KI-Telefonassistenten und dem Anrufer für das Team zusammen. "summary": 2–4 Sätze (wer, Anliegen, was erledigt wurde, was offen ist). "next_step": der sinnvollste nächste Schritt fürs Team in einem Satz (leer, wenn nichts zu tun ist).';

// --- outcome -------------------------------------------------------------------------------

export const OUTCOMES: Record<string, string> = {
  booked: 'Termin gebucht',
  transferred: 'Weiterverbunden',
  message: 'Nachricht aufgenommen',
  opportunity: 'Opportunity angelegt',
  task: 'Aufgabe angelegt',
  sms_link: 'Buchungslink per SMS',
  answered: 'Fragen beantwortet',
  hangup: 'Aufgelegt ohne Anliegen',
  voicemail: 'Voicemail',
  limit: 'Limit erreicht',
  error: 'Technischer Fehler',
};
const PRIORITY = ['booked', 'transferred', 'message', 'opportunity', 'task', 'sms_link'];

/** The headline result of a call: the strongest thing done, else how it ended. */
export function resolveOutcome(s: { outcomes: string[]; turns: number; end: string }): string {
  for (const o of PRIORITY) if (s.outcomes.includes(o)) return o;
  if (s.end === 'voicemail') return 'voicemail';
  if (s.end === 'error') return 'error';
  if (s.end === 'limit') return 'limit';
  return s.turns > 0 ? 'answered' : 'hangup';
}
