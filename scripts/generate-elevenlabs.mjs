import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gearIds, gears } from '../src/config.js';

// Baca .env lokal sederhana tanpa dependency tambahan jika dijalankan tanpa flag --env-file.
function loadEnv(file = '.env') {
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

loadEnv();

const apiKey = process.env.ELEVENLABS_API_KEY;
if (!apiKey || apiKey === 'your_elevenlabs_api_key_here') {
  console.error('ELEVENLABS_API_KEY belum diisi di .env');
  process.exit(1);
}

const modelId = process.env.ELEVENLABS_TTS_MODEL || 'eleven_v4';
const outDir = resolve('public/audio');
mkdirSync(outDir, { recursive: true });

// Gunakan model ekspresif Eleven v4 dengan tag emosi agar teriakan terdengar hidup seperti di game.
const voiceConfig = {
  lincah: [process.env.ELEVENLABS_VOICE_LINCAH || 'TX3LPaxmHKxFdv7VOQHJ', '[shouting]', { stability: 0.0, similarity_boost: 0.85 }],
  'black-skyfang': [process.env.ELEVENLABS_VOICE_BLACK_SKYFANG || 'iP95p4xoKVk53GoZ742B', '[fiercely shouting]', { stability: 0.0, similarity_boost: 0.85 }],
  genta: [process.env.ELEVENLABS_VOICE_GENTA || 'IKne3meq5aSn9XLyUdCD', '[shouting]', { stability: 0.0, similarity_boost: 0.85 }],
  nadi: [process.env.ELEVENLABS_VOICE_NADI || 'SOYHLrjzK2X1ezoPC6cr', '[yelling]', { stability: 0.0, similarity_boost: 0.85 }],
  phoenix: [process.env.ELEVENLABS_VOICE_PHOENIX || 'FGY2WhTYpPnrIDTdsKH5', '[shouting]', { stability: 0.0, similarity_boost: 0.85 }],
  tyrex: [process.env.ELEVENLABS_VOICE_TYREX || 'pNInz6obpgDQGcFmaJgB', '[roaring]', { stability: 0.0, similarity_boost: 0.85 }],
  mantis: [process.env.ELEVENLABS_VOICE_MANTIS || 'EXAVITQu4vr4xnSDxMaL', '[shouting]', { stability: 0.0, similarity_boost: 0.85 }],
  onyx: [process.env.ELEVENLABS_VOICE_ONYX || 'N2lVS1w4EtoT3dr4eOWO', '[fiercely]', { stability: 0.0, similarity_boost: 0.85 }],
};

const sfxJobs = {
  impact_1: ['heavy thick spinning iron discs violently colliding, sharp high-speed steel-on-steel clang, metallic ring resonance, shower of sparks, punchy bass thud, realistic metal combat', 0.9, 0.7],
  impact_2: ['two dense forged steel plates slamming together at high RPM, crisp iron disc smash, ringing harmonic metal ping, brief metallic skid, intense clash', 0.9, 0.7],
  impact_3: ['high-speed metal blade discs smashing edge to edge, fierce iron clang, shimmering steel vibration, electric spark crack, tight punchy impact', 0.9, 0.7],
  impact_heavy: ['massive devastating collision of two heavy spinning iron discs, thunderous forged steel slam, loud ringing metal resonance, fierce spark shower, deep sub-bass punch, stadium arena echo', 1.4, 0.72],
  intro_clash: ['cinematic heavy spinning iron discs colliding head-on at full speed, epic loud steel-on-steel ring clang, deep bass drop, explosive metallic sparks, reverberating iron chime', 1.8, 0.72],
  wall_1: ['heavy spinning iron disc slamming hard against a thick steel arena wall, dense metallic clang and brief iron scrape', 0.8, 0.7],
  wall_2: ['forged steel bumper disc ricocheting off a solid iron barrier, sharp heavy metal knock and short grinding screech', 0.8, 0.7],
  burst: ['epic anime special move impact explosion, deep sub bass shockwave, shattering metallic thunder crack, electric energy burst', 1.8, 0.55],
  guard: ['sharp anime steel disc parry clang, loud bright forged iron deflection ring, crisp metallic shock', 0.9, 0.72],
  gear_motor: ['continuous steady high-RPM miniature RC racing toy car electric motor whine and spinning gear whirr humming on hard plastic arena floor, consistent pitch loop, anime Crush Gear sound', 6.0, 0.55],
  gear_grind: ['continuous fierce scraping of two fast spinning iron discs grinding edge to edge, sharp metallic screech and sizzling steel friction sparks, seamless loop', 3.5, 0.72],
  gear_launch: ['high-speed miniature electric battle car launch rev-up zipping forward with spinning plastic-steel gears and sharp turbine whoosh, anime tournament arena start SFX', 1.5, 0.55],
  home_bgm: ['upbeat energetic anime arcade racing game garage background music, driving synth rock bassline, electric guitar power chords, crisp electronic drums, futuristic battle toy tournament hype vibe, instrumental only, no vocals', 20.0, 0.45],
};

// Kalimat penuh ekspresif per pilot: "Ayo <Gear>! <JURUS>, kalahkan <Lawan>!"
const shoutJobs = {};
for (const id of gearIds) {
  const [voiceId, tag, settings] = voiceConfig[id] ?? voiceConfig.lincah;
  const g = gears[id];
  const jurusUpper = g.jurus.toUpperCase();
  shoutJobs[`shout_${id}`] = [voiceId, `${tag} Ayo ${g.name}! ${jurusUpper}! Kalahkan lawanmu!`, settings];
  for (const rivalId of gearIds) {
    if (rivalId === id) continue;
    shoutJobs[`shout_${id}_vs_${rivalId}`] = [voiceId, `${tag} Ayo ${g.name}! ${jurusUpper}! Kalahkan ${gears[rivalId].name}!`, settings];
  }
}

async function generateSfx(name, [text, duration_seconds, prompt_influence]) {
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, duration_seconds, prompt_influence }),
  });
  if (!res.ok) throw new Error(`SFX ${name} gagal (${res.status}): ${await res.text()}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(resolve(outDir, `${name}.mp3`), buf);
  console.log(`SFX  ${name}.mp3 — ${(buf.length / 1024).toFixed(1)} KB`);
}

async function generateShout(name, [voiceId, text, voice_settings]) {
  const body = { text, model_id: modelId, voice_settings };
  if (modelId.startsWith('eleven_v3') || modelId.startsWith('eleven_v4')) body.language_code = 'id';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`TTS ${name} gagal (${res.status}): ${await res.text()}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(resolve(outDir, `${name}.mp3`), buf);
  console.log(`TTS  ${name}.mp3 — ${(buf.length / 1024).toFixed(1)} KB`);
}

const args = process.argv.slice(2);
let targets;
if (args[0] === '--shouts') targets = Object.keys(shoutJobs);
else if (args[0] === '--sfx') targets = Object.keys(sfxJobs);
else targets = args.length ? args : [...Object.keys(sfxJobs), ...Object.keys(shoutJobs)];

// Jalankan 3 paralel agar cepat tanpa memicu batas rate limit free tier ElevenLabs.
const queue = [...targets];
const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
  while (queue.length) {
    const name = queue.shift();
    if (sfxJobs[name]) await generateSfx(name, sfxJobs[name]);
    else if (shoutJobs[name]) await generateShout(name, shoutJobs[name]);
    else console.warn(`Aset tidak dikenal: ${name}`);
  }
});
await Promise.all(workers);

const subRes = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
  headers: { 'xi-api-key': apiKey },
});
if (subRes.ok) {
  const s = await subRes.json();
  console.log(`Sisa kuota ElevenLabs: ${s.character_limit - s.character_count} / ${s.character_limit}`);
}
