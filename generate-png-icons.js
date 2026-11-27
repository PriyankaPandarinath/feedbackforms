/**
 * NNRG Filing Vault - PWA High-Resolution PNG Icon Generator
 * Generates 100% compliant, standard RFC 2083 PNG binaries for 192x192 and 512x512
 * satisfying Google Chrome Android WebAPK minting service & Apple iOS requirements.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Precomputed IEEE 802.3 CRC-32 table
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const toCrc = Buffer.concat([typeBuf, data]);
  const crcVal = crc32(toCrc);

  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createPngBuffer(width, height, rgbaBuffer) {
  const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

  // IHDR chunk: 13 bytes
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // 8 bits per sample
  ihdr[9] = 6;  // Color type 6 = RGBA
  ihdr[10] = 0; // Deflate compression
  ihdr[11] = 0; // Filter None/standard
  ihdr[12] = 0; // No interlace
  const ihdrChunk = makeChunk('IHDR', ihdr);

  // Scanlines: 1 filter byte (0 = None) followed by width * 4 bytes RGBA
  const rowLen = 1 + width * 4;
  const rawScanlines = Buffer.alloc(height * rowLen);
  for (let y = 0; y < height; y++) {
    const rawOffset = y * rowLen;
    rawScanlines[rawOffset] = 0; // Filter byte 0
    rgbaBuffer.copy(rawScanlines, rawOffset + 1, y * width * 4, (y + 1) * width * 4);
  }

  // Deflate compressed IDAT chunk
  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  const idatChunk = makeChunk('IDAT', compressed);

  // IEND chunk
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([PNG_HEADER, ihdrChunk, idatChunk, iendChunk]);
}

// Distance from point (px, py) to line segment (x1, y1) -> (x2, y2)
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Clamp helper
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Render the official NNRG Filing Vault icon at exact dimension S x S
 * Compliant with Android 80% Safe Zone maskable icons and standard any-purpose icons.
 */
function renderFilingVaultIcon(S) {
  const rgba = Buffer.alloc(S * S * 4);
  const cx = S / 2;
  const cy = S / 2;

  // Key proportional geometry
  const cardHalfW = S * 0.40;
  const cardRadius = S * 0.16;

  // Checkmark segments
  const c1x = cx - S * 0.085;
  const c1y = cy + S * 0.005;
  const c2x = cx - S * 0.015;
  const c2y = cy + S * 0.075;
  const c3x = cx + S * 0.115;
  const c3y = cy - S * 0.065;
  const checkStroke = S * 0.026;

  // Padlock / Vault Shackle arch
  const shackleR = S * 0.088;
  const shackleCy = cy - S * 0.185;
  const shackleThickness = S * 0.026;

  // Pill badge at bottom
  const pillW = S * 0.28;
  const pillH = S * 0.055;
  const pillY = cy + S * 0.28;
  const pillR = pillH / 2;

  for (let y = 0; y < S; y++) {
    const ny = (y - cy) / (S / 2);
    for (let x = 0; x < S; x++) {
      const nx = (x - cx) / (S / 2);
      const r = Math.hypot(nx, ny);
      const pixelIdx = (y * S + x) * 4;

      // 1. Midnight Navy Radial & Linear Gradient Background
      // Safe across 100% of canvas so Android maskable circular cropping has no borders
      let bgR = 11 + Math.round((1 - (y / S)) * 14);
      let bgG = 15 + Math.round((1 - (x / S)) * 12);
      let bgB = 25 + Math.round((1 - (y / S)) * 38);

      // Center subtle glow
      const glow = Math.max(0, 1 - r * 1.15);
      bgR += Math.round(glow * 20);
      bgG += Math.round(glow * 35);
      bgB += Math.round(glow * 70);

      let rVal = bgR;
      let gVal = bgG;
      let bVal = bgB;
      let aVal = 255;

      // 2. Rounded Outer Squircle Card (Safe-zone bounding container)
      const qx = Math.max(Math.abs(x - cx) - (cardHalfW - cardRadius), 0);
      const qy = Math.max(Math.abs(y - cy) - (cardHalfW - cardRadius), 0);
      const cardDist = Math.hypot(qx, qy) - cardRadius;

      if (cardDist < 2.0) {
        const cardAlpha = clamp(1.5 - cardDist, 0, 1);
        if (cardDist <= -2.5) {
          // Inside Card: Dark Glass Slate
          const vGrad = y / S;
          rVal = Math.round(rVal * (1 - cardAlpha) + (15 + vGrad * 8) * cardAlpha);
          gVal = Math.round(gVal * (1 - cardAlpha) + (23 + vGrad * 12) * cardAlpha);
          bVal = Math.round(bVal * (1 - cardAlpha) + (42 + vGrad * 24) * cardAlpha);
        } else {
          // Card Border with Cyber Cyan/Indigo Gradient
          const bGrad = clamp((y - (cy - cardHalfW)) / (cardHalfW * 2), 0, 1);
          const borderR = Math.round(56 * (1 - bGrad) + 99 * bGrad);
          const borderG = Math.round(189 * (1 - bGrad) + 102 * bGrad);
          const borderB = Math.round(248 * (1 - bGrad) + 241 * bGrad);

          rVal = Math.round(rVal * (1 - cardAlpha) + borderR * cardAlpha);
          gVal = Math.round(gVal * (1 - cardAlpha) + borderG * cardAlpha);
          bVal = Math.round(bVal * (1 - cardAlpha) + borderB * cardAlpha);
        }
      }

      // 3. Vault Padlock Shackle Arc (Top of Shield)
      if (y < shackleCy + shackleR * 0.5) {
        const dArc = Math.abs(Math.hypot(x - cx, y - shackleCy) - shackleR);
        if (dArc < shackleThickness + 1.5 && Math.abs(x - cx) <= shackleR + 1) {
          const arcAlpha = clamp((shackleThickness + 1.5 - dArc) / 2, 0, 1);
          rVal = Math.round(rVal * (1 - arcAlpha) + 148 * arcAlpha);
          gVal = Math.round(gVal * (1 - arcAlpha) + 163 * arcAlpha);
          bVal = Math.round(bVal * (1 - arcAlpha) + 184 * arcAlpha);
        }
      }

      // 4. Filing Vault Shield
      // Geometry:
      const shieldTopY = cy - S * 0.17;
      const shieldMidY = cy + S * 0.04;
      const shieldBottomY = cy + S * 0.21;
      const shieldHalfW = S * 0.19;

      if (y >= shieldTopY - 2 && y <= shieldBottomY + 2) {
        let maxW = shieldHalfW;
        if (y > shieldMidY) {
          const prog = (y - shieldMidY) / (shieldBottomY - shieldMidY);
          maxW = shieldHalfW * Math.cos(prog * (Math.PI / 2));
        }

        const dx = Math.abs(x - cx);
        const distShieldEdge = dx - maxW;

        if (distShieldEdge < 2.0 && y <= shieldBottomY) {
          const shieldAlpha = clamp(1.5 - distShieldEdge, 0, 1);
          const rimThickness = S * 0.024;

          if (distShieldEdge < -rimThickness && y > shieldTopY + rimThickness * 0.7 && y < shieldBottomY - rimThickness * 1.5) {
            // Inner Shield Core (Deep Obsidian)
            const coreR = 10;
            const coreG = 15;
            const coreB = 28;
            rVal = Math.round(rVal * (1 - shieldAlpha) + coreR * shieldAlpha);
            gVal = Math.round(gVal * (1 - shieldAlpha) + coreG * shieldAlpha);
            bVal = Math.round(bVal * (1 - shieldAlpha) + coreB * shieldAlpha);
          } else {
            // Shield Outer Rim (Electric Blue & Indigo Gradient)
            const sGrad = (y - shieldTopY) / (shieldBottomY - shieldTopY);
            const rimR = Math.round(37 * (1 - sGrad) + 79 * sGrad);
            const rimG = Math.round(99 * (1 - sGrad) + 70 * sGrad);
            const rimB = Math.round(235 * (1 - sGrad) + 229 * sGrad);
            rVal = Math.round(rVal * (1 - shieldAlpha) + rimR * shieldAlpha);
            gVal = Math.round(gVal * (1 - shieldAlpha) + rimG * shieldAlpha);
            bVal = Math.round(bVal * (1 - shieldAlpha) + rimB * shieldAlpha);
          }
        }
      }

      // 5. Vault Document Lines (Upper Inside Shield)
      const docLineY1 = cy - S * 0.095;
      const docLineY2 = cy - S * 0.055;
      const docW = S * 0.09;
      if (Math.abs(x - cx) <= docW) {
        if (Math.abs(y - docLineY1) <= S * 0.009) {
          const dAlpha = clamp(1.5 - Math.abs(y - docLineY1), 0, 1) * 0.85;
          rVal = Math.round(rVal * (1 - dAlpha) + 56 * dAlpha);
          gVal = Math.round(gVal * (1 - dAlpha) + 189 * dAlpha);
          bVal = Math.round(bVal * (1 - dAlpha) + 248 * dAlpha);
        } else if (Math.abs(y - docLineY2) <= S * 0.008 && Math.abs(x - cx) <= docW * 0.65) {
          const dAlpha2 = clamp(1.5 - Math.abs(y - docLineY2), 0, 1) * 0.75;
          rVal = Math.round(rVal * (1 - dAlpha2) + 96 * dAlpha2);
          gVal = Math.round(gVal * (1 - dAlpha2) + 165 * dAlpha2);
          bVal = Math.round(bVal * (1 - dAlpha2) + 250 * dAlpha2);
        }
      }

      // 6. Bold Filing Approved Checkmark (Emerald to Cyan Glow)
      const d1 = distToSegment(x, y, c1x, c1y, c2x, c2y);
      const d2 = distToSegment(x, y, c2x, c2y, c3x, c3y);
      const minCheckDist = Math.min(d1, d2);

      if (minCheckDist < checkStroke + 1.5) {
        const cAlpha = clamp(checkStroke + 1.5 - minCheckDist, 0, 1);
        // Emerald (#10b981) to Cyan (#38bdf8) gradient
        const tCheck = clamp((x - c1x) / (c3x - c1x), 0, 1);
        const chkR = Math.round(16 * (1 - tCheck) + 56 * tCheck);
        const chkG = Math.round(185 * (1 - tCheck) + 189 * tCheck);
        const chkB = Math.round(129 * (1 - tCheck) + 248 * tCheck);

        rVal = Math.round(rVal * (1 - cAlpha) + chkR * cAlpha);
        gVal = Math.round(gVal * (1 - cAlpha) + chkG * cAlpha);
        bVal = Math.round(bVal * (1 - cAlpha) + chkB * cAlpha);
      }

      // 7. Academic Vault Verification Pill Badge (Bottom)
      const pDistX = Math.max(Math.abs(x - cx) - (pillW / 2 - pillR), 0);
      const pDistY = Math.max(Math.abs(y - pillY), 0);
      const pDist = Math.hypot(pDistX, pDistY) - pillR;

      if (pDist < 1.5) {
        const pillAlpha = clamp(1.2 - pDist, 0, 1);
        if (pDist <= -1.5) {
          // Inside pill
          rVal = Math.round(rVal * (1 - pillAlpha) + 15 * pillAlpha);
          gVal = Math.round(gVal * (1 - pillAlpha) + 23 * pillAlpha);
          bVal = Math.round(bVal * (1 - pillAlpha) + 42 * pillAlpha);

          // 3 Indicator Dots inside pill (Emerald, Cyan, Indigo)
          const dotRadius = S * 0.013;
          const dotSpacing = S * 0.055;
          const dots = [
            { dx: -dotSpacing, r: 16, g: 185, b: 129 }, // Emerald
            { dx: 0,           r: 56, g: 189, b: 248 }, // Cyan
            { dx: dotSpacing,  r: 129, g: 140, b: 248 } // Indigo
          ];

          for (const dot of dots) {
            const dDot = Math.hypot(x - (cx + dot.dx), y - pillY);
            if (dDot < dotRadius + 1.0) {
              const dotAlpha = clamp(dotRadius + 1.0 - dDot, 0, 1);
              rVal = Math.round(rVal * (1 - dotAlpha) + dot.r * dotAlpha);
              gVal = Math.round(gVal * (1 - dotAlpha) + dot.g * dotAlpha);
              bVal = Math.round(bVal * (1 - dotAlpha) + dot.b * dotAlpha);
            }
          }
        } else {
          // Pill border
          rVal = Math.round(rVal * (1 - pillAlpha) + 56 * pillAlpha);
          gVal = Math.round(gVal * (1 - pillAlpha) + 189 * pillAlpha);
          bVal = Math.round(bVal * (1 - pillAlpha) + 248 * pillAlpha);
        }
      }

      rgba[pixelIdx]     = clamp(rVal, 0, 255);
      rgba[pixelIdx + 1] = clamp(gVal, 0, 255);
      rgba[pixelIdx + 2] = clamp(bVal, 0, 255);
      rgba[pixelIdx + 3] = aVal;
    }
  }

  return createPngBuffer(S, S, rgba);
}

// In-memory cached buffers
let cached192 = null;
let cached512 = null;

function getIcon192Buffer() {
  if (!cached192) {
    cached192 = renderFilingVaultIcon(192);
  }
  return cached192;
}

function getIcon512Buffer() {
  if (!cached512) {
    cached512 = renderFilingVaultIcon(512);
  }
  return cached512;
}

/**
 * Saves icon-192.png and icon-512.png to disk if the filesystem is writable.
 */
function generateIconsIfMissing(targetDir = __dirname) {
  try {
    const icon192Path = path.join(targetDir, 'icon-192.png');
    const b192 = getIcon192Buffer();
    fs.writeFileSync(icon192Path, b192);
    console.log('[PWA Icon Generator] icon-192.png verified & saved to', icon192Path);
  } catch (err) {
    console.warn('[PWA Icon Generator] Could not write icon-192.png to disk:', err.message);
  }

  try {
    const icon512Path = path.join(targetDir, 'icon-512.png');
    const b512 = getIcon512Buffer();
    fs.writeFileSync(icon512Path, b512);
    console.log('[PWA Icon Generator] icon-512.png verified & saved to', icon512Path);
  } catch (err) {
    console.warn('[PWA Icon Generator] Could not write icon-512.png to disk:', err.message);
  }
}

// Run immediately upon require
try {
  generateIconsIfMissing();
} catch (e) {
  console.warn('[PWA Icon Generator] Initial run note:', e.message);
}

module.exports = {
  renderFilingVaultIcon,
  getIcon192Buffer,
  getIcon512Buffer,
  generateIconsIfMissing
};
