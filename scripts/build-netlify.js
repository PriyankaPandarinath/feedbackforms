const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const PUBLIC_FILES = [
  'index.html',
  'app.js',
  'style.css',
  'major-batches.js',
  'supabase-config.js',
  'manifest.json',
  'sw.js',
  'logo.png',
  'icon-192.png',
  'icon-512.png',
  'icon-192.svg',
  'icon-512.svg',
  'employer_feedback_form.pdf',
  'admin_feedback_form.pdf'
];

// Ensure PNG icons exist before copying
try {
  const pngGen = require(path.join(ROOT, 'generate-png-icons.js'));
  if (pngGen && typeof pngGen.ensurePngIcons === 'function') {
    pngGen.ensurePngIcons();
  }
} catch (err) {
  console.warn('[build-netlify] PNG icon check warning:', err.message);
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

let copied = 0;
for (const file of PUBLIC_FILES) {
  const src = path.join(ROOT, file);
  const dest = path.join(DIST, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    copied++;
  }
}

console.log(`[build-netlify] Published ${copied} static asset(s) to dist/`);
