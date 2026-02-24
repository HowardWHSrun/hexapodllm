/**
 * Hexapod LLM Backend
 * POST /api/generate: generate code only (preview).
 * POST /api/generate-and-upload: generate, compile, upload to Arduino.
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });

import express from 'express';
import cors from 'cors';
import OpenAI from 'openai';
import { HEXAPOD_SYSTEM_PROMPT, buildUserPrompt } from './prompts/hexapod.js';
import { sanitizeGeneratedCode } from './sanitize.js';
import { compile, upload } from './arduino-cli.js';

const ROOT = path.resolve(__dirname, '..');
const BASE_SKETCH_PATH = path.join(ROOT, 'arduino', 'base', 'HexapodBase.ino');
const GENERATED_DIR = path.join(ROOT, 'arduino', 'generated');
const SKETCH_NAME = 'HexapodLLM';
const INJECTION_MARKER = '  // HEXAPOD_LLM_USER_CODE';

const app = express();
app.use(cors());
app.use(express.json());

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const USE_GEMINI = (process.env.USE_GEMINI === 'true' || process.env.LLM_PROVIDER === 'gemini') && GEMINI_API_KEY;
const USE_OLLAMA = process.env.USE_OLLAMA === 'true' || process.env.LLM_PROVIDER === 'ollama';
const OLLAMA_BASE = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';
const ARDUINO_FQBN = process.env.ARDUINO_FQBN || 'teensy:avr:teensy41';
const ARDUINO_PORT = process.env.ARDUINO_PORT || '';

// Simple in-memory rate limit: max 10 uploads per minute per IP
const uploadCounts = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 10;

function checkRateLimit(ip) {
  const now = Date.now();
  let bucket = uploadCounts.get(ip) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
  if (now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
  }
  bucket.count++;
  uploadCounts.set(ip, bucket);
  return bucket.count <= RATE_LIMIT_MAX;
}

function getOpenAIClient() {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is not set. Add it to .env');
  }
  return new OpenAI({ apiKey: OPENAI_API_KEY });
}

/**
 * Read base sketch and inject user code into runUserSequence().
 */
function injectUserCode(baseContent, userCode) {
  const safeCode = sanitizeGeneratedCode(userCode);
  const indent = '  ';
  const indented = safeCode
    .split('\n')
    .map((line) => indent + line)
    .join('\n');

  if (!baseContent.includes(INJECTION_MARKER)) {
    throw new Error('Base sketch missing injection marker HEXAPOD_LLM_USER_CODE');
  }
  return baseContent.replace(INJECTION_MARKER, indented);
}

/**
 * Write full sketch to arduino/generated/HexapodLLM/HexapodLLM.ino
 * (Arduino CLI expects sketch folder name = sketch file name)
 */
function writeGeneratedSketch(fullContent) {
  const sketchDir = path.join(GENERATED_DIR, SKETCH_NAME);
  if (!fs.existsSync(sketchDir)) {
    fs.mkdirSync(sketchDir, { recursive: true });
  }
  const inoPath = path.join(sketchDir, `${SKETCH_NAME}.ino`);
  fs.writeFileSync(inoPath, fullContent, 'utf8');
  return inoPath;
}

/**
 * Call Google Gemini to generate code (REST API to avoid SDK model default).
 */
async function generateCodeGemini(userText) {
  const modelId = (typeof GEMINI_MODEL === 'string' && GEMINI_MODEL) ? GEMINI_MODEL : 'gemini-3-flash-preview';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: HEXAPOD_SYSTEM_PROMPT + '\n\n' + buildUserPrompt(userText) }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 102400 },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API ${res.status}: ${errText}`);
  }
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned no text');
  return text.trim();
}

/**
 * Call Ollama (local) to generate code. No API key required.
 */
async function generateCodeOllama(userText) {
  const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: [
        { role: 'system', content: HEXAPOD_SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(userText) },
      ],
      stream: false,
      options: { temperature: 0.3, num_predict: 1024 },
    }),
  });
  if (!res.ok) throw new Error(`Ollama error: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return (data.message?.content || '').trim();
}

/**
 * Call Gemini, Ollama, or OpenAI to generate code from user text.
 */
async function generateCode(userText) {
  if (USE_GEMINI) return generateCodeGemini(userText);
  if (USE_OLLAMA) return generateCodeOllama(userText);
  const openai = getOpenAIClient();
  const response = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    messages: [
      { role: 'system', content: HEXAPOD_SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(userText) },
    ],
    max_tokens: 1024,
    temperature: 0.3,
  });
  const raw = response.choices[0]?.message?.content?.trim() || '';
  return raw;
}

// POST /api/generate — preview only
app.post('/api/generate', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid "text" in body' });
    }
    const rawCode = await generateCode(text.trim());
    const sanitized = sanitizeGeneratedCode(rawCode);
    return res.json({ code: sanitized, raw: rawCode });
  } catch (err) {
    console.error('POST /api/generate', err);
    return res.status(500).json({ error: err.message || 'Generation failed' });
  }
});

// POST /api/generate-and-upload — generate, compile, upload
app.post('/api/generate-and-upload', async (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    return res.status(429).json({
      error: 'Too many uploads. Please wait a minute and try again.',
      success: false,
    });
  }

  try {
    const { text, upload: doUpload = true } = req.body;
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid "text" in body' });
    }

    const rawCode = await generateCode(text.trim());
    const baseContent = fs.readFileSync(BASE_SKETCH_PATH, 'utf8');
    const fullContent = injectUserCode(baseContent, rawCode);
    writeGeneratedSketch(fullContent);

    const compileResult = await compile(ARDUINO_FQBN);
    const logs = { compile: { stdout: compileResult.stdout, stderr: compileResult.stderr } };

    if (!compileResult.success) {
      return res.json({
        success: false,
        code: sanitizeGeneratedCode(rawCode),
        logs,
        error: 'Compile failed',
      });
    }

    if (doUpload && ARDUINO_PORT) {
      const uploadResult = await upload(ARDUINO_FQBN, ARDUINO_PORT);
      logs.upload = { stdout: uploadResult.stdout, stderr: uploadResult.stderr };
      if (!uploadResult.success) {
        return res.json({
          success: false,
          code: sanitizeGeneratedCode(rawCode),
          logs,
          error: 'Upload failed',
        });
      }
    } else if (doUpload && !ARDUINO_PORT) {
      return res.json({
        success: false,
        code: sanitizeGeneratedCode(rawCode),
        logs,
        error: 'ARDUINO_PORT not set. Set it in .env to upload.',
      });
    }

    return res.json({
      success: true,
      code: sanitizeGeneratedCode(rawCode),
      logs,
      message: doUpload && ARDUINO_PORT ? 'Compiled and uploaded.' : 'Compiled.',
    });
  } catch (err) {
    console.error('POST /api/generate-and-upload', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Request failed',
    });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  const llm = USE_GEMINI ? 'gemini' : USE_OLLAMA ? 'ollama' : OPENAI_API_KEY ? 'openai' : 'none';
  res.json({ ok: true, llm, arduinoPort: ARDUINO_PORT ? 'set' : 'not set' });
});

// Standalone GUI: serve built frontend when frontend/dist exists
const FRONTEND_DIST = path.join(ROOT, 'frontend', 'dist');
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Hexapod LLM backend listening on http://localhost:${PORT}`);
  if (USE_GEMINI) console.log('Using Gemini for code generation.');
  else if (USE_OLLAMA) console.log('Using Ollama (local LLM); no API key needed.');
  else if (!OPENAI_API_KEY) console.warn('OPENAI_API_KEY not set. Set USE_GEMINI=true and GEMINI_API_KEY to use Gemini.');
  if (!ARDUINO_PORT) console.warn('ARDUINO_PORT not set; upload will be skipped.');
});
