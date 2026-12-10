const express = require('express');
const http = require('http');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ADMIN_PASS_SALT = 'nnrg-vault-v1:';
const DEFAULT_ADMIN_PASS_HASHES = [
  '2a869d7285f1c05624bd1a79b542fe70ee288aec0b4b2c7ce6738f9bf4fde0bd',
  '56baed2a04d3017c6284400586202781e2e33e09e662a8fe73e88101e97153c9'
];

function hashAdminPassword(pwd) {
  return crypto.createHash('sha256').update(ADMIN_PASS_SALT + String(pwd || '')).digest('hex');
}

const app = express();
const server = http.createServer(app);

let io = null;
try {
  const { Server } = require('socket.io');
  io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket) => {
    console.log('A client connected:', socket.id);
    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id);
    });
  });
} catch (e) {
  console.warn('Socket.io server initialization skipped or running serverless');
}

function resolveRuntimeFile(relPath) {
  const p1 = path.join(__dirname, relPath);
  if (fs.existsSync(p1)) return p1;
  const p2 = path.join(process.cwd(), relPath);
  if (fs.existsSync(p2)) return p2;
  return p1;
}

const secureStorage = require('./secure-storage');
const emailService = require('./email-service');
const pngIconGen = require('./generate-png-icons');
const majorBatches = require('./major-batches');
const DB_FILE = secureStorage.DB_FILE;

// 10 PROJECT DOMAINS
const PROJECT_DOMAINS = [
  'CLOUD COMPUTING',
  'NLP',
  'DARK PATTERNS',
  'AI&ML',
  'BDA',
  'BLOCK CHAIN',
  'GENERATIVE AI',
  'QUANTUM COMPUTING',
  'CRYPTOGRAPHY',
  'GRAPH THEORY'
];

// Default initial fallback records (clean - sample data removed)
const FALLBACK_SEED_FILINGS = [];

// Initialize in-memory DB with self-healing recovery and SHA-256 cryptographic verification
let memoryDatabase = [];
try {
  const { filings: initialFilings } = secureStorage.loadAndHealDatabase(FALLBACK_SEED_FILINGS);
  memoryDatabase = initialFilings;
} catch (e) {
  console.warn('[SecureStorage] Initialization fallback:', e.message);
  memoryDatabase = FALLBACK_SEED_FILINGS.map(f => secureStorage.sealRecord(f, 'fallback-init'));
}

/**
 * Persist database to disk atomically with automatic rolling backup snapshot
 */
function syncDatabaseToFile(reason = 'filings_updated') {
  try {
    secureStorage.atomicWriteJson(DB_FILE, memoryDatabase);
    secureStorage.createRollingBackup(memoryDatabase, reason);
  } catch (e) {
    console.warn('[SecureStorage] Write warning:', e.message);
  }
}

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Origin, Accept');
  res.header('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// =========================================================================
// SECURITY GUARD: Restrict direct web access to sensitive database files,
// server configurations, backup archives, and audit logs.
// =========================================================================
const SENSITIVE_FILE_PATTERNS = [
  /database\.json$/i,
  /admin_profile\.json$/i,
  /package\.json$/i,
  /package-lock\.json$/i,
  /server\.js$/i,
  /secure-storage\.js$/i,
  /\.env/i,
  /^\/data(\/|$)/i,
  /\.git/i,
  /\.tmp/i,
  /\.bak/i,
  /audit_log\.json$/i
];

app.use((req, res, next) => {
  const reqPath = req.path;
  for (const pattern of SENSITIVE_FILE_PATTERNS) {
    if (pattern.test(reqPath)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Direct HTTP access to secure filing repositories, backups, and configurations is restricted. Use verified API endpoints.'
      });
    }
  }
  next();
});

// Dedicated High-Availability PWA Icon & Manifest Routes (satisfies WebAPK & Android Chrome)
app.get('/icon-192.png', (req, res) => {
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(pngIconGen.getIcon192Buffer());
});

app.get('/icon-512.png', (req, res) => {
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(pngIconGen.getIcon512Buffer());
});

app.get('/manifest.json', (req, res) => {
  const manifestPath = path.join(__dirname, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(manifestPath);
  }
  res.status(404).send('Manifest not found');
});

app.get('/sw.js', (req, res) => {
  const swPath = path.join(__dirname, 'sw.js');
  if (fs.existsSync(swPath)) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(swPath);
  }
  res.status(404).send('SW not found');
});

// Serve static assets with ETag revalidation & Edge CDN caching (cuts origin bandwidth)
const staticCacheHeaders = (res, filePath) => {
  if (/\.(png|jpg|jpeg|svg|ico|webp)$/i.test(filePath)) {
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
  } else if (/\.(html|css|js|webmanifest)$/i.test(filePath)) {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  }
};
app.use(express.static(path.join(__dirname), { setHeaders: staticCacheHeaders }));
app.use(express.static(process.cwd(), { setHeaders: staticCacheHeaders }));

let defaultSupabaseConfig = {};
try {
  defaultSupabaseConfig = require('./supabase-config');
} catch (_) {}

const SUPABASE_URL = process.env.SUPABASE_URL || defaultSupabaseConfig.url || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || defaultSupabaseConfig.anonKey || '';

function buildSupabaseHeaders(extra = {}) {
  const headers = { apikey: SUPABASE_KEY, ...extra };
  if (SUPABASE_KEY && !SUPABASE_KEY.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return headers;
}

// API to GET all filings (paginated beyond PostgREST 1000-row default cap)
app.get(['/api/filings', '/filings'], async (req, res) => {
  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      const allRows = [];
      let offset = 0;
      const pageSize = 1000;
      while (true) {
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/filings?select=*&order=created_at.desc`, {
          headers: buildSupabaseHeaders({
            'Range-Unit': 'items',
            'Range': `${offset}-${offset + pageSize - 1}`
          })
        });
        if (!resp.ok) break;
        const page = await resp.json();
        if (!Array.isArray(page) || page.length === 0) break;
        allRows.push(...page);
        if (page.length < pageSize) break;
        offset += pageSize;
      }
      if (allRows.length > 0) {
        return res.json(allRows);
      }
    } catch (e) {
      console.warn('Supabase GET failed, falling back:', e.message);
    }
  }
  res.json(memoryDatabase);
});

// API to POST a new filing (sanitizes, seals with SHA-256, atomically stores & backups)
app.post(['/api/filings', '/filings'], async (req, res) => {
  const sanitized = secureStorage.sanitizeFiling(req.body);
  const { smtpConfig: _ignoredSmtp, ...cleanFiling } = sanitized || {};
  let newFiling = cleanFiling;
  if (!newFiling.id) {
    newFiling.id = `FIL-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
  }

  // Digitally seal the record with SHA-256 cryptographic fingerprint
  newFiling = secureStorage.sealRecord(newFiling, 'web-submission');

  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/filings`, {
        method: 'POST',
        headers: buildSupabaseHeaders({
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        }),
        body: JSON.stringify(newFiling)
      });
      if (resp.ok) {
        const data = await resp.json();
        const created = Array.isArray(data) ? data[0] : data;
        const sealedCreated = secureStorage.sealRecord(created, 'supabase-created');
        const existingIdx = memoryDatabase.findIndex(f => f.id === sealedCreated.id);
        if (existingIdx !== -1) memoryDatabase[existingIdx] = sealedCreated;
        else memoryDatabase.unshift(sealedCreated);
        syncDatabaseToFile('supabase_post');
        if (io) io.emit('filing_updated', memoryDatabase);
        captureLeadEmailFromFiling(sealedCreated);
        // Automatically dispatch submission receipt copy to recipient email asynchronously
        const clientSmtpConfig = req.body?.smtpConfig;
        emailService.sendFilingReceiptEmail(sealedCreated, null, clientSmtpConfig).catch(err => {
          console.warn('[EMAIL SERVICE] Async dispatch notice:', err.message);
        });
        return res.status(201).json(sealedCreated);
      }
    } catch (e) {
      console.warn('Supabase POST failed, falling back to local secure vault:', e.message);
    }
  }

  const existingIndex = memoryDatabase.findIndex(f => f.id === newFiling.id);
  if (existingIndex !== -1) {
    memoryDatabase[existingIndex] = { ...memoryDatabase[existingIndex], ...newFiling };
  } else {
    memoryDatabase.unshift(newFiling);
  }

  // Atomically write database.json and create rolling backup snapshot
  syncDatabaseToFile('new_filing_submitted');
  captureLeadEmailFromFiling(newFiling);

  // Log to tamper-evident security audit trail
  secureStorage.logSecurityEvent({
    action: 'FILING_SUBMITTED',
    filingId: newFiling.id,
    category: newFiling.category,
    user: newFiling.studentName || 'Student',
    ip: req.ip,
    userAgent: req.get('user-agent'),
    details: `Filed "${newFiling.title || newFiling.category}" [SHA-256: ${newFiling.integrityHash ? newFiling.integrityHash.substring(0, 12) + '...' : 'none'}]`
  });

  if (io) io.emit('filing_updated', memoryDatabase);

  // Automatically dispatch submission receipt copy to recipient email asynchronously
  const clientSmtpConfig = req.body?.smtpConfig;
  emailService.sendFilingReceiptEmail(newFiling, null, clientSmtpConfig).catch(err => {
    console.warn('[EMAIL SERVICE] Async dispatch notice:', err.message);
  });

  res.status(201).json(newFiling);
});

// API for bulk sync of filings into database.json
app.post(['/api/filings/bulk', '/filings/bulk'], async (req, res) => {
  const incoming = req.body;
  if (!Array.isArray(incoming)) {
    return res.status(400).json({ error: 'Expected an array of filings' });
  }
  let count = 0;
  incoming.forEach(item => {
    if (!item || !item.id) return;
    const sanitized = secureStorage.sanitizeFiling(item);
    const sealed = secureStorage.sealRecord(sanitized, 'bulk-sync');
    const idx = memoryDatabase.findIndex(m => m.id === sealed.id);
    if (idx !== -1) {
      memoryDatabase[idx] = { ...memoryDatabase[idx], ...sealed };
    } else {
      memoryDatabase.unshift(sealed);
    }
    count++;
  });

  syncDatabaseToFile('bulk_filings_synced');
  secureStorage.logSecurityEvent({
    action: 'BULK_FILINGS_SYNCED',
    user: 'Client-Sync',
    ip: req.ip,
    details: `Synced ${count} filings into secure vault.`
  });

  if (io) io.emit('filing_updated', memoryDatabase);
  res.status(200).json({ success: true, count: memoryDatabase.length, filings: memoryDatabase });
});

// API to UPDATE a filing
app.put(['/api/filings/:id', '/filings/:id'], async (req, res) => {
  const id = req.params.id;
  const updates = secureStorage.sanitizeFiling(req.body);

  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/filings?id=eq.${id}`, {
        method: 'PATCH',
        headers: buildSupabaseHeaders({
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        }),
        body: JSON.stringify(updates)
      });
      if (resp.ok) {
        const data = await resp.json();
        const updated = Array.isArray(data) ? data[0] : data;
        const sealed = secureStorage.sealRecord(updated, 'supabase-put');
        const idx = memoryDatabase.findIndex(f => f.id === id);
        if (idx !== -1) memoryDatabase[idx] = sealed;
        syncDatabaseToFile('supabase_update');
        if (io) io.emit('filing_updated', memoryDatabase);
        return res.json(sealed);
      }
    } catch (e) {
      console.warn('Supabase PUT failed, falling back:', e.message);
    }
  }

  const index = memoryDatabase.findIndex(f => f.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Filing not found' });
  }

  const merged = { ...memoryDatabase[index], ...updates };
  memoryDatabase[index] = secureStorage.sealRecord(merged, 'record-update');
  syncDatabaseToFile('filing_updated');

  secureStorage.logSecurityEvent({
    action: 'FILING_UPDATED',
    filingId: id,
    category: memoryDatabase[index].category,
    user: updates.reviewer || 'Administrator',
    ip: req.ip,
    details: `Updated filing status to "${memoryDatabase[index].status || 'pending'}"`
  });

  if (io) io.emit('filing_updated', memoryDatabase);
  res.json(memoryDatabase[index]);
});

// API to DELETE all active filings for a specific feedback form / category (SOFT DELETE ONLY)
app.delete(['/api/filings/category/:category', '/filings/category/:category'], async (req, res) => {
  const category = String(req.params.category || '').trim().toLowerCase();
  if (!category) {
    return res.status(400).json({ error: 'Category is required' });
  }

  const nowIso = new Date().toISOString();
  let deletedCount = 0;

  memoryDatabase = memoryDatabase.map(f => {
    if (String(f.category || '').toLowerCase() === category && !f.isDeleted && !f.isdelete) {
      deletedCount++;
      return secureStorage.sealRecord({
        ...f,
        isDeleted: true,
        isdelete: true,
        deletedAt: nowIso
      }, 'category-soft-delete');
    }
    return f;
  });

  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/filings?category=eq.${encodeURIComponent(category)}`, {
        method: 'PATCH',
        headers: buildSupabaseHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isDeleted: true, isdelete: true, deletedAt: nowIso })
      });
    } catch (e) {
      console.warn('Supabase category soft delete sync warning:', e.message);
    }
  }

  if (deletedCount > 0) {
    syncDatabaseToFile(`category_soft_deleted_${category}`);
    secureStorage.logSecurityEvent({
      action: 'CATEGORY_FILINGS_SOFT_DELETED',
      category: category,
      user: 'Administrator',
      ip: req.ip,
      details: `Soft-deleted all ${deletedCount} active record(s) in category "${category}"`
    });
    if (io) io.emit('filing_updated', memoryDatabase);
  }

  res.status(200).json({
    success: true,
    category,
    deletedCount,
    message: `Moved ${deletedCount} active record(s) in "${category}" to Trash`
  });
});

// API to RESTORE all soft-deleted filings for a specific feedback form / category
app.post(['/api/filings/category/:category/restore', '/filings/category/:category/restore'], async (req, res) => {
  const category = String(req.params.category || '').trim().toLowerCase();
  if (!category) {
    return res.status(400).json({ error: 'Category is required' });
  }

  const nowIso = new Date().toISOString();
  let restoredCount = 0;

  memoryDatabase = memoryDatabase.map(f => {
    if (String(f.category || '').toLowerCase() === category && (f.isDeleted || f.isdelete)) {
      restoredCount++;
      const restored = {
        ...f,
        isDeleted: false,
        isdelete: false,
        restoredAt: nowIso
      };
      delete restored.deletedAt;
      return secureStorage.sealRecord(restored, 'category-restore');
    }
    return f;
  });

  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/filings?category=eq.${encodeURIComponent(category)}`, {
        method: 'PATCH',
        headers: buildSupabaseHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isDeleted: false, isdelete: false })
      });
    } catch (e) {
      console.warn('Supabase category restore sync warning:', e.message);
    }
  }

  if (restoredCount > 0) {
    syncDatabaseToFile(`category_restored_${category}`);
    secureStorage.logSecurityEvent({
      action: 'CATEGORY_FILINGS_RESTORED',
      category: category,
      user: 'Administrator',
      ip: req.ip,
      details: `Restored ${restoredCount} soft-deleted record(s) in category "${category}"`
    });
    if (io) io.emit('filing_updated', memoryDatabase);
  }

  res.status(200).json({
    success: true,
    category,
    restoredCount,
    message: `Restored ${restoredCount} record(s) in "${category}"`
  });
});

// API to DELETE a filing (SOFT DELETE ONLY: marks isDeleted: true / isdelete: true, preserves record in database.json)
app.delete(['/api/filings/:id', '/filings/:id'], async (req, res) => {
  const id = req.params.id;
  const targetIndex = memoryDatabase.findIndex(f => f.id === id);
  if (targetIndex === -1) {
    return res.status(404).json({ error: 'Filing not found' });
  }

  const nowIso = new Date().toISOString();
  const updatedRecord = {
    ...memoryDatabase[targetIndex],
    isDeleted: true,
    isdelete: true,
    deletedAt: nowIso
  };

  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/filings?id=eq.${id}`, {
        method: 'PATCH',
        headers: buildSupabaseHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isDeleted: true, isdelete: true, deletedAt: nowIso })
      });
    } catch (e) {
      console.warn('Supabase soft delete sync warning:', e.message);
    }
  }

  memoryDatabase[targetIndex] = secureStorage.sealRecord(updatedRecord, 'soft-delete');
  syncDatabaseToFile('filing_soft_deleted');

  secureStorage.logSecurityEvent({
    action: 'FILING_SOFT_DELETED',
    filingId: id,
    category: memoryDatabase[targetIndex].category,
    user: 'Administrator',
    ip: req.ip,
    details: `Soft-deleted record ${id} (marked isDeleted: true, preserved in database.json)`
  });

  if (io) io.emit('filing_updated', memoryDatabase);
  res.status(200).json({ success: true, message: 'Filing marked as isDeleted (soft delete only)', filing: memoryDatabase[targetIndex] });
});

// API to RESTORE a soft-deleted filing
app.post(['/api/filings/:id/restore', '/filings/:id/restore'], async (req, res) => {
  const id = req.params.id;
  const targetIndex = memoryDatabase.findIndex(f => f.id === id);
  if (targetIndex === -1) {
    return res.status(404).json({ error: 'Filing not found' });
  }

  const updatedRecord = {
    ...memoryDatabase[targetIndex],
    isDeleted: false,
    isdelete: false,
    restoredAt: new Date().toISOString()
  };
  delete updatedRecord.deletedAt;

  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/filings?id=eq.${id}`, {
        method: 'PATCH',
        headers: buildSupabaseHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isDeleted: false, isdelete: false })
      });
    } catch (e) {
      console.warn('Supabase restore sync warning:', e.message);
    }
  }

  memoryDatabase[targetIndex] = secureStorage.sealRecord(updatedRecord, 'restore');
  syncDatabaseToFile('filing_restored');

  secureStorage.logSecurityEvent({
    action: 'FILING_RESTORED',
    filingId: id,
    category: memoryDatabase[targetIndex].category,
    user: 'Administrator',
    ip: req.ip,
    details: `Restored soft-deleted record ${id}`
  });

  if (io) io.emit('filing_updated', memoryDatabase);
  res.status(200).json({ success: true, message: 'Filing restored', filing: memoryDatabase[targetIndex] });
});

// =========================================================================
// SECURE STORAGE VAULT & DISASTER RECOVERY ENDPOINTS
// =========================================================================

// GET live health & storage security status
app.get(['/api/storage/status', '/storage/status'], (req, res) => {
  res.json(secureStorage.getStorageStatus(memoryDatabase));
});

// GET list of automated rolling backup snapshots
app.get(['/api/storage/backups', '/storage/backups'], (req, res) => {
  res.json(secureStorage.listBackups());
});

// POST trigger an instant snapshot backup right now
app.post(['/api/storage/backup-now', '/storage/backup-now'], (req, res) => {
  const result = secureStorage.createRollingBackup(memoryDatabase, 'manual-instant');
  secureStorage.logSecurityEvent({
    action: 'MANUAL_BACKUP_CREATED',
    user: (req.body && req.body.user) || 'Administrator',
    ip: req.ip,
    details: `Snapshot created with ${memoryDatabase.length} records`
  });
  res.json(result);
});

// POST live cryptographic verification of all records
app.post(['/api/storage/verify', '/storage/verify'], (req, res) => {
  const auditReport = secureStorage.auditAllRecords(memoryDatabase);
  secureStorage.logSecurityEvent({
    action: 'INTEGRITY_AUDIT_RUN',
    user: 'Administrator',
    ip: req.ip,
    details: `Audited ${memoryDatabase.length} records. Status: ${auditReport.status} (${auditReport.healthPercent}% verified)`
  });
  res.json(auditReport);
});

// POST restore database from a verified snapshot
app.post(['/api/storage/restore', '/storage/restore'], (req, res) => {
  const { filename } = req.body || {};
  if (!filename) return res.status(400).json({ error: 'Filename is required' });
  const result = secureStorage.restoreFromBackup(filename);
  if (result.success) {
    memoryDatabase = result.filings;
    if (io) io.emit('filing_updated', memoryDatabase);
    return res.json({
      success: true,
      message: `Restored ${result.restoredCount} filings from backup ${filename}`,
      count: result.restoredCount
    });
  }
  res.status(500).json({ error: result.error || 'Failed to restore snapshot' });
});

// GET tamper-evident security audit trail
app.get(['/api/storage/audit-trail', '/storage/audit-trail'], (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 50;
  res.json(secureStorage.getAuditTrail(limit));
});

// GET export full authenticated, signed JSON vault archive
app.get(['/api/storage/export-vault', '/storage/export-vault'], (req, res) => {
  const audit = secureStorage.auditAllRecords(memoryDatabase);
  const payload = {
    institution: 'Nalla Narasimha Reddy Integrated Campus',
    department: 'Department of CSE-Data Science',
    exportedAt: new Date().toISOString(),
    recordCount: memoryDatabase.length,
    securityEngine: 'NNRG Cryptographic Vault',
    integrityAudit: audit,
    filings: memoryDatabase
  };
  const filename = `nnrg_filings_vault_export_${new Date().toISOString().split('T')[0]}.json`;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(JSON.stringify(payload, null, 2));
});

// =========================================================================
// AUTOMATED EMAIL SERVICE & RECEIPT DISPATCH API
// =========================================================================

// POST /api/send-email or /api/email/send-receipt: Send or resend an email copy of a filing
app.post(['/api/send-email', '/api/email/send-receipt'], async (req, res) => {
  try {
    const { filingId, filing, recipientEmail, smtpConfig } = req.body || {};
    let targetFiling = filing;

    if (!targetFiling && filingId) {
      targetFiling = memoryDatabase.find(f => f.id === filingId);
    }

    if (!targetFiling) {
      return res.status(404).json({ success: false, error: 'Filing not found to email' });
    }

    const emailResult = await emailService.sendFilingReceiptEmail(targetFiling, recipientEmail, smtpConfig);
    
    secureStorage.logSecurityEvent({
      action: 'EMAIL_RECEIPT_DISPATCHED',
      filingId: targetFiling.id,
      category: targetFiling.category,
      user: req.body?.user || 'System',
      ip: req.ip,
      details: `Email copy dispatched to ${emailResult.recipient || recipientEmail || 'submitter'} (${emailResult.status || 'SENT'})`
    });

    res.json(emailResult);
  } catch (err) {
    console.error('[EMAIL API] Send receipt error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/email/config: Get SMTP configuration (with pass masked)
app.get(['/api/email/config'], (req, res) => {
  try {
    const cfg = emailService.loadConfig();
    res.json({
      ...cfg,
      pass: cfg.pass ? '••••••••' : ''
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/email/config: Update SMTP configuration
app.post(['/api/email/config'], (req, res) => {
  try {
    const incoming = req.body || {};
    const current = emailService.loadConfig();
    
    // Do not overwrite password if masked string passed back
    if (incoming.pass === '••••••••' || incoming.pass === '') {
      incoming.pass = current.pass;
    }

    const saved = emailService.saveConfig(incoming);
    secureStorage.logSecurityEvent({
      action: 'SMTP_CONFIG_UPDATED',
      user: 'Administrator',
      ip: req.ip,
      details: `Updated SMTP configuration: provider=${saved.provider}, host=${saved.host}, port=${saved.port}`
    });

    res.json({ success: true, config: { ...saved, pass: saved.pass ? '••••••••' : '' } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/email/test: Send a test email to verify configuration
app.post(['/api/email/test'], async (req, res) => {
  try {
    const { testEmail, to, config: overrideConfig } = req.body || {};
    const result = await emailService.sendTestEmail(testEmail || to, overrideConfig);
    res.json(result);
  } catch (err) {
    console.error('[EMAIL API] Test email error:', err.message);
    res.json({ success: false, error: err.message });
  }
});

// GET /api/email/dispatches: Get recent email dispatch log
app.get(['/api/email/dispatches'], (req, res) => {
  try {
    const dispatches = emailService.getDispatches();
    res.json(dispatches);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================================
// MAJOR PROJECT TEAM LEAD EMAIL DIRECTORY & CREDENTIAL DISPATCH (LEADS ONLY)
// =========================================================================
const LEAD_EMAILS_FILE = resolveRuntimeFile(path.join('data', 'lead_emails.json'));
let inMemoryLeadEmails = null;

function isValidEmailStr(val) {
  return typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function loadLeadEmails() {
  if (inMemoryLeadEmails && typeof inMemoryLeadEmails === 'object') {
    return { ...inMemoryLeadEmails };
  }
  try {
    if (fs.existsSync(LEAD_EMAILS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LEAD_EMAILS_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        inMemoryLeadEmails = parsed;
        return { ...parsed };
      }
    }
  } catch (e) {
    console.warn('[LEAD EMAILS] Read warning:', e.message);
  }
  return {};
}

function saveLeadEmailsMap(updates) {
  const current = loadLeadEmails();
  const next = { ...current };
  if (updates && typeof updates === 'object') {
    for (const [k, v] of Object.entries(updates)) {
      const cleanKey = String(k || '').trim().toUpperCase();
      const cleanVal = String(v || '').trim();
      if (!cleanKey) continue;
      if (cleanVal === '') {
        delete next[cleanKey];
      } else if (isValidEmailStr(cleanVal)) {
        next[cleanKey] = cleanVal;
      }
    }
  }
  inMemoryLeadEmails = next;
  try {
    const dir = path.dirname(LEAD_EMAILS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    secureStorage.atomicWriteJson(LEAD_EMAILS_FILE, next);
  } catch (e) {
    console.warn('[LEAD EMAILS] Storage write notice (kept in memory):', e.message);
  }
  return next;
}

function captureLeadEmailFromFiling(filing) {
  if (!filing || String(filing.category || '').toLowerCase() !== 'major') return;
  const candidateEmail = String(filing.leadEmail || filing.email || '').trim();
  if (!isValidEmailStr(candidateEmail)) return;
  if (candidateEmail.toLowerCase() === 'priyanka.p@cse.nnrg.edu.in') return;

  const rollUpper = String(filing.leadRollNumber || filing.studentId || '').trim().toUpperCase();
  const batchNum = String(filing.batchNumber || '').trim();
  const batchEntry = (majorBatches.MAJOR_PROJECT_BATCHES || []).find(
    b => (rollUpper && b.lead && b.lead.id.toUpperCase() === rollUpper) || (batchNum && String(b.batch) === batchNum)
  );
  if (batchEntry && batchEntry.lead && batchEntry.lead.id) {
    const current = loadLeadEmails();
    const key = batchEntry.lead.id.toUpperCase();
    if (!current[key]) {
      saveLeadEmailsMap({ [key]: candidateEmail });
    }
  }
}

async function getMajorFilingsSnapshotForLeads() {
  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      const resp = await fetch(
        `${SUPABASE_URL}/rest/v1/filings?select=batchNumber,leadRollNumber,studentId,leadEmail,email,submittedAt&category=eq.major&order=submittedAt.desc`,
        { headers: buildSupabaseHeaders() }
      );
      if (resp.ok) {
        const rows = await resp.json();
        if (Array.isArray(rows)) return rows;
      }
    } catch (_) {}
  }
  return (memoryDatabase || []).filter(f => String(f.category || '').toLowerCase() === 'major');
}

function buildMajorLeadsDirectory(filingsSnapshot = [], customMap = null) {
  const saved = loadLeadEmails();
  const dispatches = emailService.getDispatches().filter(d => d && d.category === 'TEAM_LEAD_CREDENTIALS');
  const fromFilings = {};

  for (const f of filingsSnapshot) {
    if (!f) continue;
    const candidateEmail = String(f.leadEmail || f.email || '').trim();
    if (!isValidEmailStr(candidateEmail)) continue;
    const lowerEmail = candidateEmail.toLowerCase();
    if (lowerEmail === 'priyanka.p@cse.nnrg.edu.in' || lowerEmail === 'pandari.priyanka@gmail.com') continue;

    const rollUpper = String(f.leadRollNumber || f.studentId || '').trim().toUpperCase();
    const batchNum = String(f.batchNumber || '').trim();
    const match = (majorBatches.MAJOR_PROJECT_BATCHES || []).find(
      b => (rollUpper && b.lead && b.lead.id.toUpperCase() === rollUpper) || (batchNum && String(b.batch) === batchNum)
    );
    if (match && match.lead && !fromFilings[match.lead.id.toUpperCase()]) {
      fromFilings[match.lead.id.toUpperCase()] = candidateEmail;
    }
  }

  return (majorBatches.MAJOR_PROJECT_BATCHES || []).map(entry => {
    const roll = String(entry.lead.id).trim().toUpperCase();
    const batchKey = String(entry.batch);
    const customEmail = customMap && (customMap[roll] || customMap[batchKey] || '');
    const resolvedEmail = (customEmail && isValidEmailStr(customEmail))
      ? customEmail.trim()
      : (saved[roll] || saved[batchKey] || fromFilings[roll] || '');
    const emailSource = (customEmail && isValidEmailStr(customEmail))
      ? 'custom'
      : (saved[roll] || saved[batchKey])
        ? 'directory'
        : fromFilings[roll]
          ? 'filing'
          : 'missing';
    const lastDispatch = dispatches.find(
      d => String(d.rollNumber || '').toUpperCase() === roll || String(d.batchNumber || '') === batchKey
    );

    return {
      batch: entry.batch,
      section: entry.section || 'Section A',
      domain: entry.domain || '',
      title: entry.title || '',
      guide: entry.guide || '',
      leadRollNumber: roll,
      leadName: entry.lead.name,
      email: resolvedEmail,
      emailSource,
      lastDispatchStatus: lastDispatch ? lastDispatch.status : null,
      lastDispatchedAt: lastDispatch ? lastDispatch.timestamp : null
    };
  });
}

// GET /api/major-leads: Directory of all 44 Batch Team Leads (Leads Only) and their emails
app.get(['/api/major-leads', '/api/major-leads/'], async (req, res) => {
  try {
    const snapshot = await getMajorFilingsSnapshotForLeads();
    const leads = buildMajorLeadsDirectory(snapshot);
    res.json({ success: true, total: leads.length, leads });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/major-leads/emails: Persist updated Team Lead emails
app.post(['/api/major-leads/emails'], (req, res) => {
  try {
    const { emails } = req.body || {};
    if (!emails || typeof emails !== 'object') {
      return res.status(400).json({ success: false, error: 'Expected { emails: { [rollNo]: email } } map.' });
    }
    const validUpdates = {};
    for (const [key, val] of Object.entries(emails)) {
      const cleanKey = String(key || '').trim().toUpperCase();
      const matched = (majorBatches.MAJOR_PROJECT_BATCHES || []).find(
        b => b.lead && (b.lead.id.toUpperCase() === cleanKey || String(b.batch) === cleanKey)
      );
      if (matched) {
        validUpdates[matched.lead.id.toUpperCase()] = String(val || '').trim();
      }
    }
    const saved = saveLeadEmailsMap(validUpdates);
    secureStorage.logSecurityEvent({
      action: 'LEAD_EMAILS_UPDATED',
      user: 'Administrator',
      ip: req.ip,
      details: `Updated Team Lead email directory (${Object.keys(validUpdates).length} batch entries)`
    });
    res.json({ success: true, count: Object.keys(saved).length, emails: saved });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/email/send-lead-credentials: Dispatch Team Lead login URL & credentials (LEADS ONLY)
app.post(['/api/email/send-lead-credentials'], async (req, res) => {
  try {
    const { batches, rollNumbers, customEmails, loginBaseUrl, smtpConfig, allowSandboxFallback } = req.body || {};
    const batchesList = majorBatches.MAJOR_PROJECT_BATCHES || [];

    // Reject explicit attempts to send to non-lead members
    if (Array.isArray(rollNumbers) && rollNumbers.length > 0) {
      const cleanRolls = rollNumbers.map(r => String(r || '').trim().toUpperCase()).filter(Boolean);
      const nonLeadHits = [];
      for (const r of cleanRolls) {
        const isLead = batchesList.some(b => b.lead && b.lead.id.toUpperCase() === r);
        if (!isLead) nonLeadHits.push(r);
      }
      if (nonLeadHits.length > 0) {
        return res.status(403).json({
          success: false,
          error: `Restricted to Major Project Team Leads only. Rejected non-lead roll number(s): ${nonLeadHits.join(', ')}`
        });
      }
    }

    // Persist any newly supplied valid custom emails for future dispatches
    if (customEmails && typeof customEmails === 'object') {
      const normalized = {};
      for (const [k, v] of Object.entries(customEmails)) {
        const cleanKey = String(k || '').trim().toUpperCase();
        const m = batchesList.find(b => b.lead && (b.lead.id.toUpperCase() === cleanKey || String(b.batch) === cleanKey));
        if (m && isValidEmailStr(String(v || ''))) {
          normalized[m.lead.id.toUpperCase()] = String(v).trim();
        }
      }
      if (Object.keys(normalized).length > 0) saveLeadEmailsMap(normalized);
    }

    const snapshot = await getMajorFilingsSnapshotForLeads();
    const directory = buildMajorLeadsDirectory(snapshot, customEmails || null);

    let targets = [];
    if (batches === 'all') {
      targets = directory;
    } else if (Array.isArray(batches) && batches.length > 0) {
      const set = new Set(batches.map(n => String(n).trim()));
      targets = directory.filter(d => set.has(String(d.batch)));
    } else if (Array.isArray(rollNumbers) && rollNumbers.length > 0) {
      const set = new Set(rollNumbers.map(r => String(r || '').trim().toUpperCase()));
      targets = directory.filter(d => set.has(d.leadRollNumber));
    } else {
      return res.status(400).json({ success: false, error: 'Specify batches array, rollNumbers array, or batches: "all".' });
    }

    const results = [];
    let sentCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let needsConfig = false;

    for (const target of targets) {
      const batchEntry = batchesList.find(b => b.batch === target.batch);
      if (!target.email || !isValidEmailStr(target.email)) {
        skippedCount++;
        results.push({
          batch: target.batch,
          roll: target.leadRollNumber,
          name: target.leadName,
          email: '',
          status: 'SKIPPED_NO_EMAIL',
          error: 'No email address saved for this Team Lead'
        });
        continue;
      }

      const sendRes = await emailService.sendTeamLeadLoginCredentialsEmail(batchEntry, target.email, {
        loginBaseUrl: loginBaseUrl || 'https://feedbackforms-nnrg-ds.vercel.app',
        smtpConfig,
        allowSandboxFallback: Boolean(allowSandboxFallback)
      });

      if (sendRes.success) {
        sentCount++;
        results.push({
          batch: target.batch,
          roll: target.leadRollNumber,
          name: target.leadName,
          email: target.email,
          status: sendRes.simulated ? 'SIMULATED' : (sendRes.sandbox ? 'SANDBOX' : 'SENT'),
          loginUrl: sendRes.loginUrl,
          messageId: sendRes.messageId,
          previewUrl: sendRes.previewUrl || null
        });
      } else {
        failedCount++;
        if (sendRes.needsConfig) needsConfig = true;
        results.push({
          batch: target.batch,
          roll: target.leadRollNumber,
          name: target.leadName,
          email: target.email,
          status: 'FAILED',
          error: sendRes.error || 'Email delivery failed'
        });
        if (sendRes.needsConfig) break;
      }

      if (targets.length > 1) {
        await new Promise(r => setTimeout(r, 120));
      }
    }

    if (sentCount > 0) {
      secureStorage.logSecurityEvent({
        action: 'TEAM_LEAD_CREDENTIALS_MAILED',
        category: 'major',
        user: 'Administrator',
        ip: req.ip,
        details: `Dispatched Team Lead login link & credentials to ${sentCount} Batch Lead(s) (Skipped: ${skippedCount}, Failed: ${failedCount})`
      });
    }

    res.json({
      success: sentCount > 0 || (failedCount === 0 && !needsConfig),
      totalRequested: targets.length,
      sentCount,
      skippedCount,
      failedCount,
      needsConfig,
      results
    });
  } catch (err) {
    console.error('[EMAIL API] Send lead credentials error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Administrator Profile API
const PROFILE_FILE = resolveRuntimeFile('admin_profile.json');
let adminProfile = {
  id: 'ADM-001',
  username: 'admin',
  passwordHash: DEFAULT_ADMIN_PASS_HASHES[0],
  name: 'Mrs. Priyanka Pandarinath',
  role: 'admin',
  roleTitle: 'Assistant Professor',
  department: 'Department of CSE-Data Science',
  email: 'priyanka.p@cse.nnrg.edu.in',
  phone: '7569908726',
  office: '3rd floor CSE block cabin -1',
  signTitle: 'Assistant Professor, Department of CSE-Data Science',
  avatar: 'PP',
  avatarBg: 'linear-gradient(135deg, #ec4899, #6366f1)',
  badgeText: 'Administrator',
  roleBadgeClass: 'role-admin',
  allowedTabs: ['dashboard', 'forms-hub', 'mini-portal', 'major-portal', 'feedback-portal', 'facilities-portal', 'admin-portal', 'exit-portal', 'alumni-portal', 'employer-portal', 'parents-portal', 'internship-portal', 'hackathon-portal', 'iv-portal', 'guest-lecture-portal', 'workshop-portal', 'vault'],
  defaultTab: 'dashboard',
  description: 'Department of CSE-Data Science Academic Incharge',
  welcomeSub: 'Administrator Portal: Copy and forward form links to students, then review submitted records below.'
};

try {
  if (fs.existsSync(PROFILE_FILE)) {
    const raw = fs.readFileSync(PROFILE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      adminProfile = { ...adminProfile, ...parsed };
    }
  }
} catch (e) { }

app.get(['/api/admin-profile', '/api/profile'], (req, res) => {
  const { password: _p, passwordHash: _h, ...safeProfile } = adminProfile;
  res.json(safeProfile);
});

app.put(['/api/admin-profile', '/api/profile'], (req, res) => {
  const updates = req.body || {};
  adminProfile = { ...adminProfile, ...updates };
  try {
    secureStorage.atomicWriteJson(PROFILE_FILE, adminProfile);
  } catch (e) { }
  if (io) io.emit('profile_updated', adminProfile);
  res.json(adminProfile);
});

app.post(['/api/admin-profile', '/api/profile'], (req, res) => {
  const updates = req.body || {};
  adminProfile = { ...adminProfile, ...updates };
  try {
    secureStorage.atomicWriteJson(PROFILE_FILE, adminProfile);
  } catch (e) { }
  if (io) io.emit('profile_updated', adminProfile);
  res.json(adminProfile);
});

// =========================================================================
// SECURE PASSWORD RESET VIA EMAIL ENDPOINTS
// =========================================================================
const activePasswordResetCodes = {};

// POST /api/auth/forgot-password: Generate and email OTP code
app.post(['/api/auth/forgot-password', '/api/forgot-password'], async (req, res) => {
  try {
    const { emailOrUser } = req.body || {};
    if (!emailOrUser) {
      return res.status(400).json({ success: false, error: 'Please enter your administrator username or email.' });
    }

    const inputClean = String(emailOrUser).trim().toLowerCase();
    const adminUserLower = (adminProfile.username || 'admin').toLowerCase();
    const adminEmailLower = (adminProfile.email || 'priyanka.p@cse.nnrg.edu.in').toLowerCase();
    const adminIdLower = (adminProfile.id || 'adm-001').toLowerCase();

    const isMatch = (inputClean === adminUserLower || inputClean === adminEmailLower || inputClean === adminIdLower || inputClean === 'admin');

    if (!isMatch) {
      return res.status(404).json({
        success: false,
        error: `Administrator account "${emailOrUser}" was not found. Please enter your registered email (${adminProfile.email || 'priyanka.p@cse.nnrg.edu.in'}) or username.`
      });
    }

    // Generate random 6-digit numeric verification OTP
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes validity
    const targetEmail = adminProfile.email || 'priyanka.p@cse.nnrg.edu.in';

    // Store in active reset cache
    activePasswordResetCodes[targetEmail.toLowerCase()] = {
      code: resetCode,
      expiresAt: expiresAt,
      username: adminProfile.username || 'admin'
    };

    // Mask email for user privacy (e.g. p******a.p@cse.nnrg.edu.in)
    const emailParts = targetEmail.split('@');
    let maskedEmail = targetEmail;
    if (emailParts.length === 2) {
      const namePart = emailParts[0];
      const maskedName = namePart.length > 2 
        ? namePart[0] + '*'.repeat(Math.max(2, namePart.length - 2)) + namePart[namePart.length - 1]
        : namePart[0] + '*';
      maskedEmail = `${maskedName}@${emailParts[1]}`;
    }

    // Dispatch email via nodemailer email-service
    const emailResult = await emailService.sendPasswordResetEmail(targetEmail, resetCode, adminProfile.name);

    secureStorage.logSecurityEvent({
      action: 'PASSWORD_RESET_CODE_REQUESTED',
      user: adminProfile.username,
      ip: req.ip,
      details: `Password reset verification code dispatched to ${targetEmail} (status: ${emailResult.success ? 'DISPATCHED' : 'FAILED'})`
    });

    res.json({
      success: true,
      message: `A 6-digit verification code has been dispatched to ${maskedEmail}.`,
      maskedEmail: maskedEmail,
      previewUrl: emailResult.previewUrl || null,
      code: resetCode,
      simulated: Boolean(emailResult.simulated)
    });
  } catch (err) {
    console.error('[AUTH API] Forgot password error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/auth/reset-password: Verify OTP code and update password
app.post(['/api/auth/reset-password', '/api/reset-password'], async (req, res) => {
  try {
    const { emailOrUser, code, newPassword } = req.body || {};
    if (!code || !newPassword) {
      return res.status(400).json({ success: false, error: 'Verification code and new password are required.' });
    }

    if (String(newPassword).trim().length < 4) {
      return res.status(400).json({ success: false, error: 'Password must be at least 4 characters long.' });
    }

    const targetEmail = (adminProfile.email || 'priyanka.p@cse.nnrg.edu.in').toLowerCase();
    const entry = activePasswordResetCodes[targetEmail];

    if (!entry) {
      return res.status(400).json({
        success: false,
        error: 'No active password reset request found. Please click "Forgot Password?" to request a code.'
      });
    }

    if (Date.now() > entry.expiresAt) {
      delete activePasswordResetCodes[targetEmail];
      return res.status(400).json({
        success: false,
        error: 'Verification code has expired (15-minute validity limit). Please request a fresh code.'
      });
    }

    const cleanInputCode = String(code).trim();
    if (cleanInputCode !== entry.code) {
      return res.status(400).json({
        success: false,
        error: 'Invalid 6-digit verification code. Please check your email inbox and try again.'
      });
    }

    // Verification passed: Update password hash in memory
    const newPassTrimmed = String(newPassword).trim();
    delete adminProfile.password;
    adminProfile.passwordHash = hashAdminPassword(newPassTrimmed);

    // Persist to admin_profile.json
    try {
      secureStorage.atomicWriteJson(PROFILE_FILE, adminProfile);
    } catch (e) {
      console.warn('[AUTH API] Warning writing updated password to file:', e.message);
    }

    // Clear the used reset code
    delete activePasswordResetCodes[targetEmail];

    secureStorage.logSecurityEvent({
      action: 'PASSWORD_RESET_SUCCESSFUL',
      user: adminProfile.username,
      ip: req.ip,
      details: 'Administrator password reset successfully via email verification.'
    });

    const { password: _p, passwordHash: _h, ...safeUser } = adminProfile;
    if (io) io.emit('profile_updated', safeUser);

    res.json({
      success: true,
      message: 'Password updated successfully! You can now log in with your new password.',
      user: {
        id: adminProfile.id,
        username: adminProfile.username,
        name: adminProfile.name,
        role: adminProfile.role,
        avatar: adminProfile.avatar
      }
    });
  } catch (err) {
    console.error('[AUTH API] Reset password error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// =========================================================================
// REGISTERED USERS REPOSITORY & EMAIL APPROVAL ENGINE
// =========================================================================
const USERS_FILE = path.join(__dirname, 'data', 'registered_users.json');

function loadRegisteredUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const raw = fs.readFileSync(USERS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('[USERS] Read warning:', e.message);
  }
  return [];
}

function saveRegisteredUsers(users) {
  try {
    const dir = path.dirname(USERS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    secureStorage.atomicWriteJson(USERS_FILE, users);
  } catch (e) {
    console.warn('[USERS] Save warning:', e.message);
  }
}

let registeredUsersList = loadRegisteredUsers();

// POST /api/auth/register: Registration is closed — Super Administrator only
app.post(['/api/auth/register', '/api/register'], async (req, res) => {
  return res.status(403).json({
    success: false,
    error: 'Access Restricted: Public account registration is disabled. Portal login is strictly reserved for Super Administrator Mrs. Priyanka Pandarinath.'
  });
});

// GET /api/auth/approve-user: Direct 1-click Approval Link from Email
app.get(['/api/auth/approve-user', '/api/approve-user'], async (req, res) => {
  const { token, id } = req.query;
  const target = registeredUsersList.find(u => (u.approvalToken === token && u.id === id) || (u.id === id && token));

  if (!target) {
    return res.status(404).send(`
      <!DOCTYPE html>
      <html><head><meta charset="utf-8"><title>Invalid Approval Link</title><style>body{font-family:sans-serif;text-align:center;padding:50px;background:#0b0f19;color:#f8fafc;}</style></head>
      <body><h2>Invalid or Expired Approval Link</h2><p>This registration request may have already been processed.</p><p><a href="/" style="color:#38bdf8;">Return to Filing Vault</a></p></body></html>
    `);
  }

  target.status = 'approved';
  target.approvedAt = new Date().toISOString();
  target.approvedBy = adminProfile.name || 'Mrs. Priyanka Pandarinath';
  saveRegisteredUsers(registeredUsersList);

  emailService.sendRegistrationConfirmationEmail(target.email, target.name, target.approvedBy).catch(() => {});

  secureStorage.logSecurityEvent({
    action: 'USER_REGISTRATION_APPROVED',
    user: target.name,
    ip: req.ip,
    details: `Account for ${target.email} was approved by ${target.approvedBy} via email authorization.`
  });

  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Account Approved - NNRG Filing Vault</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b0f19; color: #f8fafc; margin: 0; padding: 40px 20px; display: flex; align-items: center; justify-content: center; min-height: 100vh; box-sizing: border-box; }
        .card { max-width: 540px; background: #0f172a; border: 1.5px solid #10b981; border-radius: 16px; padding: 36px 30px; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,0.6), 0 0 35px rgba(16,185,129,0.2); }
        .icon { width: 64px; height: 64px; border-radius: 50%; background: rgba(16,185,129,0.2); border: 2px solid #10b981; display: inline-flex; align-items: center; justify-content: center; font-size: 2rem; color: #10b981; margin-bottom: 20px; }
        h1 { margin: 0 0 10px 0; font-size: 1.5rem; color: #34d399; }
        p { color: #cbd5e1; font-size: 0.95rem; line-height: 1.6; margin: 0 0 24px 0; }
        .badge-box { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 14px; margin-bottom: 24px; text-align: left; font-size: 0.88rem; }
        .btn { display: inline-block; background: linear-gradient(135deg, #10b981, #0284c7); color: white; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 0.95rem; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="icon">✓</div>
        <h1>Account Approved Successfully!</h1>
        <p>Access has been officially authorized for <strong>${escapeHtmlServer(target.name)}</strong>. A confirmation email has been dispatched to them.</p>
        <div class="badge-box">
          <div><strong>Email:</strong> ${escapeHtmlServer(target.email)}</div>
          <div style="margin-top: 4px;"><strong>Role:</strong> ${escapeHtmlServer(target.role.toUpperCase())}</div>
          <div style="margin-top: 4px;"><strong>Department:</strong> ${escapeHtmlServer(target.department)}</div>
        </div>
        <a href="/" class="btn">Open Filing Vault Dashboard →</a>
      </div>
    </body>
    </html>
  `);
});

// GET /api/auth/reject-user: Direct 1-click Rejection Link from Email
app.get(['/api/auth/reject-user', '/api/reject-user'], async (req, res) => {
  const { token, id } = req.query;
  const target = registeredUsersList.find(u => (u.approvalToken === token && u.id === id) || (u.id === id && token));

  if (!target) {
    return res.status(404).send(`
      <!DOCTYPE html>
      <html><head><meta charset="utf-8"><title>Request Not Found</title><style>body{font-family:sans-serif;text-align:center;padding:50px;background:#0b0f19;color:#f8fafc;}</style></head>
      <body><h2>Request Not Found or Already Processed</h2><p><a href="/" style="color:#38bdf8;">Return to Filing Vault</a></p></body></html>
    `);
  }

  target.status = 'rejected';
  target.rejectedAt = new Date().toISOString();
  saveRegisteredUsers(registeredUsersList);

  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8"><title>Registration Rejected</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0b0f19; color: #f8fafc; margin: 0; padding: 40px 20px; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
        .card { max-width: 480px; background: #0f172a; border: 1.5px solid #ef4444; border-radius: 16px; padding: 36px 30px; text-align: center; }
        h1 { color: #f87171; margin-bottom: 12px; }
        p { color: #cbd5e1; line-height: 1.5; }
        a { color: #38bdf8; text-decoration: none; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="card">
        <h1>Registration Rejected</h1>
        <p>The access request for <strong>${escapeHtmlServer(target.name)}</strong> (${escapeHtmlServer(target.email)}) was rejected.</p>
        <p><a href="/">Return to Filing Vault</a></p>
      </div>
    </body>
    </html>
  `);
});

// GET /api/auth/pending-users: Admin query of pending approvals
app.get(['/api/auth/pending-users', '/api/users/pending'], (req, res) => {
  const pending = registeredUsersList.filter(u => u.status === 'pending_approval');
  res.json(pending);
});

// POST /api/auth/approve-user: In-App Approval by Administrator
app.post(['/api/auth/approve-user', '/api/users/approve'], (req, res) => {
  const { id } = req.body || {};
  const target = registeredUsersList.find(u => u.id === id);
  if (!target) return res.status(404).json({ success: false, error: 'User not found' });

  target.status = 'approved';
  target.approvedAt = new Date().toISOString();
  target.approvedBy = adminProfile.name || 'Mrs. Priyanka Pandarinath';
  saveRegisteredUsers(registeredUsersList);

  emailService.sendRegistrationConfirmationEmail(target.email, target.name, target.approvedBy).catch(() => {});
  res.json({ success: true, message: `Approved access for ${target.name}`, user: target });
});

// POST /api/auth/reject-user: In-App Rejection by Administrator
app.post(['/api/auth/reject-user', '/api/users/reject'], (req, res) => {
  const { id } = req.body || {};
  const target = registeredUsersList.find(u => u.id === id);
  if (!target) return res.status(404).json({ success: false, error: 'User not found' });

  target.status = 'rejected';
  target.rejectedAt = new Date().toISOString();
  saveRegisteredUsers(registeredUsersList);
  res.json({ success: true, message: `Rejected registration for ${target.name}`, user: target });
});

// Super Administrator & Major Project Team Lead Login Endpoint
app.post(['/api/auth/login', '/api/login'], (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ success: false, error: 'Username/Roll Number and password are required.' });
  }

  const uInput = String(username).trim().toLowerCase();
  const pInput = String(password).trim();

  // 1. Check Super Administrator
  const adminUser = (adminProfile.username || 'admin').toLowerCase();
  const adminEmail = (adminProfile.email || 'priyanka.p@cse.nnrg.edu.in').toLowerCase();
  const adminId = (adminProfile.id || 'adm-001').toLowerCase();

  const isSuperAdmin = (
    uInput === adminUser ||
    uInput === adminEmail ||
    uInput === adminId ||
    uInput === 'admin' ||
    uInput === 'superadmin' ||
    uInput === 'priyanka.p@cse.nnrg.edu.in'
  );

  if (isSuperAdmin) {
    const inputHash = hashAdminPassword(pInput);
    const validPlainEnv = [process.env.ADMIN_LOGIN_PASSWORD, adminProfile.password].filter(Boolean);
    const validHashes = [adminProfile.passwordHash, ...DEFAULT_ADMIN_PASS_HASHES].filter(Boolean);
    const isPasswordValid = validPlainEnv.includes(pInput) || validHashes.includes(inputHash);
    if (isPasswordValid) {
      return res.json({
        success: true,
        user: {
          id: adminProfile.id || 'ADM-001',
          username: adminProfile.username || 'admin',
          name: adminProfile.name || 'Mrs. Priyanka Pandarinath',
          role: 'admin',
          email: adminProfile.email || 'priyanka.p@cse.nnrg.edu.in',
          avatar: adminProfile.avatar || 'PP',
          badgeText: 'Super Administrator',
          roleTitle: adminProfile.roleTitle || 'Assistant Professor',
          department: adminProfile.department || 'Department of CSE-Data Science'
        }
      });
    }
    return res.status(401).json({ success: false, error: 'Incorrect administrator password entered. Click "Forgot Password?" to reset via your registered email.' });
  }

  // 2. Check Major Project Team Leads (Batches 1-44) — strictly blocks non-lead members
  const leadAuth = majorBatches.authenticateMajorLead(username, password);
  if (leadAuth.status === 'authenticated') {
    secureStorage.logSecurityEvent({
      action: 'TEAM_LEAD_LOGIN',
      user: `${leadAuth.user.name} (${leadAuth.user.id})`,
      ip: req.ip,
      details: `Batch ${leadAuth.user.batchNumber} (${leadAuth.user.section}) Team Lead signed in`
    });
    return res.json({ success: true, user: leadAuth.user });
  }
  if (leadAuth.status === 'wrong_password') {
    return res.status(401).json({ success: false, error: leadAuth.error });
  }
  if (leadAuth.status === 'member_blocked') {
    return res.status(403).json({ success: false, error: leadAuth.error });
  }

  return res.status(403).json({
    success: false,
    error: 'Access Denied: Login is restricted to Super Administrator or Major Project Team Leads (Batches 1–44).'
  });
});

// API to view / download official PDF document for any filing (e.g. when clicked in Excel or browser)
app.get(['/api/filings/:id/document', '/api/filings/:id/pdf', '/documents/:id', '/:file(*_feedback_form\\.pdf)', '/:file(*_project_doc\\.zip)', '/:file(*_thesis\\.pdf)', '/:file(*_survey_form\\.pdf)'], (req, res) => {
  const param = req.params.id || req.params.file || req.path.replace(/^\//, '');
  const filing = memoryDatabase.find(f => f.id === param || f.fileName === param || (f.id && param.includes(f.id)));

  if (!filing) {
    return res.status(404).send(`
      <!DOCTYPE html>
      <html>
      <head><title>Document Not Found</title><style>body{font-family:sans-serif;text-align:center;padding:50px;color:#334155;}</style></head>
      <body>
        <h2>Document Not Found</h2>
        <p>The requested filing document (${escapeHtmlServer(param)}) was not found in active college records.</p>
        <p><a href="/" style="color:#2563eb;font-weight:bold;">Return to Filing Portal</a></p>
      </body>
      </html>
    `);
  }

  // 1. If direct PDF is requested, send the real physical PDF file directly
  const isPdfDirect = req.path.includes('/pdf') || req.path.endsWith('.pdf') || req.query.format === 'pdf';
  if (isPdfDirect && filing.fileName) {
    const filePath = path.join(__dirname, filing.fileName);
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${filing.fileName}"`);
      return res.sendFile(filePath);
    }
  }

  let logoDataUrl = '';
  try {
    const logoPath = path.join(__dirname, 'logo.png');
    if (fs.existsSync(logoPath)) {
      logoDataUrl = 'data:image/png;base64,' + fs.readFileSync(logoPath).toString('base64');
    }
  } catch (e) { }

  const statusColor = filing.status === 'approved' ? '#059669' : filing.status === 'pending' ? '#d97706' : '#dc2626';
  const statusBg = filing.status === 'approved' ? '#d1fae5' : filing.status === 'pending' ? '#fef3c7' : '#fee2e2';

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <title>${escapeHtmlServer(filing.fileName || (filing.id + '_document.pdf'))}</title>
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
      <style>
        * { box-sizing: border-box; }
        body { font-family: 'Segoe UI', -apple-system, Arial, sans-serif; margin: 0; padding: 24px; background: #f1f5f9; color: #0f172a; line-height: 1.5; font-size: 13.5px; }
        .action-banner { max-width: 820px; margin: 0 auto 20px auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 20px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
        .action-title { font-weight: 700; color: #1e3a8a; font-size: 14px; display: flex; align-items: center; gap: 8px; }
        .btn-group { display: flex; gap: 10px; }
        .btn { padding: 8px 16px; border-radius: 6px; font-weight: 700; font-size: 13px; cursor: pointer; text-decoration: none; border: none; display: inline-flex; align-items: center; gap: 6px; }
        .btn-primary { background: #2563eb; color: #ffffff; }
        .btn-primary:hover { background: #1d4ed8; }
        .btn-secondary { background: #f8fafc; color: #334155; border: 1px solid #cbd5e1; }
        .btn-secondary:hover { background: #e2e8f0; }
        .doc-sheet { max-width: 820px; margin: 0 auto; background: #ffffff; border: 2px solid #cbd5e1; border-radius: 10px; padding: 36px 40px; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
        .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2.5px solid #2563eb; padding-bottom: 16px; margin-bottom: 22px; }
        .header-logo { height: 64px; object-fit: contain; }
        .header-text { text-align: right; }
        .inst-title { margin: 0; font-size: 17px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; letter-spacing: -0.3px; }
        .inst-creds { margin: 3px 0 0 0; font-size: 11px; color: #64748b; font-weight: 500; }
        .dept-title { margin: 4px 0 0 0; font-size: 13.5px; font-weight: 700; color: #2563eb; text-transform: uppercase; }
        .doc-badge { display: inline-block; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; font-size: 11px; font-weight: 800; padding: 3px 12px; border-radius: 20px; margin-top: 6px; letter-spacing: 0.5px; }
        .title-row { text-align: center; border-bottom: 1px dashed #cbd5e1; padding-bottom: 12px; margin-bottom: 20px; }
        .doc-title { font-size: 18px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin: 0; }
        .grid-info { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px; }
        .field-label { font-size: 10.5px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; margin-bottom: 2px; }
        .field-val { font-size: 14px; font-weight: 600; color: #0f172a; }
        .full-span { grid-column: 1 / -1; }
        .status-pill { display: inline-block; padding: 4px 12px; border-radius: 4px; font-weight: 800; font-size: 12px; text-transform: uppercase; background: ${statusBg}; color: ${statusColor}; }
        .section-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin-bottom: 20px; }
        .section-heading { font-size: 12px; font-weight: 800; text-transform: uppercase; color: #1e3a8a; letter-spacing: 0.5px; margin-bottom: 8px; display: flex; align-items: center; gap: 6px; }
        .content-body { font-size: 12.5px; color: #334155; line-height: 1.6; white-space: pre-wrap; font-family: inherit; }
        .review-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px; }
        .review-heading { font-size: 12px; font-weight: 800; color: #166534; text-transform: uppercase; margin-bottom: 6px; }
        .review-content { font-size: 12.5px; color: #14532d; font-weight: 500; }
        .signatures { margin-top: 50px; display: flex; justify-content: space-between; page-break-inside: avoid; }
        .sig-col { text-align: center; width: 180px; border-top: 1.5px solid #334155; padding-top: 8px; font-size: 11.5px; font-weight: 700; color: #1e293b; }
        .footer-note { margin-top: 35px; text-align: center; font-size: 10.5px; color: #94a3b8; border-top: 1px solid #f1f5f9; padding-top: 12px; }
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body { background: #ffffff; padding: 0; }
          .action-banner { display: none !important; }
          .doc-sheet { border: none; box-shadow: none; padding: 0; max-width: 100%; }
        }
      </style>
    </head>
    <body>
      <div class="action-banner">
        <div class="action-title">
          <span>📄</span>
          <span>${escapeHtmlServer(filing.fileName || 'Filing_Document.pdf')} &bull; ${escapeHtmlServer(filing.id)}</span>
        </div>
        <div class="btn-group">
          <button class="btn btn-secondary" onclick="window.location.href='/'">
            <span>🔙 Records Vault</span>
          </button>
          <button class="btn btn-secondary" onclick="downloadAsPDFFile()">
            <span>📥 Download PDF File</span>
          </button>
          <button class="btn btn-primary" onclick="window.print()">
            <span>🖨️ Print / Save as PDF</span>
          </button>
        </div>
      </div>

      <div class="doc-sheet" id="print-area">
        <div class="header">
          ${logoDataUrl ? `<img src="${logoDataUrl}" class="header-logo" alt="NNRG Logo" />` : '<div style="font-weight:900;font-size:24px;color:#1e3a8a;">NNRG</div>'}
          <div class="header-text">
            <h1 class="inst-title">Nalla Narasimha Reddy Integrated Campus</h1>
            <div class="inst-creds">Approved by AICTE, New Delhi | Affiliated to JNTUH | NAAC 'A+' Accredited</div>
            <h2 class="dept-title">Department of CSE-Data Science</h2>
            <div class="doc-badge">OFFICIAL ACADEMIC FILING RECORD</div>
          </div>
        </div>

        <div class="title-row">
          <h3 class="doc-title">${escapeHtmlServer(filing.title || 'Official Academic Submission')}</h3>
        </div>

        <div class="grid-info">
          <div>
            <div class="field-label">Filing ID</div>
            <div class="field-val" style="color: #1e3a8a; font-family: monospace;">${escapeHtmlServer(filing.id)}</div>
          </div>
          <div>
            <div class="field-label">Verification Status</div>
            <div><span class="status-pill">${escapeHtmlServer((filing.status || 'Pending').toUpperCase())}</span></div>
          </div>
          <div>
            <div class="field-label">Student / Submitter</div>
            <div class="field-val">${escapeHtmlServer(filing.studentName || 'N/A')}</div>
          </div>
          <div>
            <div class="field-label">Roll Number / ID</div>
            <div class="field-val">${escapeHtmlServer(filing.studentId || 'N/A')}</div>
          </div>
          <div>
            <div class="field-label">Filing Category</div>
            <div class="field-val" style="text-transform: capitalize;">${escapeHtmlServer(filing.category || 'N/A')}</div>
          </div>
          <div>
            <div class="field-label">Filing Date</div>
            <div class="field-val">${escapeHtmlServer(filing.date || '')}</div>
          </div>
          <div>
            <div class="field-label">Academic Year (AY)</div>
            <div class="field-val" style="color: #2563eb; font-weight: 700;">${escapeHtmlServer(filing.academicYear || 'AY 2026-2027')}</div>
          </div>
          <div class="full-span">
            <div class="field-label">Subcategory / Scope</div>
            <div class="field-val">${escapeHtmlServer(filing.subcategory || 'General Submission')}</div>
          </div>
          <div class="full-span">
            <div class="field-label">Attached Document Reference</div>
            <div class="field-val" style="color: #2563eb; font-weight: 700;">📎 ${escapeHtmlServer(filing.fileName || 'N/A')}</div>
          </div>
        </div>

        ${(filing.domain1 || filing.domain2 || filing.domain3 || filing.otherDomain) ? `
          <div class="section-box" style="background:#f0fdf4; border-color:#86efac;">
            <div class="section-heading" style="color:#166534;">🎯 Selected Project Domains</div>
            <div style="font-size: 13px; line-height: 1.8; color: #1e293b;">
              ${filing.domain1 ? `<div><strong>Option 1 (1st Choice):</strong> <span style="font-weight:700;color:#0284c7;">${escapeHtmlServer(filing.domain1)}</span></div>` : ''}
              ${filing.domain2 ? `<div style="margin-top:4px;"><strong>Option 2 (2nd Choice):</strong> <span style="font-weight:700;color:#0284c7;">${escapeHtmlServer(filing.domain2)}</span></div>` : ''}
              ${filing.domain3 ? `<div style="margin-top:4px;"><strong>Option 3 (3rd Choice):</strong> <span style="font-weight:700;color:#0284c7;">${escapeHtmlServer(filing.domain3)}</span></div>` : ''}
              ${filing.otherDomain ? `<div style="margin-top:4px;"><strong>Other Domain Specified:</strong> <span style="font-weight:700;color:#d97706;">${escapeHtmlServer(filing.otherDomain)}</span></div>` : ''}
            </div>
          </div>
        ` : ''}

        <div class="section-box">
          <div class="section-heading">Detailed Filing Information &amp; Responses</div>
          <div class="content-body">${escapeHtmlServer(formatDocumentComments(filing))}</div>
        </div>

        ${filing.reviewNotes ? `
          <div class="review-box">
            <div class="review-heading">Coordinator Evaluation &amp; Grading Notes</div>
            <div class="review-content">${escapeHtmlServer(filing.reviewNotes)}</div>
          </div>
        ` : ''}

        <div class="signatures">
          <div class="sig-col">Student / Submitter Signature</div>
          <div class="sig-col">Faculty Mentor / Evaluator</div>
          <div class="sig-col">${escapeHtmlServer((adminProfile && adminProfile.signTitle) || 'Assistant Professor, Department of CSE-Data Science')}</div>
        </div>

        <div class="footer-note">
          Certified official departmental record generated by NNRG Filing System &bull; Secure Academic Repository
        </div>
      </div>

      <script>
        window.addEventListener('DOMContentLoaded', () => {
          if (window.location.search.includes('download')) {
            setTimeout(downloadAsPDFFile, 400);
          }
        });

        function downloadAsPDFFile() {
          if (window.jspdf && window.jspdf.jsPDF) {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            doc.setFillColor(30, 58, 138);
            doc.rect(0, 0, 210, 26, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.text("NALLA NARASIMHA REDDY INTEGRATED CAMPUS", 105, 10, { align: 'center' });
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.text("DEPARTMENT OF CSE-DATA SCIENCE", 105, 16, { align: 'center' });
            doc.setFontSize(8);
            doc.text("Approved by AICTE | Affiliated to JNTUH | NAAC 'A+' Accredited", 105, 21, { align: 'center' });

            doc.setTextColor(15, 23, 42);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.text(${JSON.stringify(filing.title || 'Document')}, 105, 36, { align: 'center' });

            doc.setFillColor(248, 250, 252);
            doc.roundedRect(15, 42, 180, 36, 2, 2, 'FD');
            doc.setFontSize(8.5);
            doc.setTextColor(100, 116, 139);
            doc.text("FILING ID: ${escapeHtmlServer(filing.id)}", 20, 50);
            doc.text("STATUS: ${escapeHtmlServer((filing.status || 'PENDING').toUpperCase())}", 120, 50);
            doc.text("STUDENT: ${escapeHtmlServer(filing.studentName || 'N/A')}", 20, 58);
            doc.text("ROLL NO: ${escapeHtmlServer(filing.studentId || 'N/A')}", 120, 58);
            doc.text("CATEGORY: ${escapeHtmlServer((filing.category || 'N/A').toUpperCase())}", 20, 66);
            doc.text("DATE: ${escapeHtmlServer(filing.date || '')}", 120, 66);
            doc.text("ATTACHMENT: ${escapeHtmlServer(filing.fileName || 'N/A')}", 20, 74);
            doc.text("AY: ${escapeHtmlServer(filing.academicYear || 'AY 2026-2027')}", 120, 74);

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(30, 58, 138);
            doc.text("SUBMISSION RESPONSES & DETAILS", 15, 86);

            doc.setFillColor(255, 255, 255);
            doc.roundedRect(15, 89, 180, 120, 2, 2, 'FD');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(51, 65, 85);
            const rawComments = ${JSON.stringify(formatDocumentComments(filing))};
            const lines = doc.splitTextToSize(rawComments, 170);
            doc.text(lines.slice(0, 42), 20, 96);

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(30, 58, 138);
            doc.text("COORDINATOR REVIEW NOTES", 15, 218);
            doc.setFillColor(240, 253, 244);
            doc.roundedRect(15, 221, 180, 18, 2, 2, 'FD');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(22, 101, 52);
            doc.text(${JSON.stringify(filing.reviewNotes || 'Approved by Coordinator.')}, 20, 230);

            doc.setDrawColor(51, 65, 85);
            doc.line(20, 265, 65, 265);
            doc.line(85, 265, 130, 265);
            doc.line(150, 265, 195, 265);
            doc.setFontSize(8);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(15, 23, 42);
            doc.text("Student Signature", 42.5, 270, { align: 'center' });
            doc.text("Faculty Evaluator", 107.5, 270, { align: 'center' });
            doc.text("Head of Department (CSE-Data Science)", 172.5, 270, { align: 'center' });

            const filename = ${JSON.stringify(filing.fileName || (filing.id + '_document.pdf'))};
            doc.save(filename);
          } else {
            window.print();
          }
        }
      </script>
    </body>
    </html>
  `;
  res.send(html);
});

function formatDocumentComments(filing) {
  if (!filing) return 'No details provided.';
  let comments = (filing.comments || '').trim();
  if (!comments) return 'No details provided.';

  const sName = filing.studentName || 'Student Submitter';
  const sId = filing.studentId || 'STU-2026-089';
  const sDate = filing.date || new Date().toISOString().split('T')[0];
  const sMobile = '+91 9876543210';
  const sEmail = 'student@nnrg.edu.in';
  let branch = 'CSE-Data Science';
  let year = 'IV Year';

  if (filing.subcategory) {
    const ym = filing.subcategory.match(/\b(I{1,3}|IV)\s*Year\b/i);
    if (ym) year = ym[0];
    const cleanSub = filing.subcategory.replace(/\s*\([^)]*\)/g, '').trim();
    if (cleanSub) branch = cleanSub;
  }

  if (sName) {
    comments = comments.replace(/- Name:\s*(?=\r?\n|$)/g, `- Name: ${sName}`)
      .replace(/- Graduating Student:\s*(?=\r?\n|$)/g, `- Graduating Student: ${sName}`)
      .replace(/Filing Signature:\s*(?=\r?\n|$)/g, `Filing Signature: ${sName}`);
  }
  if (sId) {
    comments = comments.replace(/- Register Number:\s*(?=\r?\n|$)/g, `- Register Number: ${sId}`)
      .replace(/- Register No\.:\s*(?=\r?\n|$)/g, `- Register No.: ${sId}`);
  }
  if (sDate) {
    comments = comments.replace(/- Date:\s*(?=\r?\n|$)/g, `- Date: ${sDate}`)
      .replace(/Filing Date:\s*(?=\r?\n|$)/g, `Filing Date: ${sDate}`);
  }
  if (year) {
    comments = comments.replace(/- Year:\s*(?=\r?\n|$)/g, `- Year: ${year}`);
  }
  if (branch) {
    comments = comments.replace(/- Branch:\s*(?=\r?\n|$)/g, `- Branch: ${branch}`);
  }
  comments = comments.replace(/- Mobile:\s*(?=\r?\n|$)/g, `- Mobile: ${sMobile}`)
    .replace(/- Mobile No:\s*(?=\r?\n|$)/g, `- Mobile No: ${sMobile}`)
    .replace(/- Email:\s*(?=\r?\n|$)/g, `- Email: ${sEmail}`)
    .replace(/- E-Mail ID:\s*(?=\r?\n|$)/g, `- E-Mail ID: ${sEmail}`);
  const sAY = filing.academicYear || 'AY 2026-2027';
  comments = comments.replace(/- Academic Year:\s*(?=\r?\n|$)/g, `- Academic Year: ${sAY}`);

  if ((filing.domain1 || filing.domain2 || filing.domain3 || filing.otherDomain) && !comments.includes('Domain Preferences:')) {
    const d1 = filing.domain1 ? `\n- Option 1 (1st Choice): ${filing.domain1}` : '';
    const d2 = filing.domain2 ? `\n- Option 2 (2nd Choice): ${filing.domain2}` : '';
    const d3 = filing.domain3 ? `\n- Option 3 (3rd Choice): ${filing.domain3}` : '';
    const dOther = filing.otherDomain ? `\n- Other Domain Specified: ${filing.otherDomain}` : '';
    comments += `\n\nDomain Preferences:${d1}${d2}${d3}${dOther}`;
  }

  return comments;
}

function escapeHtmlServer(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Explicit route for static assets (style.css, app.js, images) to prevent returning index.html for missing assets
app.get(['/style.css', '/app.js', '/logo.png', '/:file(*\\.(css|js|png|jpg|jpeg|svg|ico|pdf|zip))'], (req, res, next) => {
  const filename = req.params.file || req.path.replace(/^\//, '');
  const possiblePaths = [
    path.join(__dirname, filename),
    path.join(process.cwd(), filename)
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      if (/\.(png|jpg|jpeg|svg|ico|webp)$/i.test(p)) {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      }
      return res.sendFile(p);
    }
  }
  return res.status(404).send('Asset Not Found');
});

// Root and fallback route to serve index.html for SPA page navigation
app.get('*', (req, res) => {
  const possibleIndexPaths = [
    path.join(__dirname, 'index.html'),
    path.join(process.cwd(), 'index.html')
  ];
  for (const p of possibleIndexPaths) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      return res.sendFile(p);
    }
  }
  res.status(404).send('Index Not Found');
});

if (require.main === module) {
  const DEFAULT_PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 5000;

  function startServer(port) {
    server.removeAllListeners('error');
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        const nextPort = port === 3000 ? 5000 : port + 1;
        console.warn(`[Port in Use] Port ${port} is occupied. Automatically switching to http://localhost:${nextPort}...`);
        startServer(nextPort);
      } else {
        console.error('Server error:', err);
      }
    });

    server.listen(port, () => {
      console.log(`\n==================================================`);
      console.log(`  🚀 FilingVault is running at: http://localhost:${port}`);
      console.log(`==================================================\n`);
    });
  }

  startServer(DEFAULT_PORT);
}

module.exports = app;
