import React, { useState, useCallback, useRef } from 'react';
import './App.css';

const API_BASE = '/api';

function useSpeechRecognition() {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);
  const recognitionRef = useRef(null);

  const start = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('Speech recognition not supported in this browser.');
      return;
    }
    setError(null);
    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (e) => {
      const transcript = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join('');
      if (transcript && window.onVoiceResult) window.onVoiceResult(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e) => {
      setListening(false);
      setError(e.error === 'no-speech' ? null : e.error);
    };
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  return { start, stop, listening, error };
}

export default function App() {
  const [text, setText] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [logs, setLogs] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(null);
  const { start: startVoice, stop: stopVoice, listening, error: voiceError } = useSpeechRecognition();

  const setTextFromVoice = useCallback((transcript) => {
    setText((prev) => (prev ? prev + ' ' + transcript : transcript));
  }, []);
  React.useEffect(() => {
    window.onVoiceResult = setTextFromVoice;
    return () => { window.onVoiceResult = null; };
  }, [setTextFromVoice]);

  async function handlePreview() {
    if (!text.trim()) {
      setStatus('Enter or speak a command first.');
      return;
    }
    setLoading(true);
    setStatus('Generating code...');
    setLogs(null);
    setUploadSuccess(null);
    try {
      const res = await fetch(`${API_BASE}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() }),
      });
      const raw = await res.text();
      const data = raw ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : {};
      if (!res.ok) throw new Error(data.error || raw || 'Request failed');
      setCode(data.code || '');
      setStatus('Preview ready.');
    } catch (err) {
      const msg = err.message || String(err);
      setStatus(msg === 'Failed to fetch' ? 'Error: Cannot reach backend. Restart the app (npm run desktop).' : 'Error: ' + msg);
      setCode('');
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateAndUpload() {
    if (!text.trim()) {
      setStatus('Enter or speak a command first.');
      return;
    }
    setLoading(true);
    setStatus('Generating and uploading...');
    setLogs(null);
    setUploadSuccess(null);
    try {
      const res = await fetch(`${API_BASE}/generate-and-upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), upload: true }),
      });
      const raw = await res.text();
      const data = raw ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : {};
      if (!res.ok) throw new Error(data.error || raw || 'Request failed');
      setCode(data.code || '');
      setLogs(data.logs || null);
      setUploadSuccess(data.success);
      setStatus(data.success ? 'Compiled and uploaded to robot.' : (data.error || 'Upload failed.'));
    } catch (err) {
      const msg = err.message || String(err);
      setStatus(msg === 'Failed to fetch' ? 'Error: Cannot reach backend. Restart the app (npm run desktop).' : 'Error: ' + msg);
      setUploadSuccess(false);
      setCode('');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <header className="header">
        <h1>Hexapod LLM</h1>
        <p className="tagline">Tell the robot what to do. Voice or text turns into Arduino code and runs on the hexapod.</p>
      </header>

      <section className="input-section">
        <div className="input-row">
          <textarea
            className="text-input"
            placeholder="e.g. Wave the front two legs, then stand still."
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            disabled={loading}
          />
          <div className="voice-actions">
            <button
              type="button"
              className={`btn btn-voice ${listening ? 'active' : ''}`}
              onClick={listening ? stopVoice : startVoice}
              disabled={loading}
              title={listening ? 'Stop listening' : 'Start voice input'}
            >
              {listening ? 'Stop' : 'Voice'}
            </button>
          </div>
        </div>
        {voiceError && <p className="voice-error">{voiceError}</p>}
        <div className="actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePreview}
            disabled={loading}
          >
            Preview code
          </button>
          <button
            type="button"
            className="btn btn-upload"
            onClick={handleGenerateAndUpload}
            disabled={loading}
          >
            {loading ? 'Working…' : 'Generate & upload'}
          </button>
        </div>
      </section>

      <section className="status-section">
        <p className={`status ${uploadSuccess === true ? 'success' : uploadSuccess === false ? 'error' : ''}`}>
          {status || 'Enter a command and press Preview or Generate & upload.'}
        </p>
      </section>

      {code && (
        <section className="code-section">
          <h2>Generated code</h2>
          <pre className="code-block"><code>{code}</code></pre>
        </section>
      )}

      {logs && (
        <section className="logs-section">
          <h2>Logs</h2>
          {logs.compile && (
            <div className="log-block">
              <strong>Compile</strong>
              <pre>{logs.compile.stdout || ''}{logs.compile.stderr || ''}</pre>
            </div>
          )}
          {logs.upload && (
            <div className="log-block">
              <strong>Upload</strong>
              <pre>{logs.upload.stdout || ''}{logs.upload.stderr || ''}</pre>
            </div>
          )}
        </section>
      )}

      <footer className="footer">
        <p>12 motors only: 6 abduction, 6 flexion. Limits enforced on the robot.</p>
      </footer>
    </div>
  );
}
