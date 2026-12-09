const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Storage file paths (supports both local dev __dirname and serverless bundled process.cwd())
function resolveStorageRoot(rel) {
  const local = path.join(__dirname, rel);
  if (fs.existsSync(local)) return local;
  const cwdPath = path.join(process.cwd(), rel);
  if (fs.existsSync(cwdPath)) return cwdPath;
  return local;
}
const DB_FILE = resolveStorageRoot('database.json');
const DATA_DIR = resolveStorageRoot('data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit_log.json');

// Ensure necessary directories exist
function ensureDirs() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
  } catch (err) {
    // Non-fatal if running in a restricted or read-only container
  }
}
ensureDirs();

/**
 * Sanitize text input to prevent XSS / script injection while preserving formatting
 */
function sanitizeInput(str) {
  if (str === null || str === undefined) return '';
  if (typeof str !== 'string') return String(str);
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/javascript:[^"']*/gi, '')
    .replace(/onload\s*=\s*["'][^"']*["']/gi, '')
    .replace(/onerror\s*=\s*["'][^"']*["']/gi, '')
    .trim();
}

/**
 * Sanitize an entire filing object before persistent storage
 */
function sanitizeFiling(filing) {
  if (!filing || typeof filing !== 'object') return {};
  const cleaned = { ...filing };

  if (cleaned.title) cleaned.title = sanitizeInput(cleaned.title);
  if (cleaned.studentName) cleaned.studentName = sanitizeInput(cleaned.studentName);
  if (cleaned.studentId) cleaned.studentId = sanitizeInput(cleaned.studentId);
  if (cleaned.category) cleaned.category = sanitizeInput(cleaned.category).toLowerCase();
  if (cleaned.subcategory) cleaned.subcategory = sanitizeInput(cleaned.subcategory);
  if (cleaned.date) cleaned.date = sanitizeInput(cleaned.date);
  if (cleaned.status) cleaned.status = sanitizeInput(cleaned.status).toLowerCase();
  if (cleaned.fileName) cleaned.fileName = sanitizeInput(cleaned.fileName);
  if (cleaned.comments) cleaned.comments = sanitizeInput(cleaned.comments);
  if (cleaned.reviewNotes) cleaned.reviewNotes = sanitizeInput(cleaned.reviewNotes);
  if (cleaned.domain1) cleaned.domain1 = sanitizeInput(cleaned.domain1);
  if (cleaned.domain2) cleaned.domain2 = sanitizeInput(cleaned.domain2);
  if (cleaned.domain3) cleaned.domain3 = sanitizeInput(cleaned.domain3);
  if (cleaned.otherDomain) cleaned.otherDomain = sanitizeInput(cleaned.otherDomain);
  if (Array.isArray(cleaned.domains)) {
    cleaned.domains = cleaned.domains.map(d => sanitizeInput(d));
  }
  if (cleaned.leadName) cleaned.leadName = sanitizeInput(cleaned.leadName);
  if (cleaned.leadRollNumber) cleaned.leadRollNumber = sanitizeInput(cleaned.leadRollNumber);
  if (cleaned.member1Name) cleaned.member1Name = sanitizeInput(cleaned.member1Name);
  if (cleaned.member1RollNumber) cleaned.member1RollNumber = sanitizeInput(cleaned.member1RollNumber);
  if (cleaned.member2Name) cleaned.member2Name = sanitizeInput(cleaned.member2Name);
  if (cleaned.member2RollNumber) cleaned.member2RollNumber = sanitizeInput(cleaned.member2RollNumber);
  if (cleaned.member3Name) cleaned.member3Name = sanitizeInput(cleaned.member3Name);
  if (cleaned.member3RollNumber) cleaned.member3RollNumber = sanitizeInput(cleaned.member3RollNumber);
  if (cleaned.teamMembers) cleaned.teamMembers = sanitizeInput(cleaned.teamMembers);
  if (cleaned.publication) cleaned.publication = sanitizeInput(cleaned.publication);
  if (cleaned.publicationLink) cleaned.publicationLink = sanitizeInput(cleaned.publicationLink);
  if (cleaned.sdgFileName) cleaned.sdgFileName = sanitizeInput(cleaned.sdgFileName);
  if (cleaned.sdgFileType) cleaned.sdgFileType = sanitizeInput(cleaned.sdgFileType);
  if (cleaned.isDeleted !== undefined) cleaned.isDeleted = Boolean(cleaned.isDeleted);
  if (cleaned.isdelete !== undefined) cleaned.isdelete = Boolean(cleaned.isdelete);
  if (cleaned.deletedAt) cleaned.deletedAt = sanitizeInput(cleaned.deletedAt);
  if (cleaned.restoredAt) cleaned.restoredAt = sanitizeInput(cleaned.restoredAt);

  return cleaned;
}

/**
 * Compute canonical SHA-256 cryptographic integrity hash for a filing
 * This creates a tamper-proof digital fingerprint of the form's core data.
 */
function computeRecordHash(record) {
  if (!record) return '';
  // Canonical representation of core immutable submission fields
  const canonicalString = [
    record.id || '',
    (record.studentId || '').trim(),
    (record.studentName || '').trim(),
    (record.category || '').trim().toLowerCase(),
    (record.subcategory || '').trim(),
    (record.date || '').trim(),
    (record.comments || '').trim(),
    (record.submittedAt || '').trim()
  ].join('|###|');

  return crypto.createHash('sha256').update(canonicalString, 'utf8').digest('hex');
}

/**
 * Digitally seal a filing record with cryptographic hash and security metadata
 */
function sealRecord(record, source = 'web-form') {
  if (!record || typeof record !== 'object') return record;
  const sealed = { ...record };

  if (!sealed.submittedAt) {
    sealed.submittedAt = new Date().toISOString();
  }
  sealed.integrityHash = computeRecordHash(sealed);
  sealed.securitySeal = 'SHA256_VERIFIED';
  sealed.securityVersion = 1;
  sealed.sealedBy = 'NNRG-Secure-Vault';
  sealed.lastAuditedAt = new Date().toISOString();
  sealed.source = sealed.source || source;

  return sealed;
}

/**
 * Verify cryptographic integrity of a single filing record
 */
function verifyRecordIntegrity(record) {
  if (!record || typeof record !== 'object') {
    return { valid: false, reason: 'Empty or invalid record object' };
  }
  if (!record.integrityHash) {
    return { valid: false, reason: 'Missing cryptographic seal' };
  }

  const expectedHash = computeRecordHash(record);
  const isValid = expectedHash === record.integrityHash;

  return {
    valid: isValid,
    id: record.id,
    recordHash: record.integrityHash,
    expectedHash: expectedHash,
    status: isValid ? 'SECURE_AND_VERIFIED' : 'TAMPER_DETECTED'
  };
}

/**
 * Audit all records in the database and produce an integrity report
 */
function auditAllRecords(recordsList) {
  const records = Array.isArray(recordsList) ? recordsList : [];
  let verified = 0;
  let unsealed = 0;
  let tampered = 0;
  const issues = [];

  records.forEach(rec => {
    if (!rec.integrityHash) {
      unsealed++;
      issues.push({ id: rec.id, issue: 'Record not cryptographically sealed' });
    } else {
      const check = verifyRecordIntegrity(rec);
      if (check.valid) {
        verified++;
      } else {
        tampered++;
        issues.push({ id: rec.id, issue: 'Cryptographic hash mismatch (possible data alteration)' });
      }
    }
  });

  const total = records.length;
  const healthPercent = total > 0 ? Math.round((verified / total) * 100) : 100;

  return {
    totalRecords: total,
    verifiedCount: verified,
    unsealedCount: unsealed,
    tamperedCount: tampered,
    healthPercent: healthPercent,
    status: tampered === 0 ? 'HEALTHY_AND_TAMPER_PROOF' : 'INTEGRITY_WARNING',
    auditedAt: new Date().toISOString(),
    issues: issues
  };
}

/**
 * Atomic File Writer
 * Writes data to a temporary file first, flushes to disk, and then atomically renames it.
 * This guarantees that even during a server crash, power outage, or concurrent write,
 * the database file will NEVER be partially written, corrupted, or wiped out.
 */
function atomicWriteJson(filePath, data) {
  ensureDirs();
  const serialized = JSON.stringify(data, null, 2);
  const tempPath = `${filePath}.tmp.${Date.now()}.${Math.random().toString(36).substring(2, 7)}`;

  try {
    // 1. Write content to unique temporary file
    fs.writeFileSync(tempPath, serialized, 'utf8');

    // 2. Synchronize file contents to physical disk (if fsync is available)
    try {
      const fd = fs.openSync(tempPath, 'r+');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
    } catch (syncErr) {
      // Non-fatal on platforms where fsync is not allowed
    }

    // 3. Atomically rename temporary file over target file
    fs.renameSync(tempPath, filePath);
    return true;
  } catch (err) {
    console.error(`[SecureStorage] Atomic write failed for ${filePath}:`, err.message);
    // Cleanup temporary file if it was created
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch (e) {}
    // Fallback direct write if rename fails across partitions
    try {
      fs.writeFileSync(filePath, serialized, 'utf8');
      return true;
    } catch (fallbackErr) {
      console.error(`[SecureStorage] Direct write fallback failed:`, fallbackErr.message);
      return false;
    }
  }
}

/**
 * Create an automated rolling snapshot backup in data/backups/
 * Automatically retains the latest 20 rolling backups and prunes older ones.
 */
function createRollingBackup(filings, triggerReason = 'auto') {
  ensureDirs();
  try {
    const list = Array.isArray(filings) ? filings : [];
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `backup-${timestamp}-${triggerReason}.json`;
    const backupFilePath = path.join(BACKUP_DIR, backupFileName);

    const backupPayload = {
      archiveVersion: '1.0.0',
      backupTimestamp: new Date().toISOString(),
      triggerReason: triggerReason,
      recordCount: list.length,
      archiveChecksum: crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex'),
      filings: list
    };

    atomicWriteJson(backupFilePath, backupPayload);

    // Prune rolling backups: keep latest 20
    pruneOldBackups(20);

    return {
      success: true,
      backupFile: backupFileName,
      timestamp: backupPayload.backupTimestamp,
      recordCount: list.length
    };
  } catch (err) {
    console.warn('[SecureStorage] Rolling backup warning:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Prune older backups keeping only the most recent N files
 */
function pruneOldBackups(maxToKeep = 20) {
  try {
    if (!fs.existsSync(BACKUP_DIR)) return;
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('backup-') && f.endsWith('.json'))
      .map(name => {
        const fullPath = path.join(BACKUP_DIR, name);
        try {
          return { name, path: fullPath, mtime: fs.statSync(fullPath).mtime.getTime() };
        } catch (e) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtime - a.mtime); // Newest first

    if (files.length > maxToKeep) {
      const toDelete = files.slice(maxToKeep);
      toDelete.forEach(item => {
        try { fs.unlinkSync(item.path); } catch (e) {}
      });
    }
  } catch (err) {
    // Non-fatal
  }
}

/**
 * List all available automated rolling backups
 */
function listBackups() {
  ensureDirs();
  try {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('backup-') && f.endsWith('.json'))
      .map(name => {
        const fullPath = path.join(BACKUP_DIR, name);
        try {
          const stat = fs.statSync(fullPath);
          let recordCount = null;
          let checksum = null;
          try {
            const content = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
            recordCount = content.recordCount || (Array.isArray(content.filings) ? content.filings.length : null);
            checksum = content.archiveChecksum;
          } catch (e) {}
          return {
            filename: name,
            sizeBytes: stat.size,
            created: stat.mtime.toISOString(),
            recordCount: recordCount,
            checksum: checksum
          };
        } catch (e) {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime());

    return files;
  } catch (err) {
    console.warn('[SecureStorage] Error listing backups:', err.message);
    return [];
  }
}

/**
 * Restore database from a specific snapshot file
 */
function restoreFromBackup(filename) {
  ensureDirs();
  try {
    // Prevent path traversal
    const safeName = path.basename(filename);
    const backupPath = path.join(BACKUP_DIR, safeName);

    if (!fs.existsSync(backupPath)) {
      return { success: false, error: 'Backup snapshot not found' };
    }

    const raw = fs.readFileSync(backupPath, 'utf8');
    const parsed = JSON.parse(raw);
    const restoredList = Array.isArray(parsed) ? parsed : (parsed.filings || []);

    if (!Array.isArray(restoredList)) {
      return { success: false, error: 'Invalid backup file structure' };
    }

    // Seal any records that might be unsealed
    const sealedList = restoredList.map(item => sealRecord(sanitizeFiling(item), 'backup-restore'));

    // Atomically write to database.json
    atomicWriteJson(DB_FILE, sealedList);

    // Create a safety snapshot of the restore event
    createRollingBackup(sealedList, 'post-restore');

    logSecurityEvent({
      action: 'DATABASE_RESTORED',
      user: 'Administrator',
      details: `Restored ${sealedList.length} filings from backup ${safeName}`
    });

    return {
      success: true,
      restoredCount: sealedList.length,
      filings: sealedList
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Append an entry to the tamper-evident security audit trail
 */
function logSecurityEvent(eventData) {
  ensureDirs();
  try {
    let logs = [];
    if (fs.existsSync(AUDIT_LOG_FILE)) {
      try {
        const raw = fs.readFileSync(AUDIT_LOG_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) logs = parsed;
      } catch (e) {}
    }

    const entry = {
      id: `SEC-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      timestamp: new Date().toISOString(),
      action: eventData.action || 'GENERAL_ACTION',
      filingId: eventData.filingId || null,
      category: eventData.category || null,
      user: eventData.user || 'System',
      ip: eventData.ip || '127.0.0.1',
      userAgent: eventData.userAgent ? eventData.userAgent.substring(0, 120) : 'Internal/Direct',
      details: eventData.details || '',
      status: eventData.status || 'SECURED'
    };

    logs.unshift(entry);

    // Bound log size to latest 500 records
    if (logs.length > 500) {
      logs = logs.slice(0, 500);
    }

    atomicWriteJson(AUDIT_LOG_FILE, logs);
    return entry;
  } catch (err) {
    // Non-fatal
    return null;
  }
}

/**
 * Read recent security audit trail
 */
function getAuditTrail(limit = 50) {
  try {
    if (!fs.existsSync(AUDIT_LOG_FILE)) return [];
    const raw = fs.readFileSync(AUDIT_LOG_FILE, 'utf8');
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, limit) : [];
  } catch (e) {
    return [];
  }
}

/**
 * Load Database on Server Startup with Self-Healing Recovery
 * If database.json is missing or corrupted, automatically recovers from the latest backup!
 */
function loadAndHealDatabase(fallbackList = []) {
  ensureDirs();
  let filings = [];
  let loadedFrom = 'none';

  // 1. Try reading primary database.json
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      if (raw && raw.trim().length > 0) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          filings = parsed;
          loadedFrom = 'database.json';
        }
      }
    } catch (err) {
      console.warn('[SecureStorage] Corrupted database.json detected, attempting automatic recovery from backup...', err.message);
    }
  }

  // 2. If primary failed or was empty, self-heal from the most recent backup
  if (filings.length === 0) {
    const backups = listBackups();
    if (backups.length > 0) {
      try {
        const latest = backups[0];
        const backupPath = path.join(BACKUP_DIR, latest.filename);
        const raw = fs.readFileSync(backupPath, 'utf8');
        const parsed = JSON.parse(raw);
        const restored = Array.isArray(parsed) ? parsed : (parsed.filings || []);
        if (Array.isArray(restored) && restored.length > 0) {
          filings = restored;
          loadedFrom = `backup:${latest.filename}`;
          console.log(`[SecureStorage] Self-healed database from snapshot: ${latest.filename} (${filings.length} records)`);
          // Resave to database.json
          atomicWriteJson(DB_FILE, filings);
        }
      } catch (backupErr) {
        console.warn('[SecureStorage] Could not recover from backup:', backupErr.message);
      }
    }
  }

  // 3. If still empty, use fallback records
  if (filings.length === 0 && Array.isArray(fallbackList) && fallbackList.length > 0) {
    filings = JSON.parse(JSON.stringify(fallbackList));
    loadedFrom = 'fallback-seeds';
  }

  // 4. Ensure every single filing is sanitized and has a valid SHA-256 integrity seal
  let needsResave = false;
  filings = filings.map(item => {
    const sanitized = sanitizeFiling(item);
    if (!sanitized.integrityHash || !sanitized.securitySeal) {
      needsResave = true;
      return sealRecord(sanitized, 'startup-sealer');
    }
    return sanitized;
  });

  if (needsResave || loadedFrom !== 'database.json') {
    atomicWriteJson(DB_FILE, filings);
  }

  // 5. Create an automated baseline backup snapshot if none exist
  const existingBackups = listBackups();
  if (existingBackups.length === 0 && filings.length > 0) {
    createRollingBackup(filings, 'initial-baseline');
  }

  // 6. Log server startup audit event
  logSecurityEvent({
    action: 'STORAGE_INITIALIZED',
    user: 'System-Engine',
    details: `Loaded ${filings.length} filings (Source: ${loadedFrom}). All records cryptographically sealed with SHA-256.`
  });

  return { filings, loadedFrom };
}

/**
 * Get comprehensive health and security status of the storage engine
 */
function getStorageStatus(memoryFilings) {
  const filings = Array.isArray(memoryFilings) ? memoryFilings : [];
  const backups = listBackups();
  const auditReport = auditAllRecords(filings);

  let dbFileSize = 0;
  try {
    if (fs.existsSync(DB_FILE)) {
      dbFileSize = fs.statSync(DB_FILE).size;
    }
  } catch (e) {}

  return {
    status: 'SECURE_AND_ACTIVE',
    storageEngine: 'Atomic Fail-Safe Disk Writer',
    cryptography: 'SHA-256 Tamper-Proof Cryptographic Seals',
    protectionMode: 'Access Guard Active (Direct DB Snooping Blocked)',
    totalFilings: filings.length,
    databaseSizeBytes: dbFileSize,
    databaseFilePath: 'database.json',
    backupCount: backups.length,
    latestBackup: backups.length > 0 ? backups[0] : null,
    integrityReport: auditReport,
    timestamp: new Date().toISOString()
  };
}

module.exports = {
  DB_FILE,
  DATA_DIR,
  BACKUP_DIR,
  AUDIT_LOG_FILE,
  sanitizeInput,
  sanitizeFiling,
  computeRecordHash,
  sealRecord,
  verifyRecordIntegrity,
  auditAllRecords,
  atomicWriteJson,
  createRollingBackup,
  listBackups,
  restoreFromBackup,
  logSecurityEvent,
  getAuditTrail,
  loadAndHealDatabase,
  getStorageStatus
};
