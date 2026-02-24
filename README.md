# Hexapod LLM — Voice to Arduino

Control a 12-DOF hexapod by voice or text. The LLM turns your request into Arduino code that runs only on the robot’s 12 motors (6 abduction, 6 flexion). No other hardware or system control.

## Quick start

### Standalone desktop app (recommended)

From the project root:

1. `npm install` (installs Electron at root)
2. `cd backend && npm install` and `cd frontend && npm install` (if not done yet)
3. Put your Gemini key in `backend/.env`: `USE_GEMINI=true` and `GEMINI_API_KEY=...`
4. `npm run desktop` — builds the frontend, starts the backend, and opens the app in an Electron window (no browser)

Or run the app once built: `npm run build && npm start`.

### Browser + separate servers

1. **Backend:** `cd backend && npm install`, add `backend/.env` (e.g. `USE_GEMINI=true`, `GEMINI_API_KEY`), then `npm start`
2. **Frontend:** `cd frontend && npm install && npm run dev`, open http://localhost:5173
3. **Robot:** Target is **Teensy 4.1** (12 servos). Install Teensy core for Arduino CLI; set `ARDUINO_PORT` in `backend/.env`. Adjust pins in `arduino/base/HexapodBase.ino`. Or use “Generate & upload” in the app. Set `ARDUINO_PORT` in `backend/.env` for uploads.

## Project layout

- `arduino/base/` — Base sketch (12 servos, limits, injection point for LLM code).
- `arduino/generated/` — Generated sketch used for compile/upload (do not edit).
- `backend/` — Express server: LLM code generation, sanitization, Arduino CLI compile/upload.
- `frontend/` — Vite + React UI: voice + text input, “Preview code” and “Generate & upload”.

## Environment (backend)

| Variable | Description |
|----------|-------------|
| **LLM (use one)** | |
| `USE_GEMINI` | Set to `true` to use Google Gemini. |
| `GEMINI_API_KEY` | Gemini API key (from Google AI Studio). |
| `GEMINI_MODEL` | Model name (default `gemini-3-flash-preview`). |
| `OPENAI_API_KEY` | OpenAI API key (if not using Gemini/Ollama). |
| `USE_OLLAMA` | Set to `true` to use local Ollama (no API key). |
| `OLLAMA_BASE_URL` | Ollama server (default `http://localhost:11434`). |
| `OLLAMA_MODEL` | Model name (default `llama3.2`). Run `ollama pull llama3.2` first. |
| **Arduino** | |
| `ARDUINO_FQBN` | Board FQBN (default `teensy:avr:teensy41` for Teensy 4.1). Install Teensy: add board URL then `arduino-cli core install teensy:avr`. |
| `ARDUINO_PORT` | Serial port (e.g. `/dev/cu.usbmodem*` on macOS for Teensy). |
| `PORT` | Backend port (default 3001). |

## Safety

- The LLM output is sanitized (no `#include`, `system()`, extra pins, etc.) and injected only into `runUserSequence()`.
- Angle limits are enforced in the base sketch: abduction ±45°, flexion ±90°.
- Upload is rate-limited (e.g. 10 per minute per IP). Compile/upload timeout is 90 seconds.
