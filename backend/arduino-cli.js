/**
 * Run Arduino CLI: compile and upload. Uses config from env (ARDUINO_BOARD, ARDUINO_PORT).
 */

import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GENERATED_DIR = path.join(ROOT, 'arduino', 'generated');
const SKETCH_NAME = 'HexapodLLM';

const COMPILE_UPLOAD_TIMEOUT_MS = 90 * 1000;

function runCli(args, cwd, timeoutMs = COMPILE_UPLOAD_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const proc = spawn('arduino-cli', args, {
      cwd: cwd || GENERATED_DIR,
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });

    const t = setTimeout(() => {
      proc.kill('SIGTERM');
      reject(new Error(`arduino-cli timed out after ${timeoutMs / 1000}s. stdout: ${stdout} stderr: ${stderr}`));
    }, timeoutMs);

    proc.on('error', (err) => {
      clearTimeout(t);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(t);
      resolve({ code, stdout, stderr });
    });
  });
}

/**
 * Compile the sketch in arduino/generated/HexapodLLM.
 * @param {string} fqbn - e.g. arduino:avr:mega
 */
export async function compile(fqbn) {
  const sketchPath = path.join(GENERATED_DIR, SKETCH_NAME);
  const { code, stdout, stderr } = await runCli(
    ['compile', '--fqbn', fqbn, sketchPath],
    undefined,
    COMPILE_UPLOAD_TIMEOUT_MS
  );
  return { success: code === 0, stdout, stderr };
}

/**
 * Upload the compiled sketch to the board.
 * @param {string} fqbn
 * @param {string} port - e.g. /dev/cu.usbmodem14101
 */
export async function upload(fqbn, port) {
  const sketchPath = path.join(GENERATED_DIR, SKETCH_NAME);
  const { code, stdout, stderr } = await runCli(
    ['upload', '--fqbn', fqbn, '-p', port, sketchPath],
    undefined,
    COMPILE_UPLOAD_TIMEOUT_MS
  );
  return { success: code === 0, stdout, stderr };
}
