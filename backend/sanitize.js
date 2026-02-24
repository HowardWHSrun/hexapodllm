/**
 * Sanitize LLM-generated code: allow only safe C++ for runUserSequence().
 * Block: #include, system(, exec(, WiFi, Serial (optional), other dangerous patterns.
 * Allow: writeAbduction, writeFlexion, delay, for, if, int, {, }, etc.
 */

const BLOCK_PATTERNS = [
  /#\s*include/gi,
  /\bsystem\s*\s*\(/gi,
  /\bexec(l?v?)?\s*\s*\(/gi,
  /\bWiFi\b/gi,
  /\bProcess\b/gi,
  /\bFile\b/gi,
  /\bfopen\b/gi,
  /\bpopen\b/gi,
  /\beval\b/gi,
  /\battach\b/gi,
  /\bdetach\b/gi,
  /\bpinMode\b/gi,
  /\bdigitalWrite\b/gi,
  /\bdigitalRead\b/gi,
  /\banalogWrite\b/gi,
  /\banalogRead\b/gi,
  /\bSerial\./gi,
];

const ALLOWED_IDENTIFIERS = new Set([
  'writeAbduction', 'writeFlexion', 'delay',
  'for', 'if', 'else', 'while', 'do', 'switch', 'case', 'break', 'return',
  'int', 'long', 'void', 'const',
  'true', 'false',
]);

function isLikelySafeLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('/*')) return true;
  for (const pat of BLOCK_PATTERNS) {
    if (pat.test(line)) return false;
  }
  return true;
}

/**
 * Sanitize raw LLM output: strip markdown code fences, then block dangerous lines.
 * @param {string} raw
 * @returns {string} code safe to inject (may be empty)
 */
export function sanitizeGeneratedCode(raw) {
  if (!raw || typeof raw !== 'string') return '';

  let code = raw
    .replace(/^```\w*\n?/g, '')
    .replace(/\n?```$/g, '')
    .trim();

  const lines = code.split('\n');
  const kept = [];
  for (const line of lines) {
    if (!isLikelySafeLine(line)) continue;
    // Drop lines that look like function signature (user must only output body)
    if (/^\s*void\s+runUserSequence\s*\s*\(/i.test(line)) continue;
    if (/^\s*}\s*$/.test(line) && kept.length === 0) continue;
    // Drop truncated lines (e.g. "write" or "writeF" without "(" — incomplete call)
    const t = line.trim();
    if (/^\s*write\w*\s*$/i.test(t) && !t.includes('(')) continue;
    kept.push(line);
  }

  code = kept.join('\n').trim() || 'delay(1000);';

  // Ensure balanced braces so truncated LLM output still compiles
  let open = 0;
  for (const c of code) {
    if (c === '{') open++;
    else if (c === '}') open--;
  }
  if (open > 0) code += '\n' + '}'.repeat(open);

  return code;
}
