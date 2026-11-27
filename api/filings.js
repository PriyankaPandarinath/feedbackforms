const fs = require('fs');
const path = require('path');

// Initial in-memory database (clean - sample data removed)
let memoryDatabase = [];

const secureStorage = require('../secure-storage');
const DB_FILE = secureStorage.DB_FILE;
try {
  const { filings: loaded } = secureStorage.loadAndHealDatabase(memoryDatabase);
  memoryDatabase = loaded;
} catch (e) {
  memoryDatabase = memoryDatabase.map(f => secureStorage.sealRecord(f, 'serverless-init'));
}

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, apikey');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // If Supabase environment variables are configured on Vercel
  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      const headers = {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json'
      };

      if (req.method === 'GET') {
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/filings?select=*&order=created_at.desc`, { headers });
        if (resp.ok) {
          const data = await resp.json();
          return res.status(200).json(data);
        }
      }

      if (req.method === 'POST') {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
        if (!body.id) {
          body.id = `FIL-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
        }
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/filings`, {
          method: 'POST',
          headers: { ...headers, 'Prefer': 'return=representation' },
          body: JSON.stringify(body)
        });
        if (resp.ok) {
          const data = await resp.json();
          return res.status(201).json(Array.isArray(data) ? data[0] : data);
        }
      }

      if (req.method === 'PUT') {
        const { id, ...updates } = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
        const targetId = id || req.query.id;
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/filings?id=eq.${targetId}`, {
          method: 'PATCH',
          headers: { ...headers, 'Prefer': 'return=representation' },
          body: JSON.stringify(updates)
        });
        if (resp.ok) {
          const data = await resp.json();
          return res.status(200).json(Array.isArray(data) ? data[0] : data);
        }
      }

      if (req.method === 'DELETE') {
        const targetId = req.query.id;
        const nowIso = new Date().toISOString();
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/filings?id=eq.${targetId}`, {
          method: 'PATCH',
          headers: { ...headers, 'Prefer': 'return=representation' },
          body: JSON.stringify({ isDeleted: true, isdelete: true, deletedAt: nowIso })
        });
        if (resp.ok) {
          const data = await resp.json();
          return res.status(200).json(Array.isArray(data) ? data[0] : data);
        }
      }
    } catch (e) {
      console.warn('Supabase proxy warning in api/filings.js, falling back to memory DB:', e.message);
    }
  }

  // Local / Standalone Fallback
  if (req.method === 'GET') {
    return res.status(200).json(memoryDatabase);
  }

  if (req.method === 'POST') {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});

    // Support restore action
    if (req.query.action === 'restore' || req.query.restore === 'true' || (body && body.action === 'restore')) {
      const targetId = req.query.id || (body && body.id);
      const targetIndex = memoryDatabase.findIndex(f => f.id === targetId);
      if (targetIndex !== -1) {
        memoryDatabase[targetIndex].isDeleted = false;
        memoryDatabase[targetIndex].isdelete = false;
        memoryDatabase[targetIndex].restoredAt = new Date().toISOString();
        delete memoryDatabase[targetIndex].deletedAt;
        memoryDatabase[targetIndex] = secureStorage.sealRecord(memoryDatabase[targetIndex], 'serverless-restore');
        try {
          secureStorage.atomicWriteJson(DB_FILE, memoryDatabase);
          secureStorage.createRollingBackup(memoryDatabase, 'filing_restore');
        } catch (e) {}
        return res.status(200).json({ success: true, message: 'Filing restored', filing: memoryDatabase[targetIndex] });
      }
      return res.status(404).json({ error: 'Filing not found' });
    }
    
    // Support bulk sync
    if (Array.isArray(body)) {
      body.forEach(item => {
        if (!item || !item.id) return;
        const sanitized = secureStorage.sanitizeFiling(item);
        const sealed = secureStorage.sealRecord(sanitized, 'serverless-bulk');
        const idx = memoryDatabase.findIndex(m => m.id === sealed.id);
        if (idx !== -1) {
          memoryDatabase[idx] = { ...memoryDatabase[idx], ...sealed };
        } else {
          memoryDatabase.unshift(sealed);
        }
      });
      try {
        secureStorage.atomicWriteJson(DB_FILE, memoryDatabase);
        secureStorage.createRollingBackup(memoryDatabase, 'bulk_sync');
      } catch (e) {}
      return res.status(200).json({ success: true, count: memoryDatabase.length, filings: memoryDatabase });
    }

    let newFiling = secureStorage.sanitizeFiling(body);
    if (!newFiling.id) {
      newFiling.id = `FIL-0${memoryDatabase.length + 1}`;
    }
    newFiling = secureStorage.sealRecord(newFiling, 'serverless-post');
    const existingIndex = memoryDatabase.findIndex(f => f.id === newFiling.id);
    if (existingIndex !== -1) {
      memoryDatabase[existingIndex] = { ...memoryDatabase[existingIndex], ...newFiling };
    } else {
      memoryDatabase.unshift(newFiling);
    }
    try {
      secureStorage.atomicWriteJson(DB_FILE, memoryDatabase);
      secureStorage.createRollingBackup(memoryDatabase, 'new_filing');
    } catch (e) {}
    secureStorage.logSecurityEvent({
      action: 'FILING_SUBMITTED',
      filingId: newFiling.id,
      category: newFiling.category,
      user: newFiling.studentName || 'Student',
      details: `Filed "${newFiling.title || newFiling.category}" [SHA-256 seal created]`
    });
    return res.status(201).json(newFiling);
  }

  if (req.method === 'PUT') {
    const { id, ...updates } = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const targetId = id || req.query.id;
    const index = memoryDatabase.findIndex(f => f.id === targetId);
    if (index !== -1) {
      const sanitized = secureStorage.sanitizeFiling(updates);
      const merged = { ...memoryDatabase[index], ...sanitized };
      memoryDatabase[index] = secureStorage.sealRecord(merged, 'serverless-update');
      try {
        secureStorage.atomicWriteJson(DB_FILE, memoryDatabase);
        secureStorage.createRollingBackup(memoryDatabase, 'filing_update');
      } catch (e) {}
      return res.status(200).json(memoryDatabase[index]);
    }
    return res.status(404).json({ error: 'Filing not found' });
  }

  if (req.method === 'DELETE') {
    const targetId = req.query.id;
    const targetIndex = memoryDatabase.findIndex(f => f.id === targetId);
    if (targetIndex !== -1) {
      const nowIso = new Date().toISOString();
      memoryDatabase[targetIndex].isDeleted = true;
      memoryDatabase[targetIndex].isdelete = true;
      memoryDatabase[targetIndex].deletedAt = nowIso;
      memoryDatabase[targetIndex] = secureStorage.sealRecord(memoryDatabase[targetIndex], 'serverless-soft-delete');
      try {
        secureStorage.atomicWriteJson(DB_FILE, memoryDatabase);
        secureStorage.createRollingBackup(memoryDatabase, 'filing_soft_delete');
      } catch (e) {}
      secureStorage.logSecurityEvent({
        action: 'FILING_SOFT_DELETED',
        filingId: targetId,
        category: memoryDatabase[targetIndex].category,
        details: `Soft-deleted record ${targetId} (marked isDeleted: true)`
      });
      return res.status(200).json({ success: true, message: 'Filing marked as isDeleted (soft delete only)', filing: memoryDatabase[targetIndex] });
    }
    return res.status(404).json({ error: 'Filing not found' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
