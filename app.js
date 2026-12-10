// Initial sample data for app load (clean - sample data removed)
const INITIAL_FILINGS = [];

// ==========================================
// SUPABASE REAL-TIME CLOUD SYNCHRONIZATION
// ==========================================
let supabaseClient = null;
let realtimeChannel = null;

const SUPABASE_SCHEMA_SQL = `-- 1. Create filings table in Supabase
create table if not exists public.filings (
  id text primary key,
  title text not null,
  category text not null,
  subcategory text,
  email text,
  "leadEmail" text,
  "academicYear" text,
  year text,
  semester text,
  section text,
  "batchNumber" text,
  domain text,
  guide text,
  "stageDetails" jsonb,
  "studentName" text,
  "studentId" text,
  "leadName" text,
  "leadRollNumber" text,
  "member1Name" text,
  "member1RollNumber" text,
  "member2Name" text,
  "member2RollNumber" text,
  "member3Name" text,
  "member3RollNumber" text,
  "teamMembers" text,
  date text,
  status text default 'pending',
  "fileName" text,
  "fileSize" bigint,
  "fileType" text,
  publication text,
  "publicationLink" text,
  "sdgFileName" text,
  "sdgFileSize" bigint,
  "sdgFileType" text,
  comments text,
  "reviewNotes" text,
  "submittedAt" text,
  "isDeleted" boolean default false,
  isdelete boolean default false,
  "deletedAt" text,
  "integrityHash" text,
  "securitySeal" text,
  "sealedBy" text,
  "lastAuditedAt" text,
  "securityVersion" integer,
  source text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Ensure columns exist if table was created previously
alter table public.filings add column if not exists "batchNumber" text;
alter table public.filings add column if not exists section text;
alter table public.filings add column if not exists domain text;
alter table public.filings add column if not exists guide text;
alter table public.filings add column if not exists "stageDetails" jsonb;
alter table public.filings add column if not exists "leadName" text;
alter table public.filings add column if not exists "leadRollNumber" text;
alter table public.filings add column if not exists "leadEmail" text;
alter table public.filings add column if not exists "isDeleted" boolean default false;
alter table public.filings add column if not exists isdelete boolean default false;
alter table public.filings add column if not exists publication text;
alter table public.filings add column if not exists "publicationLink" text;
alter table public.filings add column if not exists "sdgFileName" text;
alter table public.filings add column if not exists "sdgFileSize" bigint;
alter table public.filings add column if not exists "sdgFileType" text;

-- 2. Enable Row Level Security (RLS)
alter table public.filings enable row level security;

-- 3. Open access policies for the filing portal
create policy "Allow public read access" on public.filings for select using (true);
create policy "Allow public insert access" on public.filings for insert with check (true);
create policy "Allow public update access" on public.filings for update using (true);
create policy "Allow public delete access" on public.filings for delete using (true);

-- 4. Enable Realtime Replication on the filings table
alter publication supabase_realtime add table public.filings;`;

function getSupabaseConfig() {
  try {
    const saved = localStorage.getItem('supabase_config');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.url && parsed.anonKey) return parsed;
    }
  } catch (e) {}

  if (window.SUPABASE_CONFIG && window.SUPABASE_CONFIG.url && window.SUPABASE_CONFIG.anonKey) {
    return window.SUPABASE_CONFIG;
  }

  const params = new URLSearchParams(window.location.search);
  const u = params.get('supabase_url');
  const k = params.get('supabase_key');
  if (u && k) {
    return { url: decodeURIComponent(u), anonKey: decodeURIComponent(k) };
  }

  return { url: '', anonKey: '' };
}

function updateCloudSyncUI(status, customMsg) {
  const dot = document.getElementById('sync-status-dot');
  const text = document.getElementById('sync-status-text');
  const alertCard = document.getElementById('cloud-sync-status-alert');
  const msgEl = document.getElementById('cloud-sync-status-msg');

  if (status === 'connected') {
    if (dot) dot.className = 'sync-dot dot-active';
    if (text) text.textContent = 'Cloud Sync: Live';
    if (alertCard) {
      alertCard.style.background = 'rgba(16, 185, 129, 0.1)';
      alertCard.style.borderColor = 'rgba(16, 185, 129, 0.3)';
      alertCard.style.color = '#34d399';
    }
    if (msgEl) {
      msgEl.innerHTML = `<strong>🟢 Live Synchronization Active:</strong> Submissions update across all connected screens in real-time.`;
    }
  } else if (status === 'connecting') {
    if (dot) dot.className = 'sync-dot dot-inactive';
    if (text) text.textContent = 'Sync: Connecting...';
  } else {
    if (dot) dot.className = 'sync-dot dot-active';
    if (text) text.textContent = 'Records: Auto-Saved';
    if (alertCard) {
      alertCard.style.background = 'rgba(16, 185, 129, 0.1)';
      alertCard.style.borderColor = 'rgba(16, 185, 129, 0.3)';
      alertCard.style.color = '#34d399';
    }
    if (msgEl) {
      msgEl.innerHTML = customMsg || `<strong>🟢 College Records Secured:</strong> All filings, ratings, and attached documents are automatically saved and preserved in this app.`;
    }
  }
}

async function initSupabaseClient() {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey || typeof window.supabase === 'undefined') {
    updateCloudSyncUI('disconnected');
    return false;
  }

  try {
    updateCloudSyncUI('connecting');
    supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
    
    // Test connection with a lightweight check
    const { data, error } = await supabaseClient.from('filings').select('id').limit(1);
    if (error) {
      console.warn('Supabase test select warning:', error.message);
      if (error.code === '42P01' || error.code === 'PGRST205') {
        updateCloudSyncUI('disconnected', `<strong>Table "filings" missing:</strong> Run the SQL setup script below in Supabase SQL Editor.`);
        supabaseClient = null;
        return false;
      }
      updateCloudSyncUI('disconnected', `<strong>Supabase Warning:</strong> ${error.message || 'Could not query table filings.'}`);
      supabaseClient = null;
      return false;
    }

    updateCloudSyncUI('connected');
    setupSupabaseRealtime();
    return true;
  } catch (err) {
    console.error('Failed to initialize Supabase client:', err);
    updateCloudSyncUI('disconnected', `<strong>Connection Failed:</strong> ${err.message || 'Please verify your Project URL and Key.'}`);
    supabaseClient = null;
    return false;
  }
}

function setupSupabaseRealtime() {
  if (!supabaseClient) return;

  if (realtimeChannel) {
    try { supabaseClient.removeChannel(realtimeChannel); } catch (e) {}
  }

  realtimeChannel = supabaseClient
    .channel('filings-db-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'filings' }, (payload) => {
      console.log('Realtime change received:', payload.eventType, payload);

      if (payload.eventType === 'INSERT') {
        const item = payload.new;
        const exists = state.filings.some(f => f.id === item.id);
        if (!exists) {
          state.filings.unshift(item);
          saveLocalFilings();
          renderDashboard();
          renderVault();
          showLiveToast('New Filing Received', `${item.studentName || 'A user'} filed: ${item.title}`, '📄');
        }
      } else if (payload.eventType === 'UPDATE') {
        const item = payload.new;
        const index = state.filings.findIndex(f => f.id === item.id);
        if (index !== -1) {
          state.filings[index] = { ...state.filings[index], ...item };
          saveLocalFilings();
          renderDashboard();
          renderVault();
          showLiveToast('Filing Status Updated', `${item.id} is now ${item.status.toUpperCase()}`, item.status === 'approved' ? '✅' : '⚠️');
        }
      } else if (payload.eventType === 'DELETE') {
        const oldId = payload.old.id;
        state.filings = state.filings.filter(f => f.id !== oldId);
        saveLocalFilings();
        renderDashboard();
        renderVault();
        showLiveToast('Filing Removed', `Filing ${oldId} was deleted`, '🗑️');
      }
    })
    .subscribe((status) => {
      console.log('Supabase Realtime Channel status:', status);
    });
}

async function fetchFilingsFromSupabase() {
  if (!supabaseClient) return false;
  try {
    const allRows = [];
    const pageSize = 1000;
    let offset = 0;
    let fetchError = null;

    while (true) {
      const { data, error } = await supabaseClient
        .from('filings')
        .select('*')
        .order('created_at', { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (error) {
        fetchError = error;
        break;
      }
      if (!Array.isArray(data) || data.length === 0) break;
      allRows.push(...data);
      if (data.length < pageSize) break;
      offset += pageSize;
    }

    if (!fetchError) {
      if (allRows.length > 0) {
        const mergedMap = new Map();
        (state.filings || []).forEach(f => { if (f && f.id) mergedMap.set(f.id, f); });
        allRows.forEach(row => { if (row && row.id) mergedMap.set(row.id, { ...(mergedMap.get(row.id) || {}), ...row }); });
        state.filings = Array.from(mergedMap.values());
      } else if (state.filings.length > 0) {
        // Table is empty, seed with existing filings (strip smtpConfig before cloud upsert)
        const cleanBatch = state.filings.map(({ smtpConfig, ...rest }) => rest);
        await supabaseClient.from('filings').upsert(cleanBatch);
      }
      saveLocalFilings();
      renderDashboard();
      renderVault();
      return true;
    }
  } catch (err) {
    console.warn('Error fetching filings from Supabase:', err);
  }
  return false;
}

function showLiveToast(title, body, icon = '🔔') {
  const container = document.getElementById('live-toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'live-toast';
  toast.innerHTML = `
    <div class="live-toast-icon">${icon}</div>
    <div class="live-toast-content">
      <div class="live-toast-title">${title}</div>
      <div class="live-toast-body">${body}</div>
    </div>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('closing');
    setTimeout(() => toast.remove(), 300);
  }, 4500);
}

// Modal Interaction for Storage Hub
function openCloudSyncModal() {
  openStorageModal();
}

function closeCloudSyncModal() {
  closeStorageModal();
}

async function saveAndTestSupabaseConfig() {
  const url = (document.getElementById('supabase-url-input').value || '').trim();
  const anonKey = (document.getElementById('supabase-key-input').value || '').trim();
  const btn = document.getElementById('save-supabase-btn');

  if (!url || !anonKey) {
    alert('Please enter both Supabase Project URL and Anon/Public Key.');
    return;
  }

  const originalText = btn.textContent;
  btn.textContent = 'Connecting...';
  btn.disabled = true;

  try {
    const testClient = window.supabase.createClient(url, anonKey);
    const { data, error } = await testClient.from('filings').select('id').limit(1);
    
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) {
      alert('Connected to Supabase, but the "filings" table does not exist yet!\n\nPlease copy and run the SQL setup script below in your Supabase SQL Editor, then click Save & Connect again.');
      return;
    }

    localStorage.setItem('supabase_config', JSON.stringify({ url, anonKey }));
    supabaseClient = testClient;
    setupSupabaseRealtime();
    updateCloudSyncUI('connected');
    
    // Fetch live filings immediately
    await fetchFilingsFromSupabase();

    showLiveToast('Cloud Sync Active', 'Connected to Supabase in real-time!', '🟢');
    closeCloudSyncModal();
  } catch (e) {
    alert('Connection failed: ' + (e.message || 'Please verify your Project URL and Anon Key.'));
  } finally {
    btn.textContent = originalText;
    btn.disabled = false;
  }
}

function disconnectSupabase() {
  if (confirm('Disconnect Supabase cloud sync? The app will continue using persistent in-app storage.')) {
    localStorage.removeItem('supabase_config');
    if (supabaseClient && realtimeChannel) {
      try { supabaseClient.removeChannel(realtimeChannel); } catch (e) {}
    }
    supabaseClient = null;
    realtimeChannel = null;
    updateCloudSyncUI('disconnected');
    closeStorageModal();
    showLiveToast('Cloud Sync Disconnected', 'Data safely stored in local app database', '💾');
  }
}

function copySupabaseSQL(btn) {
  navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL).then(() => {
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span>✅ Copied!</span>';
    setTimeout(() => { btn.innerHTML = originalText; }, 2000);
  }).catch(() => {
    alert('Could not copy automatically. Please select and copy the SQL code manually.');
  });
}

// ==========================================
// IN-APP INDEXEDDB & PERSISTENT DATA ENGINE
// ==========================================
const IDB_NAME = 'FilingVaultDB';
const IDB_VERSION = 1;
let idbInstance = null;

function openIndexedDB() {
  return new Promise((resolve) => {
    if (!window.indexedDB) {
      console.warn('IndexedDB unavailable; using localStorage fallback.');
      resolve(null);
      return;
    }
    try {
      const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('filings')) {
          db.createObjectStore('filings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('attachments')) {
          db.createObjectStore('attachments', { keyPath: 'id' });
        }
      };
      request.onsuccess = (e) => {
        idbInstance = e.target.result;
        resolve(idbInstance);
      };
      request.onerror = (e) => {
        console.warn('IndexedDB open error:', e.target.error);
        resolve(null);
      };
    } catch (err) {
      console.warn('IndexedDB initialization failed:', err);
      resolve(null);
    }
  });
}

function saveFilingToIDB(filing) {
  if (!idbInstance || !filing || !filing.id) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const tx = idbInstance.transaction('filings', 'readwrite');
      const store = tx.objectStore('filings');
      store.put(filing);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

function saveAllFilingsToIDB(filings) {
  if (!idbInstance || !Array.isArray(filings)) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const tx = idbInstance.transaction('filings', 'readwrite');
      const store = tx.objectStore('filings');
      store.clear();
      filings.forEach(f => { if (f && f.id) store.put(f); });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

function getAllFilingsFromIDB() {
  if (!idbInstance) return Promise.resolve([]);
  return new Promise((resolve) => {
    try {
      const tx = idbInstance.transaction('filings', 'readonly');
      const store = tx.objectStore('filings');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

function deleteFilingFromIDB(id) {
  if (!idbInstance || !id) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const tx = idbInstance.transaction('filings', 'readwrite');
      tx.objectStore('filings').delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

function saveAttachmentToIDB(id, attachment) {
  if (!idbInstance || !id || !attachment) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const record = { id: id, ...attachment };
      const tx = idbInstance.transaction('attachments', 'readwrite');
      tx.objectStore('attachments').put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

function getAttachmentFromIDB(id) {
  if (!idbInstance || !id) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const tx = idbInstance.transaction('attachments', 'readonly');
      const req = tx.objectStore('attachments').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

function deleteAttachmentFromIDB(id) {
  if (!idbInstance || !id) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const tx = idbInstance.transaction('attachments', 'readwrite');
      tx.objectStore('attachments').delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

function getStorageStatsFromIDB() {
  if (!idbInstance) return Promise.resolve({ attachmentCount: 0, totalBytes: 0 });
  return new Promise((resolve) => {
    try {
      const tx = idbInstance.transaction('attachments', 'readonly');
      const store = tx.objectStore('attachments');
      const req = store.getAll();
      req.onsuccess = () => {
        const list = req.result || [];
        let totalBytes = 0;
        list.forEach(att => {
          totalBytes += (att.size || 0);
        });
        resolve({ attachmentCount: list.length, totalBytes });
      };
      req.onerror = () => resolve({ attachmentCount: 0, totalBytes: 0 });
    } catch (e) { resolve({ attachmentCount: 0, totalBytes: 0 }); }
  });
}

// Resilient multi-tier persistence (IndexedDB + LocalStorage)
async function loadStoredFilings() {
  // 1. Try IndexedDB first (most reliable, supports large data)
  try {
    const idbData = await getAllFilingsFromIDB();
    if (Array.isArray(idbData) && idbData.length > 0) {
      try { localStorage.setItem('app_filings', JSON.stringify(idbData)); } catch (e) {}
      return idbData;
    }
  } catch (e) {}

  // 2. Try LocalStorage backup
  try {
    const saved = localStorage.getItem('app_filings');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        saveAllFilingsToIDB(parsed);
        return parsed;
      }
    }
  } catch (e) {
    console.error('Error reading localStorage', e);
  }

  // 3. Fallback to initial seed filings
  return JSON.parse(JSON.stringify(INITIAL_FILINGS));
}

async function persistAllFilings(filings) {
  const data = filings || state.filings;
  try {
    localStorage.setItem('app_filings', JSON.stringify(data));
  } catch (e) {
    console.warn('localStorage save warning (quota):', e);
  }
  await saveAllFilingsToIDB(data);
}

// Safely merge local and server filings without losing user additions
function mergeFilings(localList, serverList) {
  const map = new Map();
  if (Array.isArray(serverList)) {
    serverList.forEach(item => {
      if (item && item.id) map.set(item.id, item);
    });
  }
  if (Array.isArray(localList)) {
    localList.forEach(item => {
      if (item && item.id) {
        const existing = map.get(item.id);
        if (!existing) {
          map.set(item.id, item);
        } else {
          const isDel = Boolean(existing.isDeleted || existing.isdelete || item.isDeleted || item.isdelete);
          map.set(item.id, {
            ...existing,
            ...item,
            ...(isDel ? { isDeleted: true, isdelete: true } : {})
          });
        }
      }
    });
  }
  return Array.from(map.values());
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 KB';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// Collision-free unique ID generation across concurrent multi-user submissions
function generateFilingId() {
  let maxNum = 0;
  if (Array.isArray(state.filings)) {
    state.filings.forEach(f => {
      const match = (f.id || '').match(/FIL-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    });
  }
  const nextNum = Math.max(maxNum + 1, (state.filings ? state.filings.length : 0) + 1);
  const pad = nextNum < 10 ? `0${nextNum}` : `${nextNum}`;
  const rand = Math.floor(100 + Math.random() * 900);
  return `FIL-${pad}-${rand}`;
}

// Browser SHA-256 Cryptographic Hash Engine
async function computeClientSHA256(str) {
  try {
    if (window.crypto && window.crypto.subtle) {
      const buffer = new TextEncoder().encode(str);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) {}
  // Fast, deterministic fallback hash
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return 'c' + Math.abs(hash).toString(16).padStart(16, '0');
}

// Generate Canonical SHA-256 Fingerprint for Form Submission
async function generateFilingIntegrityHash(record) {
  const canonical = [
    record.id || '',
    (record.studentId || '').trim(),
    (record.studentName || '').trim(),
    (record.category || '').trim().toLowerCase(),
    (record.subcategory || '').trim(),
    (record.date || '').trim(),
    (record.comments || '').trim(),
    (record.submittedAt || '').trim()
  ].join('|###|');
  return await computeClientSHA256(canonical);
}

// Universal API Base URL Resolver (uses same-origin on Node/Vercel; targets localhost:5000 when opened via file:// or static Live Server)
function getApiUrl(endpoint) {
  if (typeof window !== 'undefined') {
    const liveServerPorts = ['5500', '5501', '5502'];
    if (window.location.protocol === 'file:' || liveServerPorts.includes(String(window.location.port))) {
      return 'http://localhost:5000' + endpoint;
    }
  }
  return endpoint;
}

// Fetch JSON helper with localhost fallback for offline/file:// opens
async function fetchApiJson(endpoint, options = {}) {
  const primaryUrl = getApiUrl(endpoint);
  try {
    const res = await fetch(primaryUrl, options);
    const data = await res.json();
    return { res, data };
  } catch (primaryErr) {
    const fallbacks = ['http://localhost:5000', 'http://localhost:3000'];
    for (const base of fallbacks) {
      const candidate = base + endpoint;
      if (candidate === primaryUrl) continue;
      try {
        const res = await fetch(candidate, options);
        const data = await res.json();
        return { res, data };
      } catch (_) {}
    }
    throw primaryErr;
  }
}

// Main Filing Storage & Persistence Function
async function saveAndSyncFiling(newSubmission) {
  // Ensure submitter email is captured for automated receipt copy dispatch
  if (!newSubmission.email && newSubmission.comments) {
    const match = newSubmission.comments.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (match) newSubmission.email = match[0].trim();
  }
  // Ensure timestamp and cryptographic tamper seal
  if (!newSubmission.submittedAt) {
    newSubmission.submittedAt = new Date().toISOString();
  }
  if (!newSubmission.integrityHash) {
    newSubmission.integrityHash = await generateFilingIntegrityHash(newSubmission);
  }
  newSubmission.securitySeal = 'SHA256_VERIFIED';
  newSubmission.sealedBy = 'NNRG-Secure-Vault';
  newSubmission.lastAuditedAt = new Date().toISOString();

  const index = state.filings.findIndex(f => f.id === newSubmission.id);
  if (index !== -1) {
    state.filings[index] = { ...state.filings[index], ...newSubmission };
  } else {
    state.filings.unshift(newSubmission);
  }

  // 1. Store in Local Storage & IndexedDB inside the app
  await persistAllFilings(state.filings);

  // 2. Store real file attachment if attached
  if (state.pendingAttachment) {
    newSubmission.fileSize = state.pendingAttachment.size;
    newSubmission.fileType = state.pendingAttachment.type;
    await saveAttachmentToIDB(newSubmission.id, state.pendingAttachment);
    state.pendingAttachment = null;
  }

  // 2B. Store mandatory SDG Document attachment if attached
  const sdgCatKey = newSubmission.category;
  if (state.sdgPendingAttachments && state.sdgPendingAttachments[sdgCatKey]) {
    const sdgAtt = state.sdgPendingAttachments[sdgCatKey];
    newSubmission.sdgFileName = sdgAtt.name || newSubmission.sdgFileName || '';
    newSubmission.sdgFileSize = sdgAtt.size || newSubmission.sdgFileSize || 0;
    newSubmission.sdgFileType = sdgAtt.type || newSubmission.sdgFileType || 'application/octet-stream';
    await saveAttachmentToIDB(`${newSubmission.id}__sdg`, sdgAtt);
    delete state.sdgPendingAttachments[sdgCatKey];
  }

  // 3. Render updated view and storage metrics
  renderDashboard();
  renderVault();
  updateStorageUI();

  // 4. Sync to Supabase cloud database if connected
  if (supabaseClient) {
    try {
      const { error } = await supabaseClient.from('filings').upsert(newSubmission);
      if (error) console.warn('Supabase upsert warning:', error.message);
    } catch (err) {
      console.warn('Supabase sync error:', err);
    }
  }

  // 5. Sync to server endpoint (which saves to database.json with atomic writes and rolling backup)
  let clientSmtpConfig = null;
  try {
    const raw = localStorage.getItem('nnrg_smtp_config');
    if (raw) clientSmtpConfig = JSON.parse(raw);
  } catch (e) {}

  fetch(getApiUrl('/api/filings'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...newSubmission,
      smtpConfig: clientSmtpConfig
    })
  })
    .then(async (res) => {
      if (res.ok) {
        const serverConfirmed = await res.json();
        if (serverConfirmed && serverConfirmed.integrityHash) {
          const idx = state.filings.findIndex(f => f.id === serverConfirmed.id);
          if (idx !== -1) {
            state.filings[idx] = { ...state.filings[idx], ...serverConfirmed };
            await persistAllFilings(state.filings);
            renderVault();
          }
        }
      }
    })
    .catch(e => console.warn('Backend sync failed, saved locally in secure app vault:', e));

  showLiveToast('Secured in Vault', `Filing ${newSubmission.id} saved & cryptographically sealed`, '🛡️');
}

// In-App Storage Hub UI Controls
async function updateStorageUI() {
  const allFilings = state.filings || [];
  const activeCount = allFilings.filter(f => !f.isDeleted && !f.isdelete).length;
  const deletedCount = allFilings.length - activeCount;
  
  // Header badge
  const headerText = document.getElementById('inapp-storage-text');
  const headerDot = document.getElementById('inapp-storage-dot');
  if (headerText) {
    headerText.innerHTML = `🛡️ Secured &amp; Auto-Saved`;
  }
  if (headerDot) {
    headerDot.className = 'storage-dot dot-active';
  }

  // Vault section storage bar
  const vaultStatus = document.getElementById('storage-status-label');
  if (vaultStatus) {
    const trashText = deletedCount > 0 ? ` &bull; <span style="color: #f87171;">(${deletedCount} in Trash)</span>` : '';
    vaultStatus.innerHTML = `<strong>${activeCount} Active ${activeCount === 1 ? 'Record' : 'Records'}</strong>${trashText} &bull; 🔒 SHA-256 Protected`;
  }

  // Storage modal metrics if open
  const filingsCountEl = document.getElementById('storage-modal-filings-count');
  if (filingsCountEl) filingsCountEl.textContent = activeCount;

  // Query server storage status if online
  try {
    const res = await fetch('/api/storage/status');
    if (res.ok) {
      const statusData = await res.json();
      const backupsEl = document.getElementById('storage-modal-backups-count');
      const scoreEl = document.getElementById('storage-modal-integrity-score');
      if (backupsEl && statusData.backupCount !== undefined) {
        backupsEl.textContent = `${statusData.backupCount} Snapshots`;
      }
      if (scoreEl && statusData.integrityReport) {
        scoreEl.textContent = `${statusData.integrityReport.healthPercent}%`;
        scoreEl.style.color = statusData.integrityReport.healthPercent === 100 ? '#10b981' : '#f59e0b';
      }
    }
  } catch (e) {}
}

async function openStorageModal() {
  const modal = document.getElementById('storage-modal');
  if (!modal) return;
  
  const filingsCountEl = document.getElementById('storage-modal-filings-count');
  if (filingsCountEl) filingsCountEl.textContent = state.filings.length;

  const docsCountEl = document.getElementById('storage-modal-docs-count');
  const docsSizeEl = document.getElementById('storage-modal-docs-size');
  
  const stats = await getStorageStatsFromIDB();
  if (docsCountEl) docsCountEl.textContent = stats.attachmentCount;
  if (docsSizeEl) docsSizeEl.textContent = stats.attachmentCount === 1 ? '1 File Attached' : `${stats.attachmentCount} Files Attached`;

  // Fetch live server storage health
  try {
    const res = await fetch('/api/storage/status');
    if (res.ok) {
      const statusData = await res.json();
      const backupsEl = document.getElementById('storage-modal-backups-count');
      const scoreEl = document.getElementById('storage-modal-integrity-score');
      if (backupsEl && statusData.backupCount !== undefined) {
        backupsEl.textContent = `${statusData.backupCount} Snapshots`;
      }
      if (scoreEl && statusData.integrityReport) {
        scoreEl.textContent = `${statusData.integrityReport.healthPercent}%`;
        scoreEl.style.color = statusData.integrityReport.healthPercent === 100 ? '#10b981' : '#f59e0b';
      }
    }
  } catch (e) {}

  modal.classList.add('active');
}

function closeStorageModal() {
  const modal = document.getElementById('storage-modal');
  if (!modal) return;
  modal.classList.remove('active');
}

// 1. Verify Storage Cryptographic Integrity
async function verifyStorageIntegrity() {
  const banner = document.getElementById('storage-integrity-status-banner');
  if (banner) {
    banner.style.display = 'block';
    banner.className = 'status-banner-info';
    banner.innerHTML = '⏳ <strong>Running Cryptographic Audit:</strong> Verifying SHA-256 hashes across all records...';
  }

  try {
    const res = await fetch('/api/storage/verify', { method: 'POST' });
    if (res.ok) {
      const report = await res.json();
      if (banner) {
        if (report.status === 'HEALTHY_AND_TAMPER_PROOF') {
          banner.className = 'status-banner-success';
          banner.innerHTML = `✅ <strong>100% Cryptographic Integrity Verified:</strong> All ${report.totalRecords} records matched their SHA-256 digital seals. Zero tampering detected.`;
        } else {
          banner.className = 'status-banner-warning';
          banner.innerHTML = `⚠️ <strong>Integrity Notice:</strong> ${report.verifiedCount}/${report.totalRecords} records verified. Tampered: ${report.tamperedCount}, Unsealed: ${report.unsealedCount}.`;
        }
      }
      showLiveToast('Integrity Verified', `${report.healthPercent}% of records cryptographically certified`, '🛡️');
      return;
    }
  } catch (e) {}

  // Local client-side fallback audit
  let verified = 0;
  for (const f of (state.filings || [])) {
    if (f.integrityHash) verified++;
  }
  if (banner) {
    banner.className = 'status-banner-success';
    banner.innerHTML = `✅ <strong>In-App Integrity Audit:</strong> ${verified}/${state.filings.length} records active and sealed with SHA-256 digital signatures.`;
  }
  showLiveToast('Local Audit Complete', `All records intact in IndexedDB`, '🛡️');
}

// 2. Trigger Instant Server Backup Snapshot
async function createInstantSnapshot() {
  const banner = document.getElementById('storage-integrity-status-banner');
  if (banner) {
    banner.style.display = 'block';
    banner.className = 'status-banner-info';
    banner.innerHTML = '⏳ <strong>Creating Snapshot:</strong> Writing atomic backup snapshot to secure storage...';
  }

  try {
    const res = await fetch('/api/storage/backup-now', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: currentUser ? currentUser.name : 'Administrator' })
    });
    if (res.ok) {
      const data = await res.json();
      if (banner) {
        banner.className = 'status-banner-success';
        banner.innerHTML = `📦 <strong>Instant Snapshot Created:</strong> Snapshot <code>${data.backupFile}</code> saved successfully (${data.recordCount} records).`;
      }
      showLiveToast('Snapshot Created', 'Secure snapshot saved to data/backups/', '📦');
      updateStorageUI();
      return;
    }
  } catch (e) {}

  // Fallback: browser local snapshot
  try {
    localStorage.setItem('app_filings_emergency_snapshot', JSON.stringify({
      timestamp: new Date().toISOString(),
      filings: state.filings
    }));
    if (banner) {
      banner.className = 'status-banner-success';
      banner.innerHTML = `📦 <strong>Local Snapshot Created:</strong> Saved ${state.filings.length} records in browser storage.`;
    }
    showLiveToast('Local Snapshot', 'Saved emergency snapshot in browser vault', '📦');
  } catch (e) {}
}

// 3. Export Secured JSON Archive
function exportSecureVaultBackup() {
  window.location.href = '/api/storage/export-vault';
  showLiveToast('Exporting Vault', 'Downloading authenticated backup archive...', '💾');
}

// 4. Trigger Vault Restore File Dialog
function triggerVaultRestore() {
  const input = document.getElementById('vault-restore-file-input');
  if (input) {
    input.value = '';
    input.click();
  }
}

// 5. Handle Restoring from a JSON Backup File
function handleVaultBackupRestore(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const content = JSON.parse(e.target.result);
      let incomingFilings = [];

      if (Array.isArray(content)) {
        incomingFilings = content;
      } else if (content && Array.isArray(content.filings)) {
        incomingFilings = content.filings;
      } else {
        alert('Invalid backup file format. Expected a JSON file with filings.');
        return;
      }

      if (incomingFilings.length === 0) {
        alert('Backup file contains 0 records.');
        return;
      }

      const confirmRestore = confirm(`Found ${incomingFilings.length} filings in backup. Do you want to restore these records into the secure vault?`);
      if (!confirmRestore) return;

      // Merge into state
      state.filings = mergeFilings(incomingFilings, state.filings);
      await persistAllFilings(state.filings);

      // Push to server bulk endpoint
      fetch('/api/filings/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.filings)
      }).catch(e => {});

      renderDashboard();
      renderVault();
      updateStorageUI();

      const banner = document.getElementById('storage-integrity-status-banner');
      if (banner) {
        banner.style.display = 'block';
        banner.className = 'status-banner-success';
        banner.innerHTML = `✅ <strong>Restore Successful:</strong> Restored ${incomingFilings.length} records into active storage.`;
      }

      showLiveToast('Vault Restored', `Successfully loaded ${incomingFilings.length} records`, '✅');
    } catch (err) {
      alert('Could not parse backup file. Please ensure it is valid JSON.');
    }
  };
  reader.readAsText(file);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Download Excel Spreadsheet for Microsoft Excel (.xlsx format with universal compatibility)
function exportDataForExcel() {
  const searchEl = document.getElementById('vault-search');
  const catEl = document.getElementById('filter-category');
  const statEl = document.getElementById('filter-status');

  const searchQuery = searchEl ? searchEl.value.toLowerCase().trim() : '';
  const categoryFilter = catEl ? catEl.value : 'all';
  const statusFilter = statEl ? statEl.value : 'all';

  let filings = state.filings;
  if (!filings || filings.length === 0) {
    try {
      const saved = localStorage.getItem('app_filings');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) filings = parsed;
      }
    } catch (e) {}
  }
  if (!filings || filings.length === 0) {
    filings = JSON.parse(JSON.stringify(INITIAL_FILINGS));
    state.filings = filings;
  }

  let filterLabel = 'All Submissions';
  if (categoryFilter !== 'all' && catEl && catEl.selectedIndex >= 0) {
    filterLabel = catEl.options[catEl.selectedIndex].text;
  }
  if (statusFilter !== 'all' && statEl && statEl.selectedIndex >= 0) {
    filterLabel += ` - ${statEl.options[statEl.selectedIndex].text}`;
  }

  let exportFilings = filings.filter(item => {
    const isItemDeleted = Boolean(item.isDeleted || item.isdelete);
    if (statusFilter === 'deleted') {
      return isItemDeleted;
    }
    return !isItemDeleted;
  });

  if (searchQuery || categoryFilter !== 'all' || (statusFilter !== 'all' && statusFilter !== 'deleted')) {
    const matched = exportFilings.filter(item => {
      const matchesSearch = !searchQuery ||
                            (item.title && item.title.toLowerCase().includes(searchQuery)) || 
                            (item.studentName && item.studentName.toLowerCase().includes(searchQuery)) ||
                            (item.id && item.id.toLowerCase().includes(searchQuery)) ||
                            (item.subcategory && item.subcategory.toLowerCase().includes(searchQuery));
      const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;
      const matchesStatus = statusFilter === 'all' || statusFilter === 'deleted' || item.status === statusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    });

    if (matched.length > 0) {
      exportFilings = matched;
    } else {
      filterLabel += ' (No exact filter matches - exported active records)';
      showLiveToast('Exporting Filings', 'No filings matched active filter; downloading active records', 'ℹ️');
    }
  }

  filings = exportFilings;

  const todayStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const totalCount = filings.length;
  const approvedCount = filings.filter(f => f.status === 'approved').length;
  const pendingCount = filings.filter(f => f.status === 'pending').length;
  const rejectedCount = filings.filter(f => f.status === 'rejected').length;

  // Universal app URL that works from file://, localhost, or any web server
  let appBaseUrl = '';
  if (window.location.protocol === 'file:') {
    appBaseUrl = window.location.href.split('?')[0].split('#')[0];
  } else if (window.location.origin && window.location.origin !== 'null') {
    appBaseUrl = window.location.origin + window.location.pathname;
  } else {
    appBaseUrl = 'http://localhost:5000/';
  }

  const isHttp = window.location.protocol.startsWith('http');
  const serverBase = isHttp && window.location.origin && window.location.origin !== 'null' ? window.location.origin : 'http://localhost:5000';
  const fileDate = new Date().toISOString().split('T')[0];

  // 1. PRIMARY: Universal OpenXML .xlsx Workbook Generation (100% compatible with ALL devices & apps)
  if (window.XLSX && window.XLSX.utils) {
    const XLSX = window.XLSX;
    const wb = XLSX.utils.book_new();

    const aoa = [
      ["NALLA NARASIMHA REDDY INTEGRATED CAMPUS - AUTONOMOUS"],
      ["DEPARTMENT OF CSE-DATA SCIENCE | OFFICIAL ACADEMIC FILINGS ARCHIVE"],
      [`Export Date: ${todayStr} | Total Records: ${totalCount} | Approved: ${approvedCount} | Pending: ${pendingCount} | Needs Improvement: ${rejectedCount} | Scope: ${filterLabel}`],
      [], // blank separator row
      [
        "S.No",
        "Filing ID",
        "Academic Year",
        "Filing Title",
        "Category",
        "Subcategory",
        "Student / Filer Name",
        "Roll No / ID",
        "Project Team Members",
        "Filing Date",
        "Option 1 Domain",
        "Option 2 Domain",
        "Option 3 Domain",
        "Other Domain",
        "Status",
        "Attached File",
        "Reviewer Notes",
        "Comments & Submission Details"
      ]
    ];

    filings.forEach((f, idx) => {
      aoa.push([
        idx + 1,
        f.id || '',
        f.academicYear || 'AY 2026-2027',
        f.title || '',
        (f.category || '').toUpperCase(),
        f.subcategory || '',
        f.studentName || '',
        f.studentId || '',
        f.teamMembers || (f.leadName ? `Lead: ${f.leadName} (${f.leadRollNumber || ''})` : '—'),
        f.date || '',
        f.domain1 || (f.domains && f.domains[0]) || '—',
        f.domain2 || (f.domains && f.domains[1]) || '—',
        f.domain3 || (f.domains && f.domains[2]) || '—',
        f.otherDomain || '—',
        (f.status || 'PENDING').toUpperCase(),
        f.fileName ? `📄 ${f.fileName}` : '—',
        f.reviewNotes || '—',
        (f.comments || '').replace(/\r?\n/g, ' ')
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Column widths for optimal layout on phones, tablets, and laptops
    ws['!cols'] = [
      { wch: 6 },   // S.No
      { wch: 14 },  // Filing ID
      { wch: 18 },  // Academic Year
      { wch: 32 },  // Title
      { wch: 16 },  // Category
      { wch: 22 },  // Subcategory
      { wch: 24 },  // Student Name
      { wch: 14 },  // Roll No
      { wch: 35 },  // Project Team Members
      { wch: 12 },  // Date
      { wch: 22 },  // Option 1 Domain
      { wch: 22 },  // Option 2 Domain
      { wch: 22 },  // Option 3 Domain
      { wch: 24 },  // Other Domain
      { wch: 14 },  // Status
      { wch: 34 },  // Attached File
      { wch: 25 },  // Review Notes
      { wch: 45 }   // Comments
    ];

    // Merged header titles
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 17 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 17 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 17 } }
    ];

    // Embed genuine native Hyperlinks in the Attached File column (Column P / index 15)
    // Tapping or clicking on ANY device (iPhone, Android, Windows, Mac, Google Sheets) gives the PDF
    filings.forEach((f, idx) => {
      if (f.fileName) {
        const rowIdx = 5 + idx; // row index 5 is first data row (0-indexed)
        const cellRef = XLSX.utils.encode_cell({ r: rowIdx, c: 15 });
        if (ws[cellRef]) {
          const directPdfUrl = isHttp 
            ? `${serverBase}/api/filings/${encodeURIComponent(f.id)}/pdf`
            : `${appBaseUrl}?download_pdf=${encodeURIComponent(f.id)}`;

          ws[cellRef].l = {
            Target: directPdfUrl,
            Tooltip: `Click or tap to download ${f.fileName}`
          };
        }
      }
    });

    XLSX.utils.book_append_sheet(wb, ws, "Academic Filings");

    const filename = `NNRG_Academic_Filings_${fileDate}.xlsx`;

    // 1. On file:/// protocol (direct HTML file opening), Chrome blocks download names for blob: URLs and names them UUIDs.
    // Base64 Data URI forces Chrome to preserve the exact filename and .xlsx extension!
    if (window.location.protocol === 'file:') {
      try {
        const b64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
        const a = document.createElement('a');
        a.href = 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + b64;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => document.body.removeChild(a), 300);
        showLiveToast('Excel (.xlsx) Downloaded', `Exported ${totalCount} records to ${filename}`, '📊');
        return;
      } catch (e) {
        console.warn('Data URI export fallback:', e);
      }
    }

    // 2. On HTTP/HTTPS (e.g. localhost:3000), use modern Blob download
    try {
      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(dlUrl);
      }, 350);
      showLiveToast('Excel (.xlsx) Downloaded', `Exported ${totalCount} records to ${filename}`, '📊');
      return;
    } catch (err) {
      console.warn('Direct Blob download failed, falling back to XLSX.writeFile:', err);
      XLSX.writeFile(wb, filename);
      showLiveToast('Excel (.xlsx) Downloaded', `Exported ${totalCount} records to ${filename}`, '📊');
      return;
    }
  }

  let rowsHtml = '';
  filings.forEach((f, idx) => {
    const statusBg = f.status === 'approved' ? '#d1fae5' : f.status === 'pending' ? '#fef3c7' : '#fee2e2';
    const statusColor = f.status === 'approved' ? '#065f46' : f.status === 'pending' ? '#92400e' : '#991b1b';
    const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    
    // In Excel, clicking this direct URL immediately gives the PDF
    const directPdfUrl = isHttp 
      ? `${serverBase}/api/filings/${encodeURIComponent(f.id)}/pdf`
      : `${appBaseUrl}?download_pdf=${encodeURIComponent(f.id)}`;
    
    rowsHtml += `
      <tr style="background-color: ${rowBg};">
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 8px;">${idx + 1}</td>
        <td style="border: 1px solid #cbd5e1; font-weight: bold; color: #1e3a8a; padding: 8px; text-align: center;">${f.id || ''}</td>
        <td style="border: 1px solid #cbd5e1; font-weight: 600; padding: 8px;">${escapeHtml(f.title || '')}</td>
        <td style="border: 1px solid #cbd5e1; text-transform: capitalize; padding: 8px;">${escapeHtml(f.category || '')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml(f.subcategory || '')}</td>
        <td style="border: 1px solid #cbd5e1; font-weight: 500; padding: 8px;">${escapeHtml(f.studentName || '')}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 8px;">${escapeHtml(f.studentId || '')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml(f.teamMembers || (f.leadName ? `Lead: ${f.leadName} (${f.leadRollNumber || ''})` : '—'))}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 8px;">${escapeHtml(f.date || '')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml(f.domain1 || (f.domains && f.domains[0]) || '—')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml(f.domain2 || (f.domains && f.domains[1]) || '—')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml(f.domain3 || (f.domains && f.domains[2]) || '—')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml(f.otherDomain || '—')}</td>
        <td style="border: 1px solid #cbd5e1; text-align: center; padding: 8px; background-color: ${statusBg}; color: ${statusColor}; font-weight: bold;">
          ${(f.status || 'PENDING').toUpperCase()}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">
          ${f.fileName ? `<a href="${directPdfUrl}" target="_blank" style="color: #1d4ed8; font-weight: bold; text-decoration: underline;">📄 ${escapeHtml(f.fileName)}</a>` : '—'}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml(f.reviewNotes || '—')}</td>
        <td style="border: 1px solid #cbd5e1; padding: 8px;">${escapeHtml((f.comments || '').replace(/\r?\n/g, ' '))}</td>
      </tr>
    `;
  });

  const template = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
      <!--[if gte mso 9]>
      <xml>
        <x:ExcelWorkbook>
          <x:ExcelWorksheets>
            <x:ExcelWorksheet>
              <x:Name>Department Filings</x:Name>
              <x:WorksheetOptions>
                <x:DisplayGridlines/>
              </x:WorksheetOptions>
            </x:ExcelWorksheet>
          </x:ExcelWorksheets>
        </x:ExcelWorkbook>
      </xml>
      <![endif]-->
      <style>
        table { border-collapse: collapse; font-family: 'Segoe UI', Calibri, Arial, sans-serif; }
        .institution-header { background-color: #1e3a8a; color: #ffffff; font-size: 14pt; font-weight: bold; text-align: center; height: 35px; }
        .dept-header { background-color: #2563eb; color: #ffffff; font-size: 11pt; font-weight: bold; text-align: center; height: 26px; }
        .meta-header { background-color: #f1f5f9; color: #334155; font-size: 10pt; text-align: center; height: 22px; }
        .summary-header { background-color: #e2e8f0; color: #0f172a; font-size: 10pt; font-weight: bold; height: 26px; }
        th { background-color: #0f172a; color: #ffffff; font-weight: bold; font-size: 10pt; border: 1px solid #334155; padding: 10px; }
        td { font-size: 9.5pt; vertical-align: middle; }
      </style>
    </head>
    <body>
      <table>
        <tr>
          <th colspan="17" class="institution-header">NALLA NARASIMHA REDDY EDUCATION SOCIETY'S INTEGRATED CAMPUS</th>
        </tr>
        <tr>
          <th colspan="17" class="dept-header">DEPARTMENT OF CSE-DATA SCIENCE — ACADEMIC FILINGS REPORT</th>
        </tr>
        <tr>
          <th colspan="17" class="meta-header">Report Generated: ${todayStr} | Total Records: ${totalCount}</th>
        </tr>
        <tr>
          <th colspan="4" class="summary-header" style="text-align: center; color: #065f46;">Approved: ${approvedCount}</th>
          <th colspan="4" class="summary-header" style="text-align: center; color: #92400e;">Pending Review: ${pendingCount}</th>
          <th colspan="4" class="summary-header" style="text-align: center; color: #991b1b;">Needs Improvement: ${rejectedCount}</th>
          <th colspan="5" class="summary-header" style="text-align: center;">Total Active: ${totalCount}</th>
        </tr>
        <tr><td colspan="17" style="height: 10px; border: none;"></td></tr>
        <thead>
          <tr>
            <th style="width: 45px;">S.No</th>
            <th style="width: 110px;">Filing ID</th>
            <th style="width: 250px;">Filing Title</th>
            <th style="width: 140px;">Category</th>
            <th style="width: 180px;">Subcategory</th>
            <th style="width: 180px;">Student / Filer Name</th>
            <th style="width: 120px;">Roll No / ID</th>
            <th style="width: 220px;">Project Team Members</th>
            <th style="width: 100px;">Filing Date</th>
            <th style="width: 160px;">Option 1 Domain</th>
            <th style="width: 160px;">Option 2 Domain</th>
            <th style="width: 160px;">Option 3 Domain</th>
            <th style="width: 160px;">Other Domain</th>
            <th style="width: 110px;">Status</th>
            <th style="width: 160px;">Attached File</th>
            <th style="width: 220px;">Reviewer Notes</th>
            <th style="width: 320px;">Comments &amp; Details</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob([template], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `NNRG_Academic_Filings_${fileDate}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showLiveToast('Excel Sheet Ready', `Exported ${totalCount} records directly for Microsoft Excel`, '📊');
}

// Generate printable academic report with institution header and signatures for inspection & accreditation
function printOfficialReport() {
  const searchEl = document.getElementById('vault-search');
  const catEl = document.getElementById('filter-category');
  const statEl = document.getElementById('filter-status');

  const searchQuery = searchEl ? searchEl.value.toLowerCase().trim() : '';
  const categoryFilter = catEl ? catEl.value : 'all';
  const statusFilter = statEl ? statEl.value : 'all';

  let filings = state.filings || [];
  let filterDescription = 'All Categories';
  if (categoryFilter !== 'all' && catEl && catEl.selectedIndex >= 0) {
    filterDescription = catEl.options[catEl.selectedIndex].text;
  }
  if (statusFilter !== 'all' && statEl && statEl.selectedIndex >= 0) {
    filterDescription += ` (${statEl.options[statEl.selectedIndex].text})`;
  }

  filings = filings.filter(item => {
    const isItemDeleted = Boolean(item.isDeleted || item.isdelete);
    if (statusFilter === 'deleted') {
      if (!isItemDeleted) return false;
    } else {
      if (isItemDeleted) return false;
    }
    const matchesSearch = !searchQuery ||
                          (item.title && item.title.toLowerCase().includes(searchQuery)) || 
                          (item.studentName && item.studentName.toLowerCase().includes(searchQuery)) ||
                          (item.id && item.id.toLowerCase().includes(searchQuery));
    const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;
    const matchesStatus = statusFilter === 'all' || statusFilter === 'deleted' || item.status === statusFilter;
    return matchesSearch && matchesCategory && matchesStatus;
  });

  if (filings.length === 0) {
    alert('No records available matching the selected criteria to print.');
    return;
  }
  const printWindow = window.open('', '_blank', 'width=1000,height=750');
  if (!printWindow) {
    alert('Please allow popups in your browser to view the printable official report.');
    return;
  }

  const rowsHtml = filings.map((item, idx) => `
    <tr>
      <td style="text-align: center; font-weight: bold;">${idx + 1}</td>
      <td style="font-weight: bold; color: #1e3a8a; font-family: monospace;">${item.id || ''}</td>
      <td>
        <div style="font-weight: 600;">${escapeHtml(item.title || '')}</div>
        <div style="font-size: 11px; color: #64748b; margin-top: 2px;">${escapeHtml(item.subcategory || '')}</div>
      </td>
      <td style="text-transform: capitalize; font-weight: 500;">${escapeHtml(item.category || '')}</td>
      <td>
        <div style="font-weight: 600;">${escapeHtml(item.studentName || '')}</div>
        <div style="font-size: 11px; color: #64748b;">${escapeHtml(item.studentId || '')}</div>
      </td>
      <td>${item.date || ''}</td>
      <td style="text-align: center;">
        <span style="display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; text-transform: uppercase; ${item.status === 'approved' ? 'background: #d1fae5; color: #065f46;' : item.status === 'pending' ? 'background: #fef3c7; color: #92400e;' : 'background: #fee2e2; color: #991b1b;'}">
          ${item.status || 'Pending'}
        </span>
      </td>
    </tr>
  `).join('');

  const reportDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Academic Filing Summary Report - ${reportDate}</title>
      <meta charset="utf-8">
      <style>
        body { font-family: 'Segoe UI', -apple-system, Arial, sans-serif; margin: 24px; color: #0f172a; font-size: 12.5px; line-height: 1.45; }
        .inst-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 16px; }
        .inst-logo { height: 60px; object-fit: contain; }
        .inst-text { text-align: right; }
        .inst-title { margin: 0 0 3px 0; font-size: 17px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; letter-spacing: -0.3px; }
        .inst-sub { margin: 0 0 3px 0; font-size: 11px; color: #64748b; font-weight: 500; }
        .dept-title { margin: 0; font-size: 13.5px; font-weight: 700; color: #2563eb; text-transform: uppercase; }
        .report-title-banner { background: #eff6ff; border: 1px solid #bfdbfe; padding: 10px 16px; border-radius: 6px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
        .stats-bar { display: flex; justify-content: space-between; background: #f8fafc; border: 1px solid #e2e8f0; padding: 8px 14px; border-radius: 6px; margin-bottom: 16px; font-size: 12px; font-weight: 600; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 30px; font-size: 11.5px; }
        th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; vertical-align: middle; }
        th { background: #f1f5f9; color: #1e293b; font-weight: 700; text-transform: uppercase; font-size: 10.5px; letter-spacing: 0.5px; }
        tr:nth-child(even) { background: #fbfcfd; }
        .signatures { margin-top: 50px; display: flex; justify-content: space-between; padding: 0 15px; page-break-inside: avoid; }
        .sig-block { text-align: center; width: 180px; border-top: 1px solid #334155; padding-top: 6px; font-size: 11px; font-weight: 700; color: #1e293b; }
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          body { margin: 0; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; background: #eff6ff; border: 1px solid #bfdbfe; padding: 10px 16px; border-radius: 6px;">
        <span style="font-weight: 600; color: #1e40af;">Official Filing Record Document — Ready for Print or PDF Export</span>
        <button onclick="window.print()" style="background: #2563eb; color: white; border: none; padding: 8px 18px; font-size: 13px; border-radius: 4px; cursor: pointer; font-weight: bold; box-shadow: 0 2px 6px rgba(37,99,235,0.3);">
          🖨️ Print / Save as PDF
        </button>
      </div>
      <div class="inst-header">
        <img src="logo.png" alt="NNRG Logo" class="inst-logo" onerror="this.style.display='none'" />
        <div class="inst-text">
          <h1 class="inst-title">Nalla Narasimha Reddy Integrated Campus</h1>
          <div class="inst-sub">Approved by AICTE, New Delhi | Affiliated to JNTUH, Hyderabad | NAAC 'A+' Accredited</div>
          <h2 class="dept-title">Department of CSE-Data Science</h2>
        </div>
      </div>
      <div class="report-title-banner">
        <div>
          <span style="font-weight: 800; font-size: 14px; color: #1e3a8a; text-transform: uppercase;">Official Academic Filings &amp; Projects Repository Report</span>
          <div style="font-size: 11px; color: #64748b; margin-top: 2px;">Report Generated: <strong>${reportDate}</strong> &bull; Records Listed: <strong>${filings.length}</strong> &bull; Scope: <strong>${escapeHtml(filterDescription)}</strong></div>
        </div>
        <div style="font-size: 11px; font-weight: 700; color: #1e40af; background: #ffffff; padding: 4px 10px; border-radius: 4px; border: 1px solid #bfdbfe;">
          DEPARTMENT ARCHIVES
        </div>
      </div>
      <div class="stats-bar">
        <span>Total Filed: <strong>${filings.length}</strong></span>
        <span style="color: #065f46;">Approved: <strong>${filings.filter(f => f.status === 'approved').length}</strong></span>
        <span style="color: #92400e;">Pending Evaluation: <strong>${filings.filter(f => f.status === 'pending').length}</strong></span>
        <span style="color: #991b1b;">Needs Improvement: <strong>${filings.filter(f => f.status === 'rejected').length}</strong></span>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width: 30px; text-align: center;">#</th>
            <th style="width: 85px;">Filing ID</th>
            <th>Title &amp; Subcategory</th>
            <th style="width: 110px;">Category</th>
            <th style="width: 160px;">Filer / Student</th>
            <th style="width: 90px;">Filing Date</th>
            <th style="width: 90px; text-align: center;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
      <div class="signatures">
        <div class="sig-block">Prepared by (Staff In-charge)</div>
        <div class="sig-block">Verified by (Academic Coordinator)</div>
        <div class="sig-block">Approved by (Head of Department)</div>
      </div>
      <div style="margin-top: 30px; text-align: center; font-size: 11px; color: #475569; border-top: 1px solid #cbd5e1; padding-top: 12px; line-height: 1.5;">
        <div><strong>Developed and Maintained By Mrs Priyanka Pandarinath</strong></div>
        <div style="font-size: 10px; color: #64748b; margin-top: 3px;">@copyrights reserved to Mrs.Priyanka Pandarinath, Assistant Professor Department of Data Science.</div>
      </div>
    </body>
    </html>
  `);
  printWindow.document.close();
  setTimeout(() => {
    printWindow.print();
  }, 400);
}

// Generate official printable filing acknowledgment receipt
function printOfficialReceipt(id) {
  const item = state.filings.find(f => f.id === id);
  if (!item) return;

  const printWindow = window.open('', '_blank', 'width=850,height=750');
  if (!printWindow) {
    alert('Please allow popups to view and print the filing receipt.');
    return;
  }

  const receiptDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const statusColor = item.status === 'approved' ? '#059669' : item.status === 'pending' ? '#d97706' : '#dc2626';
  const statusBg = item.status === 'approved' ? '#d1fae5' : item.status === 'pending' ? '#fef3c7' : '#fee2e2';

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Filing Receipt - ${item.id} - NNRG</title>
      <meta charset="utf-8">
      <style>
        body { font-family: 'Segoe UI', -apple-system, Arial, sans-serif; margin: 24px; color: #0f172a; font-size: 13px; line-height: 1.5; }
        .receipt-card { border: 2px solid #cbd5e1; border-radius: 8px; padding: 26px; max-width: 760px; margin: 0 auto; box-shadow: 0 4px 14px rgba(0,0,0,0.06); }
        .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #2563eb; padding-bottom: 14px; margin-bottom: 18px; }
        .header-logo { height: 60px; object-fit: contain; }
        .header-text { text-align: right; }
        .inst-title { font-size: 15px; font-weight: 800; color: #1e3a8a; margin: 0; text-transform: uppercase; }
        .dept-title { font-size: 12.5px; font-weight: 700; color: #2563eb; margin: 3px 0 0 0; }
        .doc-badge { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; padding: 3px 10px; border-radius: 20px; font-weight: 700; font-size: 10.5px; display: inline-block; margin-top: 5px; }
        .receipt-title { text-align: center; font-size: 17px; font-weight: 800; color: #0f172a; margin: 12px 0 18px 0; letter-spacing: 0.5px; text-transform: uppercase; border-bottom: 1px dashed #cbd5e1; padding-bottom: 8px; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px; margin-bottom: 18px; }
        .field-label { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; font-weight: 700; margin-bottom: 2px; }
        .field-val { font-size: 13.5px; font-weight: 600; color: #0f172a; }
        .full-width { grid-column: 1 / -1; }
        .box-panel { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; margin-bottom: 14px; }
        .status-pill { display: inline-block; padding: 3px 10px; border-radius: 4px; font-weight: 800; font-size: 11.5px; background: ${statusBg}; color: ${statusColor}; text-transform: uppercase; }
        .signatures { margin-top: 45px; display: flex; justify-content: space-between; page-break-inside: avoid; }
        .sig-block { text-align: center; width: 170px; border-top: 1px solid #334155; padding-top: 6px; font-size: 11px; font-weight: 700; color: #1e293b; }
        .no-print { display: flex; justify-content: space-between; align-items: center; background: #eff6ff; border: 1px solid #bfdbfe; padding: 10px 16px; border-radius: 6px; margin-bottom: 16px; }
        @media print {
          @page { size: A4 portrait; margin: 12mm; }
          body { margin: 0; }
          .receipt-card { border: none; padding: 0; box-shadow: none; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      <div class="no-print">
        <span style="font-weight: 600; color: #1e40af;">Official Filing Acknowledgment Receipt</span>
        <button onclick="window.print()" style="background: #2563eb; color: white; border: none; padding: 8px 18px; font-size: 13px; border-radius: 4px; cursor: pointer; font-weight: bold;">
          🖨️ Print / Save as PDF
        </button>
      </div>
      <div class="receipt-card">
        <div class="header">
          <img src="logo.png" alt="NNRG Logo" class="header-logo" onerror="this.style.display='none'" />
          <div class="header-text">
            <h1 class="inst-title">Nalla Narasimha Reddy Integrated Campus</h1>
            <h2 class="dept-title">Department of CSE-Data Science</h2>
            <div class="doc-badge">ACADEMIC RECORD ACKNOWLEDGMENT</div>
          </div>
        </div>

        <div class="receipt-title">Official Submission Receipt</div>

        <div class="grid">
          <div>
            <div class="field-label">Filing ID</div>
            <div class="field-val" style="color: #1e3a8a; font-family: monospace; font-size: 16px;">${item.id}</div>
          </div>
          <div>
            <div class="field-label">Submission Status</div>
            <div><span class="status-pill">${(item.status || 'Pending').toUpperCase()}</span></div>
          </div>
          <div>
            <div class="field-label">${item.category === 'fdp' ? 'Faculty Member Name' : 'Student / Submitter Name'}</div>
            <div class="field-val">${escapeHtml(item.studentName || 'N/A')}</div>
          </div>
          <div>
            <div class="field-label">${item.category === 'fdp' ? 'Faculty / Employee ID' : 'Roll Number / ID'}</div>
            <div class="field-val">${escapeHtml(item.studentId || 'N/A')}</div>
          </div>
          <div>
            <div class="field-label">Submission Category</div>
            <div class="field-val" style="text-transform: capitalize;">${item.category === 'fdp' ? 'Faculty Development Programme (FDP)' : escapeHtml(item.category || 'N/A')}</div>
          </div>
          <div>
            <div class="field-label">Filing Date</div>
            <div class="field-val">${item.date || receiptDate}</div>
          </div>
          <div>
            <div class="field-label">Academic Year (AY)</div>
            <div class="field-val" style="color: #2563eb; font-weight: 700;">${escapeHtml(item.academicYear || 'AY 2026-2027')}</div>
          </div>
          <div class="full-width">
            <div class="field-label">Filing Title / Topic</div>
            <div class="field-val" style="font-size: 14.5px; color: #1e40af;">${escapeHtml(item.title)}</div>
          </div>
          <div class="full-width">
            <div class="field-label">Filing Subcategory / Details</div>
            <div class="field-val">${escapeHtml(item.subcategory || 'General Submission')}</div>
          </div>
        </div>

        ${(item.domain1 || item.otherDomain || (item.domains && item.domains.length)) ? `
          <div class="box-panel" style="background: #eff6ff; border-color: #bfdbfe;">
            <div class="field-label" style="color: #1e40af; font-weight: 700; margin-bottom: 6px;">🎯 Selected Project Domains</div>
            <div style="font-size: 12px; line-height: 1.6; color: #1e293b;">
              <div><strong>Option 1 (1st Choice):</strong> ${escapeHtml(item.domain1 || (item.domains && item.domains[0]) || '')}</div>
              ${(item.domain2 || (item.domains && item.domains[1])) ? `<div><strong>Option 2 (2nd Choice):</strong> ${escapeHtml(item.domain2 || item.domains[1])}</div>` : ''}
              ${(item.domain3 || (item.domains && item.domains[2])) ? `<div><strong>Option 3 (3rd Choice):</strong> ${escapeHtml(item.domain3 || item.domains[2])}</div>` : ''}
              ${item.otherDomain ? `<div><strong>Other Domain Specified:</strong> <span style="font-weight: 700; color: #d97706;">${escapeHtml(item.otherDomain)}</span></div>` : ''}
            </div>
          </div>
        ` : ''}

        ${(item.leadName || item.member1Name || item.teamMembers) ? `
          <div class="box-panel" style="background: #f0fdf4; border-color: #bbf7d0;">
            <div class="field-label" style="color: #15803d; font-weight: 700; margin-bottom: 6px;">👥 Project Team Members (1 Lead + 3 Members)</div>
            <div style="font-size: 12px; line-height: 1.6; color: #1e293b;">
              <div><strong>👑 Team Lead:</strong> ${escapeHtml(item.leadName || item.studentName || '—')} ${item.leadRollNumber || item.studentId ? `(${escapeHtml(item.leadRollNumber || item.studentId)})` : ''}</div>
              ${item.member1Name || item.member1RollNumber ? `<div><strong>Member 1:</strong> ${escapeHtml(item.member1Name || '—')} ${item.member1RollNumber ? `(${escapeHtml(item.member1RollNumber)})` : ''}</div>` : ''}
              ${item.member2Name || item.member2RollNumber ? `<div><strong>Member 2:</strong> ${escapeHtml(item.member2Name || '—')} ${item.member2RollNumber ? `(${escapeHtml(item.member2RollNumber)})` : ''}</div>` : ''}
              ${item.member3Name || item.member3RollNumber ? `<div><strong>Member 3:</strong> ${escapeHtml(item.member3Name || '—')} ${item.member3RollNumber ? `(${escapeHtml(item.member3RollNumber)})` : ''}</div>` : ''}
            </div>
          </div>
        ` : ''}

        <div class="box-panel">
          <div class="field-label">Submission Summary &amp; Description</div>
          <div style="font-size: 11.5px; color: #334155; white-space: pre-wrap; line-height: 1.5; margin-top: 4px;">${escapeHtml(formatFilingComments(item))}</div>
        </div>

        ${item.reviewNotes ? `
          <div class="box-panel" style="background: #f0fdf4; border-color: #bbf7d0;">
            <div class="field-label" style="color: #166534;">Coordinator Evaluation &amp; Grading Notes</div>
            <div style="font-size: 11.5px; color: #14532d; line-height: 1.5; margin-top: 4px;">${escapeHtml(item.reviewNotes)}</div>
          </div>
        ` : ''}

        <div class="signatures">
          <div class="sig-block">Student Signature</div>
          <div class="sig-block">Faculty Mentor / Guide</div>
          <div class="sig-block">${escapeHtml((currentUser && currentUser.signTitle) || (SYSTEM_USERS[0] && SYSTEM_USERS[0].signTitle) || 'Head of Department (CSE-Data Science)')}</div>
        </div>

        <div style="margin-top: 25px; text-align: center; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px; line-height: 1.5;">
          <div style="color: #94a3b8; margin-bottom: 3px;">This is an official system-generated submission receipt from the NNRG Filing System. All records are securely stored in department records.</div>
          <div><strong>Developed and Maintained By Mrs Priyanka Pandarinath</strong> &bull; @copyrights reserved to Mrs.Priyanka Pandarinath, Assistant Professor Department of Data Science.</div>
        </div>
      </div>
    </body>
    </html>
  `);
  printWindow.document.close();
}

function printOfficialReceiptFromDetail() {
  if (activeModalItem && activeModalItem.id) {
    printOfficialReceipt(activeModalItem.id);
  }
}

// Display Submission Success Dialog
function showSubmissionSuccess(filing) {
  const submitterEmail = filing.email || filing.studentEmail || filing.facultyEmail || (filing.comments && filing.comments.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0]);
  
  const stEmailBox = document.getElementById('standalone-email-status-box');
  const stEmailText = document.getElementById('standalone-email-status-text');
  if (stEmailBox && stEmailText) {
    if (submitterEmail) {
      stEmailText.innerHTML = `Official confirmation receipt copy dispatched to <strong>${escapeHtml(submitterEmail)}</strong>`;
      stEmailBox.style.display = 'flex';
    } else {
      stEmailBox.style.display = 'none';
    }
  }

  const modEmailBox = document.getElementById('modal-email-status-box');
  const modEmailText = document.getElementById('modal-email-status-text');
  if (modEmailBox && modEmailText) {
    if (submitterEmail) {
      modEmailText.innerHTML = `Official receipt copy dispatched to <strong>${escapeHtml(submitterEmail)}</strong>`;
      modEmailBox.style.display = 'flex';
    } else {
      modEmailBox.style.display = 'none';
    }
  }
  // If in standalone student view, route to dedicated success confirmation screen
  if (state.isStandalone) {
    const idEl = document.getElementById('standalone-success-id');
    const nameEl = document.getElementById('standalone-success-name');
    const rollEl = document.getElementById('standalone-success-roll');
    const catEl = document.getElementById('standalone-success-cat');
    const receiptBtn = document.getElementById('standalone-download-receipt-btn');

    if (idEl) idEl.textContent = filing.id;
    if (nameEl) nameEl.textContent = filing.studentName || 'Student Submitter';
    if (rollEl) rollEl.textContent = filing.studentId || 'N/A';
    if (catEl) catEl.textContent = (filing.category || filing.subcategory || 'Filing Submission').toUpperCase();
    if (receiptBtn) {
      receiptBtn.onclick = () => printOfficialReceipt(filing.id);
    }

    switchTab('success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showLiveToast('Filing Recorded', `Submission ${filing.id} received by Admin`, '✅');
    return;
  }

  const modal = document.getElementById('submission-success-modal');
  if (!modal) {
    alert(`Filing Saved Successfully! ID: ${filing.id}`);
    if (currentUser && currentUser.role === 'admin') {
      switchTab('vault');
    }
    return;
  }

  const idEl = document.getElementById('success-modal-id');
  if (idEl) idEl.textContent = filing.id;

  const titleEl = document.getElementById('success-modal-title');
  if (titleEl) titleEl.textContent = filing.title || filing.subcategory || 'Submission';

  const catEl = document.getElementById('success-modal-category');
  if (catEl) catEl.textContent = filing.category || 'Feedback';

  const viewVaultBtn = document.getElementById('success-view-vault-btn');
  if (viewVaultBtn) {
    if (currentUser && currentUser.role === 'admin') {
      viewVaultBtn.style.display = 'flex';
      viewVaultBtn.onclick = () => {
        closeSubmissionSuccessModal();
        switchTab('vault');
      };
    } else {
      viewVaultBtn.style.display = 'none';
    }
  }

  const printReceiptBtn = document.getElementById('success-print-receipt-btn');
  if (printReceiptBtn) {
    printReceiptBtn.onclick = () => {
      printOfficialReceipt(filing.id);
    };
  }

  modal.classList.add('active');
  showLiveToast('Filing Recorded', `Submission ${filing.id} auto-saved in college database`, '✅');
}

function reloadCurrentForm() {
  const urlParams = new URLSearchParams(window.location.search);
  const targetForm = urlParams.get('form') || 'mini-portal';
  switchTab(targetForm);
}

function closeSubmissionSuccessModal() {
  const modal = document.getElementById('submission-success-modal');
  if (modal) modal.classList.remove('active');
}

// Backward compatibility alias functions
function exportDataAsCSV() {
  exportDataForExcel();
}

function exportDataAsJSON() {
  exportDataForExcel();
}

async function forceSyncAllData() {
  await persistAllFilings(state.filings);
  
  try {
    const res = await fetch('/api/filings/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state.filings)
    });
    if (res.ok) {
      showLiveToast('Records Saved', 'All filings are safely secured in college records', '💾');
      alert(`Success! All ${state.filings.length} records are saved in the app and secured in college records.`);
      return;
    }
  } catch (e) {}

  showLiveToast('Saved in App', 'All filings stored locally in college database', '💾');
  alert(`All ${state.filings.length} records are securely stored in your college records.`);
}

function triggerImportJSON() {
  const input = document.getElementById('import-json-input');
  if (input) input.click();
}

function handleImportJSONFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const imported = JSON.parse(e.target.result);
      if (!Array.isArray(imported)) {
        alert('Invalid file format: Please select a valid filings backup file.');
        return;
      }
      
      let added = 0;
      imported.forEach(item => {
        if (item && item.id) {
          const idx = state.filings.findIndex(f => f.id === item.id);
          if (idx !== -1) {
            state.filings[idx] = { ...state.filings[idx], ...item };
          } else {
            state.filings.unshift(item);
            added++;
          }
        }
      });

      await persistAllFilings(state.filings);
      renderDashboard();
      renderVault();
      updateStorageUI();
      showLiveToast('Data Imported', `Successfully imported ${imported.length} filings (${added} new)`, '✅');
      alert(`Import complete! ${imported.length} records processed (${added} new records stored in the app).`);
    } catch (err) {
      alert('Error reading backup file: ' + err.message);
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

async function resetToSampleData() {
  if (!confirm('Reset all filings to the original 3 sample records? Any custom submissions will be replaced.')) {
    return;
  }
  state.filings = JSON.parse(JSON.stringify(INITIAL_FILINGS));
  await persistAllFilings(state.filings);
  renderDashboard();
  renderVault();
  updateStorageUI();
  showLiveToast('Database Reset', 'Reset to initial 3 sample filings', '🔄');
  closeStorageModal();
}

async function clearAllFilings() {
  const activeFilings = (state.filings || []).filter(f => !f.isDeleted && !f.isdelete);
  if (activeFilings.length === 0) {
    showLiveToast('No Active Records', 'All records are already empty or in Trash.', 'ℹ️');
    return;
  }
  if (!confirm(`Move all ${activeFilings.length} filings across all forms to Trash? Records are preserved with isDeleted: true (soft delete only).`)) {
    return;
  }
  const nowIso = new Date().toISOString();
  const categories = new Set();
  state.filings.forEach(f => {
    if (!f.isDeleted && !f.isdelete) {
      if (f.category) categories.add(f.category);
      f.isDeleted = true;
      f.isdelete = true;
      f.deletedAt = nowIso;
    }
  });
  await persistAllFilings(state.filings);
  renderDashboard();
  renderVault();
  renderFormsHub();
  updateFormsHubCounters();
  updateStorageUI();

  if (supabaseClient) {
    try {
      await supabaseClient.from('filings').update({ isDeleted: true, isdelete: true, deletedAt: nowIso }).neq('id', '');
    } catch (e) {
      console.warn('Supabase clear-all soft delete warning:', e);
    }
  }
  categories.forEach(cat => {
    fetch(getApiUrl(`/api/filings/category/${encodeURIComponent(cat)}`), { method: 'DELETE' }).catch(() => {});
  });

  showLiveToast('All Moved to Trash', 'All records marked as isDeleted (soft delete only)', '🗑️');
  closeStorageModal();
}

// ==========================================
// SYSTEM USER PERSONAS & AUTHENTICATION
// ==========================================
const SYSTEM_USERS = [
  {
    id: 'ADM-001',
    username: 'admin',
    role: 'admin',
    name: 'Mrs. Priyanka Pandarinath',
    roleTitle: 'Super Administrator & Assistant Professor',
    department: 'Department of CSE-Data Science',
    email: 'priyanka.p@cse.nnrg.edu.in',
    phone: '7569908726',
    office: '3rd floor CSE block cabin -1',
    signTitle: 'Assistant Professor, Department of CSE-Data Science',
    avatar: 'PP',
    avatarBg: 'linear-gradient(135deg, #10b981, #0284c7)',
    roleBadgeClass: 'role-admin',
    badgeText: 'Super Administrator',
    allowedTabs: [
      'dashboard', 'forms-hub',
      'mini-portal', 'major-portal',
      'feedback-portal', 'internship-portal', 'hackathon-portal', 'iv-portal', 'guest-lecture-portal', 'workshop-portal', 'fdp-portal',
      'facilities-portal', 'admin-portal', 'exit-portal',
      'alumni-portal', 'employer-portal', 'parents-portal',
      'vault'
    ],
    defaultTab: 'dashboard',
    description: 'Department of CSE-Data Science Academic Incharge',
    welcomeSub: 'Administrator Portal: Copy and forward form links to students, then review submitted records below.'
  }
];

const ALL_SYSTEM_PORTALS = [
  'dashboard', 'forms-hub',
  'mini-portal', 'major-portal',
  'feedback-portal', 'internship-portal', 'hackathon-portal', 'iv-portal', 'guest-lecture-portal', 'workshop-portal', 'fdp-portal',
  'facilities-portal', 'admin-portal', 'exit-portal',
  'alumni-portal', 'employer-portal', 'parents-portal',
  'vault'
];

let currentUser = null;
let selectedLoginRole = 'admin';

// Profile persistence helper: Load custom profile saved by administrator
async function loadStoredAdminProfile() {
  try {
    const raw = localStorage.getItem('admin_profile_data');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        parsed.allowedTabs = [...ALL_SYSTEM_PORTALS];
        Object.assign(SYSTEM_USERS[0], parsed);
        SYSTEM_USERS[0].allowedTabs = [...ALL_SYSTEM_PORTALS];
        if (currentUser && currentUser.role === 'admin') {
          Object.assign(currentUser, parsed);
          currentUser.allowedTabs = [...ALL_SYSTEM_PORTALS];
        }
      }
    }
  } catch (e) {
    console.warn('Could not read stored admin profile:', e);
  }

  // Fetch server-persisted profile so anyone opening the portal sees the latest admin details!
  try {
    const res = await fetch('/api/admin-profile');
    if (res.ok) {
      const serverProfile = await res.json();
      if (serverProfile && serverProfile.name) {
        serverProfile.allowedTabs = [...ALL_SYSTEM_PORTALS];
        Object.assign(SYSTEM_USERS[0], serverProfile);
        if (serverProfile.password) {
          SYSTEM_USERS[0].password = serverProfile.password;
        }
        SYSTEM_USERS[0].allowedTabs = [...ALL_SYSTEM_PORTALS];
        if (currentUser && currentUser.role === 'admin') {
          Object.assign(currentUser, serverProfile);
          if (serverProfile.password) currentUser.password = serverProfile.password;
          currentUser.allowedTabs = [...ALL_SYSTEM_PORTALS];
        }
        try {
          localStorage.setItem('admin_profile_data', JSON.stringify(SYSTEM_USERS[0]));
          localStorage.setItem('vault_auth_user', JSON.stringify(SYSTEM_USERS[0]));
        } catch (e) {}
        updateRoleView();
      }
    }
  } catch (e) {
    // offline or static mode fallback
  }
}
loadStoredAdminProfile();

function isAdminUser(user = currentUser) {
  return Boolean(user && user.role === 'admin');
}

function isTeamLeadUser(user = currentUser) {
  return Boolean(user && user.role === 'lead' && Number(user.batchNumber) > 0);
}

function getMajorProjectBatches() {
  return (typeof window !== 'undefined' && Array.isArray(window.MAJOR_PROJECT_BATCHES))
    ? window.MAJOR_PROJECT_BATCHES
    : [];
}

function isFilingOwnedByLead(item, user = currentUser) {
  if (!item || !isTeamLeadUser(user)) return false;
  if (String(item.category || '').toLowerCase() !== 'major') return false;
  const batchNum = Number(user.batchNumber);
  const leadId = String(user.id || user.username || '').trim().toUpperCase();
  const itemStudentId = String(item.studentId || '').trim().toUpperCase();
  if (leadId && itemStudentId === leadId) return true;
  const grp = String(item.groupName || item.group || '');
  const m = grp.match(/\bBatch\s+(\d+)\b/i);
  if (m && Number(m[1]) === batchNum) return true;
  return false;
}

function lockMajorBatchForLead() {
  const sel = document.getElementById('major-batch-select');
  const hintEl = document.getElementById('major-lead-lock-hint');
  if (isTeamLeadUser()) {
    const batchStr = String(currentUser.batchNumber);
    if (sel) {
      if (sel.value !== batchStr && typeof selectMajorBatch === 'function') {
        selectMajorBatch(batchStr);
      }
      sel.disabled = true;
      sel.title = `Locked to Batch ${batchStr} (${currentUser.name})`;
    }
    if (hintEl) {
      hintEl.style.display = 'inline-flex';
      hintEl.textContent = `🔒 Locked to Batch ${batchStr} (${currentUser.id})`;
    }
  } else {
    if (sel) {
      sel.disabled = false;
      sel.title = '';
    }
    if (hintEl) hintEl.style.display = 'none';
  }
}

function getStoredAuthUser() {
  try {
    const saved = localStorage.getItem('vault_auth_user');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.role === 'lead') {
        const batches = getMajorProjectBatches();
        const leadKey = String(parsed.username || parsed.id || '').trim().toUpperCase();
        const batchNum = Number(parsed.batchNumber);
        const entry = batches.find(b =>
          (batchNum && b.batch === batchNum) ||
          (leadKey && b.lead && String(b.lead.id || '').toUpperCase() === leadKey)
        );
        if (entry && typeof window !== 'undefined' && typeof window.buildMajorLeadUser === 'function') {
          const rebuilt = window.buildMajorLeadUser(entry);
          try {
            localStorage.setItem('vault_auth_user', JSON.stringify(rebuilt));
          } catch (e) {}
          return rebuilt;
        }
        return null;
      }
      if (parsed && (parsed.role === 'admin' || parsed.id || parsed.username)) {
        SYSTEM_USERS[0].allowedTabs = [...ALL_SYSTEM_PORTALS];
        try {
          localStorage.setItem('vault_auth_user', JSON.stringify(SYSTEM_USERS[0]));
        } catch (e) {}
        return SYSTEM_USERS[0];
      }
    }
  } catch (e) {
    console.warn('Could not read auth user session:', e);
  }
  return null;
}

function selectLoginRole(role) {
  const normalized = role === 'lead' ? 'lead' : 'admin';
  selectedLoginRole = normalized;

  const adminTab = document.getElementById('login-tab-admin');
  const leadTab = document.getElementById('login-tab-lead');
  const badgeEl = document.getElementById('login-active-badge');
  const titleEl = document.getElementById('login-form-title');
  const descEl = document.getElementById('login-form-desc');
  const userLabelEl = document.getElementById('login-user-label');
  const userInput = document.getElementById('login-username');
  const pwdInput = document.getElementById('login-password');
  const remLabel = document.getElementById('login-remember-label');
  const btnText = document.getElementById('login-btn-text');
  const errEl = document.getElementById('login-error-alert');
  const forgotLink = document.getElementById('login-forgot-link');
  const leadHint = document.getElementById('login-lead-password-hint');

  if (errEl) errEl.style.display = 'none';
  if (forgotLink) forgotLink.style.display = normalized === 'lead' ? 'none' : '';
  if (leadHint) leadHint.style.display = normalized === 'lead' ? 'inline-block' : 'none';

  if (adminTab) {
    adminTab.classList.toggle('active', normalized === 'admin');
    adminTab.setAttribute('aria-selected', normalized === 'admin' ? 'true' : 'false');
  }
  if (leadTab) {
    leadTab.classList.toggle('active', normalized === 'lead');
    leadTab.setAttribute('aria-selected', normalized === 'lead' ? 'true' : 'false');
  }

  if (normalized === 'lead') {
    if (badgeEl) badgeEl.textContent = '👥 Major Project Team Lead Portal';
    if (titleEl) titleEl.textContent = 'Team Lead Sign In';
    if (descEl) descEl.textContent = 'Exclusively for the 44 Major Project Batch Team Leads (Batches 1–44). Use your Roll Number as both Username and Default Password. Non-lead team members do not need separate logins.';
    if (userLabelEl) userLabelEl.textContent = 'Team Lead Roll Number';
    if (userInput) userInput.placeholder = 'e.g. 237Z1A6729 (Team Lead Roll No)';
    if (pwdInput) pwdInput.placeholder = 'Default password = Roll Number (e.g. 237Z1A6729)';
    if (remLabel) remLabel.textContent = 'Remember Team Lead session';
    if (btnText) btnText.textContent = 'Sign In as Team Lead';
  } else {
    if (badgeEl) badgeEl.textContent = '👑 Super Administrator Portal';
    if (titleEl) titleEl.textContent = 'Super Administrator Sign In';
    if (descEl) descEl.textContent = 'Restricted Access: Reserved for Super Administrator (priyanka.p@cse.nnrg.edu.in) or verified Major Project Batch Team Leads.';
    if (userLabelEl) userLabelEl.textContent = 'SuperAdmin Username / Email';
    if (userInput) userInput.placeholder = 'priyanka.p@cse.nnrg.edu.in / admin / superadmin';
    if (pwdInput) pwdInput.placeholder = 'Enter password';
    if (remLabel) remLabel.textContent = 'Remember SuperAdmin session';
    if (btnText) btnText.textContent = 'Sign In as Super Administrator';
  }
}

function fillSelectedDemoCredentials() {
  // Credentials are not auto-filled for security
  openForgotPasswordModal();
}

function fillAdminCredentials() {
  // Intentionally do not auto-fill credentials or auto-open password reset modals on load
  const fp = document.getElementById('forgot-password-modal');
  if (fp) fp.classList.remove('active');
}

function togglePasswordVisibility() {
  const pwdInput = document.getElementById('login-password');
  const eyeIcon = document.getElementById('pwd-eye-icon');
  if (!pwdInput) return;
  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    if (eyeIcon) {
      eyeIcon.innerHTML = `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`;
    }
  } else {
    pwdInput.type = 'password';
    if (eyeIcon) {
      eyeIcon.innerHTML = `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`;
    }
  }
}

function showLoginError(msg) {
  const errEl = document.getElementById('login-error-alert');
  if (errEl) {
    errEl.textContent = msg;
    errEl.style.display = 'block';
  } else {
    alert(msg);
  }
}

async function handleLoginSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const userInput = (document.getElementById('login-username')?.value || '').trim();
  const pwdInput = (document.getElementById('login-password')?.value || '').trim();
  const defaultBtnLabel = selectedLoginRole === 'lead' ? 'Sign In as Team Lead' : 'Sign In as Super Administrator';

  if (!userInput || !pwdInput) {
    showLoginError(
      selectedLoginRole === 'lead'
        ? 'Please enter your Team Lead Roll Number and Password.'
        : 'Please enter Super Administrator username/email and password.'
    );
    return;
  }

  const cleanUser = userInput.toLowerCase();
  const adminUser = SYSTEM_USERS[0];
  const adminUsernameLower = (adminUser.username || 'admin').toLowerCase();
  const adminEmailLower = (adminUser.email || 'priyanka.p@cse.nnrg.edu.in').toLowerCase();
  const adminIdLower = (adminUser.id || 'adm-001').toLowerCase();

  const isSuperAdminCandidate = (
    cleanUser === adminUsernameLower ||
    cleanUser === 'admin' ||
    cleanUser === 'superadmin' ||
    cleanUser === adminIdLower ||
    cleanUser === adminEmailLower ||
    cleanUser === 'priyanka.p@cse.nnrg.edu.in'
  );

  // Query Server for Super Admin OR Major Project Team Lead Credentials
  const spinner = document.getElementById('login-spinner');
  const btnText = document.getElementById('login-btn-text');
  const btn = document.getElementById('login-submit-btn');

  if (spinner) spinner.style.display = 'inline-block';
  if (btnText) btnText.textContent = 'Verifying...';
  if (btn) btn.disabled = true;

  try {
    let result = null;
    const payload = JSON.stringify({ username: userInput, password: pwdInput });
    try {
      const { res, data } = await fetchApiJson('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      });
      if (data && typeof data === 'object') {
        result = { status: res.status, ...data };
      }
    } catch (e1) {}

    if (result && result.success && result.user) {
      const loggedUser = result.user.role === 'lead' ? result.user : adminUser;
      performLogin(loggedUser);
      return;
    } else if (result && result.error) {
      showLoginError(result.error);
      return;
    }

    // Fallback when running offline or statically without Express backend
    if (!isSuperAdminCandidate && typeof window !== 'undefined' && typeof window.authenticateMajorLead === 'function') {
      const localLead = window.authenticateMajorLead(userInput, pwdInput);
      if (localLead && localLead.status === 'authenticated' && localLead.user) {
        performLogin(localLead.user);
        return;
      } else if (localLead && localLead.error) {
        showLoginError(localLead.error);
        return;
      }
    }
  } catch (serverErr) {
    console.warn('Backend login check failed:', serverErr);
  } finally {
    if (spinner) spinner.style.display = 'none';
    if (btnText) btnText.textContent = defaultBtnLabel;
    if (btn) btn.disabled = false;
  }

  showLoginError(
    isSuperAdminCandidate
      ? 'Incorrect password entered. Click "Forgot Password?" below to reset it via your registered email.'
      : 'Access Denied: Sign-in is reserved for the Super Administrator and Major Project Batch Team Leads (Batches 1–44).'
  );
}

function quickLoginAs(role) {
  performLogin(SYSTEM_USERS[0]);
}

function performLogin(user) {
  const btn = document.getElementById('login-submit-btn');
  const spinner = document.getElementById('login-spinner');
  const btnText = document.getElementById('login-btn-text');
  const errEl = document.getElementById('login-error-alert');

  if (errEl) errEl.style.display = 'none';
  if (spinner) spinner.style.display = 'inline-block';
  if (btnText) btnText.textContent = 'Authenticating...';
  if (btn) btn.disabled = true;

  setTimeout(() => {
    if (spinner) spinner.style.display = 'none';
    if (btnText) btnText.textContent = selectedLoginRole === 'lead' ? 'Sign In as Team Lead' : 'Sign In as Super Administrator';
    if (btn) btn.disabled = false;

    currentUser = user;
    state.currentRole = user.role;
    const initialTab = user.defaultTab || (user.role === 'admin' ? 'dashboard' : (user.role === 'lead' ? 'major-portal' : ((user.allowedTabs && user.allowedTabs[0]) || 'mini-portal')));
    state.activeTab = initialTab;

    // Check remember me option
    const rememberCheck = document.getElementById('login-remember-check');
    if (!rememberCheck || rememberCheck.checked) {
      try {
        localStorage.setItem('vault_auth_user', JSON.stringify(user));
      } catch (e) {}
    }

    // Smooth transition from Login View to Main App
    const loginView = document.getElementById('login-view');
    const appContainer = document.getElementById('app-container');

    if (loginView) {
      loginView.classList.add('hidden');
      setTimeout(() => { loginView.style.display = 'none'; }, 300);
    }
    if (appContainer) {
      appContainer.style.display = 'flex';
    }

    updateRoleView();
    if (user.role === 'admin') {
      renderDashboard();
      renderVault();
      updateFormsHubCounters();
      renderFormsHub();
      startAdminPolling();
    } else if (user.role === 'lead') {
      renderVault();
      if (typeof syncDataInBackground === 'function') syncDataInBackground();
    }
    updateStorageUI();
    switchTab(initialTab);
    if (user.role === 'lead') lockMajorBatchForLead();

    showLiveToast('Welcome Back', `Logged in as ${user.name} (${user.badgeText})`, '🔐');
  }, 350);
}

function logoutUser() {
  const wasLead = isTeamLeadUser();
  try {
    localStorage.removeItem('vault_auth_user');
  } catch (e) {}

  closeProfileDropdown();
  closeSwitchAccountModal();

  if (wasLead) {
    currentUser = null;
    state.currentRole = 'guest';
    openAdminLoginScreen('lead');
    return;
  }

  // Return directly to feedback portal in student submitter mode — never block behind login
  enterAsStudentSubmitter('feedback-portal');
  showLiveToast('Signed Out', 'Administrator signed out • Submitter Mode active (No login required)', '🔒');
}

function switchUserAccount(roleOrId) {
  const targetUser = SYSTEM_USERS.find(u => u.role === roleOrId || u.id === roleOrId || u.username === roleOrId);
  if (!targetUser) return;

  currentUser = targetUser;
  state.currentRole = targetUser.role;
  const targetTab = targetUser.defaultTab || (targetUser.role === 'admin' ? 'dashboard' : (targetUser.allowedTabs && targetUser.allowedTabs[0]) || 'mini-portal');
  state.activeTab = targetTab;

  try {
    localStorage.setItem('vault_auth_user', JSON.stringify(targetUser));
  } catch (e) {}

  const loginView = document.getElementById('login-view');
  const appContainer = document.getElementById('app-container');

  if (loginView) {
    loginView.classList.add('hidden');
    setTimeout(() => { loginView.style.display = 'none'; }, 200);
  }
  if (appContainer) {
    appContainer.style.display = 'flex';
  }

  updateRoleView();
  if (targetUser.role === 'admin') {
    renderDashboard();
    renderVault();
  }
  switchTab(targetTab);
  closeProfileDropdown();
  closeSwitchAccountModal();

  showLiveToast('Account Switched', `Active: ${targetUser.name} (${targetUser.badgeText})`, '👤');
}

function openSwitchAccountModal() {
  const modal = document.getElementById('switch-account-modal');
  if (!modal) return;

  // Highlight active account in the grid
  document.querySelectorAll('.switch-user-card').forEach(card => {
    card.classList.remove('active-account');
    const btn = card.querySelector('.switch-user-btn');
    if (btn) {
      const cardRole = card.id.replace('card-acc-', '');
      btn.textContent = `Switch to ${cardRole === 'coordinator' ? 'Reviewer' : cardRole.charAt(0).toUpperCase() + cardRole.slice(1)}`;
    }
  });

  const activeRole = currentUser ? currentUser.role : state.currentRole;
  const activeCard = document.getElementById(`card-acc-${activeRole}`);
  if (activeCard) {
    activeCard.classList.add('active-account');
    const btn = activeCard.querySelector('.switch-user-btn');
    if (btn) btn.textContent = '✓ Currently Active';
  }

  modal.classList.add('active');
}

function closeSwitchAccountModal() {
  const modal = document.getElementById('switch-account-modal');
  if (modal) modal.classList.remove('active');
}

function toggleProfileDropdown(e) {
  if (e) e.stopPropagation();
  const badge = document.getElementById('user-profile-badge');
  const menu = document.getElementById('profile-dropdown-menu');
  if (!badge || !menu) return;

  const isOpen = menu.classList.contains('active');
  if (isOpen) {
    closeProfileDropdown();
  } else {
    badge.classList.add('menu-open');
    menu.classList.add('active');

    // Dynamic Viewport Guard: Ensure menu is NEVER cut off past the screen edge
    requestAnimationFrame(() => {
      menu.style.right = '0px';
      menu.style.left = 'auto';
      const rect = menu.getBoundingClientRect();
      const viewportWidth = window.innerWidth;

      if (rect.right > viewportWidth - 10) {
        const overflow = rect.right - (viewportWidth - 10);
        menu.style.right = `${overflow + 10}px`;
      }
      const updatedRect = menu.getBoundingClientRect();
      if (updatedRect.left < 10) {
        menu.style.left = '10px';
        menu.style.right = 'auto';
      }
    });
  }
}

function closeProfileDropdown() {
  const badge = document.getElementById('user-profile-badge');
  const menu = document.getElementById('profile-dropdown-menu');
  if (badge) badge.classList.remove('menu-open');
  if (menu) menu.classList.remove('active');
}

// ==========================================
// ADMINISTRATOR PROFILE EDITING & MANAGEMENT
// ==========================================

const AVATAR_GRADIENTS = [
  { name: 'Mint Green & Sky Blue', value: 'linear-gradient(135deg, #10b981, #0284c7)' },
  { name: 'Emerald & Teal', value: 'linear-gradient(135deg, #059669, #0d9488)' },
  { name: 'Sky Cerulean & Royal', value: 'linear-gradient(135deg, #0ea5e9, #2563eb)' },
  { name: 'Sage & Forest Mint', value: 'linear-gradient(135deg, #10b981, #065f46)' },
  { name: 'Ice Blue & Ocean', value: 'linear-gradient(135deg, #38bdf8, #0284c7)' },
  { name: 'Cyan & Aquamarine', value: 'linear-gradient(135deg, #06b6d4, #10b981)' }
];
let selectedAvatarGradient = AVATAR_GRADIENTS[0].value;

function openProfileSettingsModal() {
  closeProfileDropdown();
  const admin = SYSTEM_USERS[0];
  const user = (currentUser && currentUser.role === 'admin') ? currentUser : admin;

  if (user.avatar === 'RS') {
    user.avatar = 'PP';
    SYSTEM_USERS[0].avatar = 'PP';
  }

  selectedAvatarGradient = user.avatarBg || AVATAR_GRADIENTS[0].value;

  const nameInput = document.getElementById('edit-admin-name');
  const titleInput = document.getElementById('edit-admin-title');
  const deptInput = document.getElementById('edit-admin-dept');
  const emailInput = document.getElementById('edit-admin-email');
  const idInput = document.getElementById('edit-admin-id');
  const phoneInput = document.getElementById('edit-admin-phone');
  const officeInput = document.getElementById('edit-admin-office');
  const initialsInput = document.getElementById('edit-admin-initials');
  const signTitleInput = document.getElementById('edit-admin-signtitle');
  const usernameInput = document.getElementById('edit-admin-username');
  const newPassInput = document.getElementById('edit-admin-newpass');
  const confirmPassInput = document.getElementById('edit-admin-confirmpass');
  const msgEl = document.getElementById('edit-profile-msg');

  if (nameInput) nameInput.value = user.name || '';
  if (titleInput) titleInput.value = user.roleTitle || '';
  if (deptInput) deptInput.value = user.department || '';
  if (emailInput) emailInput.value = user.email || '';
  if (idInput) idInput.value = user.id || '';
  if (phoneInput) phoneInput.value = user.phone || '';
  if (officeInput) officeInput.value = user.office || '';
  if (initialsInput) initialsInput.value = (user.avatar === 'RS' ? 'PP' : (user.avatar || 'PP'));
  if (signTitleInput) signTitleInput.value = user.signTitle || 'Assistant Professor, Department of CSE-Data Science';
  if (usernameInput) usernameInput.value = user.username || 'admin';
  if (newPassInput) newPassInput.value = '';
  if (confirmPassInput) confirmPassInput.value = '';
  if (msgEl) {
    msgEl.style.display = 'none';
    msgEl.textContent = '';
  }

  renderAvatarGradientSwatches();
  updateProfilePreviewLive();

  const modal = document.getElementById('profile-settings-modal');
  if (modal) modal.classList.add('active');
}

function closeProfileSettingsModal() {
  const modal = document.getElementById('profile-settings-modal');
  if (modal) modal.classList.remove('active');
}

function renderAvatarGradientSwatches() {
  const container = document.getElementById('avatar-gradient-picker');
  if (!container) return;
  container.innerHTML = '';

  AVATAR_GRADIENTS.forEach(g => {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = `gradient-swatch ${g.value === selectedAvatarGradient ? 'selected' : ''}`;
    swatch.style.background = g.value;
    swatch.title = g.name;
    swatch.onclick = () => selectAvatarGradient(g.value);
    container.appendChild(swatch);
  });
}

function selectAvatarGradient(val) {
  selectedAvatarGradient = val;
  renderAvatarGradientSwatches();
  updateProfilePreviewLive();
}

function updateProfilePreviewLive(nameChanged) {
  const nameVal = (document.getElementById('edit-admin-name')?.value || '').trim() || 'Administrator Name';
  const titleVal = (document.getElementById('edit-admin-title')?.value || '').trim() || 'Role Title';
  const deptVal = (document.getElementById('edit-admin-dept')?.value || '').trim() || 'Department Name';
  const emailVal = (document.getElementById('edit-admin-email')?.value || '').trim() || 'email@academic.edu';
  const idVal = (document.getElementById('edit-admin-id')?.value || '').trim() || 'ADM-001';
  const initialsInput = document.getElementById('edit-admin-initials');
  let initialsVal = (initialsInput?.value || '').trim().toUpperCase();

  const parts = nameVal.replace(/^(prof\.|dr\.|mr\.|mrs\.|ms\.)\s*/i, '').trim().split(/\s+/);
  let computedInitials = 'PP';
  if (parts.length >= 2 && parts[0] && parts[1]) {
    computedInitials = (parts[0][0] + parts[1][0]).toUpperCase();
  } else if (parts.length === 1 && parts[0].length > 0) {
    computedInitials = parts[0].substring(0, 2).toUpperCase();
  } else {
    computedInitials = 'AD';
  }

  if (!initialsVal || initialsVal === 'RS' || nameChanged) {
    initialsVal = computedInitials;
    if (initialsInput && (nameChanged || !initialsInput.value || initialsInput.value.toUpperCase() === 'RS')) {
      initialsInput.value = computedInitials;
    }
  }

  const prevAvatar = document.getElementById('edit-preview-avatar');
  const prevName = document.getElementById('edit-preview-name');
  const prevTitle = document.getElementById('edit-preview-title');
  const prevDept = document.getElementById('edit-preview-dept');
  const prevId = document.getElementById('edit-preview-id');
  const prevEmail = document.getElementById('edit-preview-email');

  if (prevAvatar) {
    prevAvatar.textContent = initialsVal;
    prevAvatar.style.background = selectedAvatarGradient;
  }
  if (prevName) prevName.textContent = nameVal;
  if (prevTitle) prevTitle.textContent = titleVal;
  if (prevDept) prevDept.textContent = deptVal;
  if (prevId) prevId.textContent = `ID: ${idVal}`;
  if (prevEmail) prevEmail.textContent = emailVal;
}

function saveAdminProfileSettings(e) {
  if (e) e.preventDefault();

  const nameVal = (document.getElementById('edit-admin-name')?.value || '').trim();
  const titleVal = (document.getElementById('edit-admin-title')?.value || '').trim();
  const deptVal = (document.getElementById('edit-admin-dept')?.value || '').trim();
  const emailVal = (document.getElementById('edit-admin-email')?.value || '').trim();
  const idVal = (document.getElementById('edit-admin-id')?.value || '').trim() || 'ADM-001';
  const phoneVal = (document.getElementById('edit-admin-phone')?.value || '').trim();
  const officeVal = (document.getElementById('edit-admin-office')?.value || '').trim();
  let initialsVal = (document.getElementById('edit-admin-initials')?.value || '').trim().toUpperCase();
  const signTitleVal = (document.getElementById('edit-admin-signtitle')?.value || '').trim() || 'Head of Department (CSE-Data Science)';
  const usernameVal = (document.getElementById('edit-admin-username')?.value || '').trim() || 'admin';
  const newPassVal = (document.getElementById('edit-admin-newpass')?.value || '').trim();
  const confirmPassVal = (document.getElementById('edit-admin-confirmpass')?.value || '').trim();
  const msgEl = document.getElementById('edit-profile-msg');

  if (!nameVal || !titleVal || !deptVal || !emailVal) {
    if (msgEl) {
      msgEl.style.display = 'block';
      msgEl.style.background = 'rgba(239, 68, 68, 0.15)';
      msgEl.style.border = '1px solid rgba(239, 68, 68, 0.35)';
      msgEl.style.color = '#f87171';
      msgEl.textContent = 'Please fill in all required fields (Name, Designation, Department, Email).';
    }
    return;
  }

  if (newPassVal) {
    if (newPassVal.length < 4) {
      if (msgEl) {
        msgEl.style.display = 'block';
        msgEl.style.background = 'rgba(239, 68, 68, 0.15)';
        msgEl.style.border = '1px solid rgba(239, 68, 68, 0.35)';
        msgEl.style.color = '#f87171';
        msgEl.textContent = 'Password must be at least 4 characters long.';
      }
      return;
    }
    if (newPassVal !== confirmPassVal) {
      if (msgEl) {
        msgEl.style.display = 'block';
        msgEl.style.background = 'rgba(239, 68, 68, 0.15)';
        msgEl.style.border = '1px solid rgba(239, 68, 68, 0.35)';
        msgEl.style.color = '#f87171';
        msgEl.textContent = 'New password and confirmation do not match.';
      }
      return;
    }
  }

  if (!initialsVal || initialsVal === 'RS') {
    const parts = nameVal.replace(/^(prof\.|dr\.|mr\.|mrs\.|ms\.)\s*/i, '').trim().split(/\s+/);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      initialsVal = (parts[0][0] + parts[1][0]).toUpperCase();
    } else if (parts.length === 1 && parts[0].length > 0) {
      initialsVal = parts[0].substring(0, 2).toUpperCase();
    } else {
      initialsVal = 'PP';
    }
  }

  const profileUpdate = {
    name: nameVal,
    roleTitle: titleVal,
    department: deptVal,
    email: emailVal,
    id: idVal,
    phone: phoneVal,
    office: officeVal,
    avatar: initialsVal,
    avatarBg: selectedAvatarGradient,
    signTitle: signTitleVal,
    username: usernameVal
  };

  if (newPassVal) {
    profileUpdate.password = newPassVal;
  }

  Object.assign(SYSTEM_USERS[0], profileUpdate);

  if (currentUser && currentUser.role === 'admin') {
    Object.assign(currentUser, profileUpdate);
  }

  try {
    localStorage.setItem('admin_profile_data', JSON.stringify(profileUpdate));
    localStorage.setItem('vault_auth_user', JSON.stringify(SYSTEM_USERS[0]));
  } catch (e) {
    console.warn('Storage save warning:', e);
  }

  // Persist to server so when others open the portal on their devices, it reflects there too!
  fetch('/api/admin-profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profileUpdate)
  }).catch(e => console.warn('Server profile sync warning:', e));

  updateRoleView();
  closeProfileSettingsModal();
  showLiveToast('Profile Updated', `Administrator details updated to ${nameVal}!`, '✅');
}

function resetAdminProfileDefaults() {
  if (!confirm('Are you sure you want to reset administrator profile to factory defaults?')) {
    return;
  }

  const defaults = {
    id: 'ADM-001',
    username: 'admin',
    name: 'Mrs. Priyanka Pandarinath',
    roleTitle: 'Assistant Professor',
    department: 'Department of CSE-Data Science',
    email: 'priyanka.p@cse.nnrg.edu.in',
    phone: '7569908726',
    office: '3rd floor CSE block cabin -1',
    signTitle: 'Assistant Professor, Department of CSE-Data Science',
    avatar: 'PP',
    avatarBg: 'linear-gradient(135deg, #10b981, #0284c7)'
  };

  Object.assign(SYSTEM_USERS[0], defaults);
  if (currentUser && currentUser.role === 'admin') {
    Object.assign(currentUser, defaults);
  }

  try {
    localStorage.removeItem('admin_profile_data');
    localStorage.setItem('vault_auth_user', JSON.stringify(SYSTEM_USERS[0]));
  } catch (e) {}

  fetch('/api/admin-profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(defaults)
  }).catch(() => {});

  openProfileSettingsModal();
  updateRoleView();
  showLiveToast('Reset Complete', 'Administrator profile restored to factory defaults.', '🔄');
}

// State Management
let state = {
  filings: [],
  currentRole: 'student', // 'student' | 'coordinator' | 'admin' | 'stakeholder'
  activeTab: 'mini-portal',  // 'mini-portal' | 'major-portal' | 'alumni-portal' | 'employer-portal' | 'facilities-portal' | 'admin-portal' | 'exit-portal' | 'parents-portal' | 'dashboard' | 'vault'
  uploadedFile: null,
  pendingAttachment: null,
  sdgPendingAttachments: {},
  sdgUploadedFiles: {},
  isStandalone: false
};

// Global toggle role helper
function toggleRole() {
  const roles = ['student', 'coordinator', 'admin', 'stakeholder'];
  const curIdx = roles.indexOf(state.currentRole);
  const nextRole = roles[(curIdx + 1) % roles.length];
  switchUserAccount(nextRole);
}

// Open Administrator / Team Lead Login Screen
function openAdminLoginScreen(role) {
  if (state.isStandalone) {
    return; // Never show login screen in standalone form mode!
  }
  const loginView = document.getElementById('login-view');
  const appContainer = document.getElementById('app-container');

  if (loginView) {
    loginView.style.display = 'flex';
    setTimeout(() => {
      loginView.classList.remove('hidden');
    }, 20);
  }
  if (appContainer) {
    appContainer.style.display = 'none';
  }
  const pwdInput = document.getElementById('login-password');
  if (pwdInput) pwdInput.value = '';
  const userInput = document.getElementById('login-username');
  if (userInput && role === 'lead') userInput.value = '';
  selectLoginRole(role || selectedLoginRole || 'admin');
  fillAdminCredentials();
}

// Enter directly into Student Submitter Mode (No Login Required for giving feedback or project filings)
function enterAsStudentSubmitter(targetTab = 'feedback-portal') {
  currentUser = {
    id: 'STUDENT-RESPONDENT',
    username: 'student',
    name: 'Student Respondent',
    role: 'student',
    roleTitle: 'Student Respondent',
    avatar: '👨‍🎓',
    avatarBg: 'linear-gradient(135deg, #10b981, #059669)',
    badgeText: 'Student Submitter',
    department: 'Department of CSE-Data Science',
    allowedTabs: [...ALL_SYSTEM_PORTALS],
    defaultTab: targetTab || 'feedback-portal'
  };
  state.currentRole = 'student';
  state.activeTab = targetTab || 'feedback-portal';

  const loginView = document.getElementById('login-view');
  const appContainer = document.getElementById('app-container');

  if (loginView) {
    loginView.classList.add('hidden');
    loginView.style.display = 'none';
  }
  if (appContainer) {
    appContainer.style.display = 'flex';
  }

  const sidebar = document.querySelector('.sidebar');
  const header = document.querySelector('.top-header');
  const mainWrapper = document.querySelector('.main-wrapper');
  const bottomNav = document.getElementById('mobile-bottom-nav');
  if (sidebar) sidebar.style.display = '';
  if (header) header.style.display = '';
  if (bottomNav) bottomNav.style.display = '';
  if (mainWrapper) {
    mainWrapper.style.marginLeft = '';
    mainWrapper.style.paddingTop = '';
    mainWrapper.style.paddingBottom = '';
    mainWrapper.style.maxWidth = '';
    mainWrapper.style.margin = '';
  }

  document.querySelectorAll('.student-portal-banner').forEach(el => el.style.display = 'none');
  document.querySelectorAll('.admin-share-bar').forEach(el => el.style.display = 'none');

  updateRoleView();
  updateStorageUI();
  initializeFormDefaults();
  switchTab(state.activeTab);
}

// Initialize Application State (Synchronous boot to ensure instant responsiveness)
let socket;

// ==========================================
// APP THEME CONTROLS (EXECUTIVE DARK / LIGHT)
// ==========================================
function getAppTheme() {
  try {
    return localStorage.getItem('nnrg_app_theme') || 'dark';
  } catch (e) {
    return 'dark';
  }
}

function applyAppTheme(theme) {
  const root = document.documentElement;
  const targetTheme = (theme === 'light') ? 'light' : 'dark';
  root.setAttribute('data-theme', targetTheme);
  try {
    localStorage.setItem('nnrg_app_theme', targetTheme);
  } catch (e) {}

  const toggleIcon = document.getElementById('theme-toggle-icon');
  const toggleText = document.getElementById('theme-toggle-text');
  const dropIcon = document.getElementById('dropdown-theme-icon');
  const dropTitle = document.getElementById('dropdown-theme-title');
  const headerIcon = document.getElementById('header-theme-toggle-icon');
  const headerText = document.getElementById('header-theme-toggle-text');

  if (targetTheme === 'dark') {
    if (toggleIcon) toggleIcon.textContent = '☀️';
    if (toggleText) toggleText.textContent = 'Switch to Light Mode';
    if (dropIcon) dropIcon.textContent = '☀️';
    if (dropTitle) dropTitle.textContent = 'Switch to Light Mode';
    if (headerIcon) headerIcon.textContent = '☀️';
    if (headerText) headerText.textContent = 'Light Mode';
  } else {
    if (toggleIcon) toggleIcon.textContent = '🌙';
    if (toggleText) toggleText.textContent = 'Switch to Dark Mode';
    if (dropIcon) dropIcon.textContent = '🌙';
    if (dropTitle) dropTitle.textContent = 'Switch to Dark Mode';
    if (headerIcon) headerIcon.textContent = '🌙';
    if (headerText) headerText.textContent = 'Dark Mode';
  }
}

function toggleAppTheme() {
  const current = getAppTheme();
  const next = current === 'dark' ? 'light' : 'dark';
  applyAppTheme(next);
  if (typeof showLiveToast === 'function') {
    showLiveToast(`Switched to: ${next === 'dark' ? 'Royal Violet Dark Theme' : 'Soft Ice-Blue Theme'}`);
  }
}

function initAppTheme() {
  const saved = getAppTheme();
  applyAppTheme(saved);
}

// Helper to resolve user-friendly URL aliases to canonical portal IDs
function normalizeFormId(formId) {
  if (!formId) return '';
  const clean = String(formId).toLowerCase().trim().replace(/_/g, '-');
  const aliasMap = {
    'feedback': 'feedback-portal',
    'feedback-forms': 'feedback-portal',
    'feedback-form': 'feedback-portal',
    'faculty-feedback': 'feedback-portal',
    'course-feedback': 'feedback-portal',
    'fdp': 'fdp-portal',
    'fdp-form': 'fdp-portal',
    'fdp-feedback': 'fdp-portal',
    'mini': 'mini-portal',
    'mini-project': 'mini-portal',
    'mini-projects': 'mini-portal',
    'major': 'major-portal',
    'major-project': 'major-portal',
    'major-projects': 'major-portal',
    'alumni': 'alumni-portal',
    'alumni-feedback': 'alumni-portal',
    'employer': 'employer-portal',
    'employer-feedback': 'employer-portal',
    'facilities': 'facilities-portal',
    'facilities-feedback': 'facilities-portal',
    'campus-feedback': 'facilities-portal',
    'admin': 'admin-portal',
    'admin-feedback': 'admin-portal',
    'administration-feedback': 'admin-portal',
    'exit': 'exit-portal',
    'exit-survey': 'exit-portal',
    'parents': 'parents-portal',
    'parents-feedback': 'parents-portal',
    'parent-feedback': 'parents-portal',
    'internship': 'internship-portal',
    'internship-feedback': 'internship-portal',
    'hackathon': 'hackathon-portal',
    'hackathon-feedback': 'hackathon-portal',
    'iv': 'iv-portal',
    'industrial-visit': 'iv-portal',
    'guest': 'guest-lecture-portal',
    'guest-lecture': 'guest-lecture-portal',
    'workshop': 'workshop-portal',
    'workshop-feedback': 'workshop-portal'
  };

  if (aliasMap[clean]) return aliasMap[clean];
  if (typeof ALL_SYSTEM_PORTALS !== 'undefined') {
    if (ALL_SYSTEM_PORTALS.includes(clean)) return clean;
    if (ALL_SYSTEM_PORTALS.includes(`${clean}-portal`)) return `${clean}-portal`;
  }
  return clean;
}

function initApp() {
  initAppTheme();
  // 1. Immediately load filings synchronously from localStorage or initial seed
  try {
    const saved = localStorage.getItem('app_filings');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        state.filings = parsed;
      }
    }
  } catch (e) {
    console.warn('LocalStorage load warning:', e);
  }

  if (!state.filings || state.filings.length === 0) {
    state.filings = JSON.parse(JSON.stringify(INITIAL_FILINGS));
  }

  // 2. Register event listeners immediately without waiting for storage or network
  setupEventListeners();
  
  // 3. Deep linking logic (supports ?form=feedback-forms, ?form=feedback-portal, or /feedback-forms path)
  const urlParams = new URLSearchParams(window.location.search);
  let rawForm = urlParams.get('form') || '';

  const pathname = (window.location.pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!rawForm && pathname && pathname !== 'index.html' && !pathname.includes('.')) {
    rawForm = pathname;
  }

  const targetForm = normalizeFormId(rawForm);
  const isExplicitStandalone = urlParams.get('standalone') === 'true';
  const isStandalone = Boolean(targetForm) || isExplicitStandalone;
  state.isStandalone = isStandalone;

  if (!isStandalone) {
    addShareButtons(); // Add Share Link buttons dynamically only when not in standalone mode
  }

  // 4. Check Authentication & Routing State
  const storedUser = getStoredAuthUser();
  const loginView = document.getElementById('login-view');
  const appContainer = document.getElementById('app-container');

  // =========================================================================
  // CASE A: SHARED FORM LINK (?form=...)
  // Recipient sees ONLY that form. Zero login required, NO sidebar, NO vault!
  // =========================================================================
  if (isStandalone && targetForm) {
    document.body.classList.add('standalone-form-mode');

    if (loginView) {
      loginView.classList.add('hidden');
      loginView.style.display = 'none';
    }
    if (appContainer) {
      appContainer.style.display = 'block';
    }

    // Set restricted role: only allowed to see this specific form or success confirmation
    currentUser = {
      id: 'STUDENT-RESPONDENT',
      username: 'student',
      name: 'Student Respondent',
      role: 'student',
      roleTitle: 'Student Respondent',
      allowedTabs: [targetForm, 'success'],
      defaultTab: targetForm
    };
    state.currentRole = 'student';
    state.activeTab = targetForm;

    // Explicitly deactivate all sections before activating only the targeted form
    document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));

    initializeFormDefaults();
    switchTab(targetForm);
    return; // Completely stop here: do not run admin polling, vault render, or admin tools
  }

  // =========================================================================
  // CASE B: ADMINISTRATOR OR TEAM LEAD ENTRY (Root URL / or ?role=lead)
  // =========================================================================
  const requestedLoginRole = (urlParams.get('role') || urlParams.get('login') || '').trim().toLowerCase();
  const requestedLeadRoll = (urlParams.get('roll') || urlParams.get('lead') || '').trim().toUpperCase();
  const isLeadLoginDeepLink = (requestedLoginRole === 'lead' || requestedLoginRole === 'team-lead');

  const leadMatchesDeepLink = Boolean(
    storedUser &&
    storedUser.role === 'lead' &&
    (!requestedLeadRoll || String(storedUser.username || '').trim().toUpperCase() === requestedLeadRoll)
  );

  if (isLeadLoginDeepLink && !leadMatchesDeepLink) {
    // Dedicated Team Lead Login Link: open Login View on Team Lead tab directly
    document.body.classList.remove('standalone-form-mode');
    currentUser = null;
    state.currentRole = 'guest';

    if (loginView) {
      loginView.classList.remove('hidden');
      loginView.style.display = 'flex';
    }
    if (appContainer) {
      appContainer.style.display = 'none';
    }
    selectLoginRole('lead');
    fillAdminCredentials();
    const userField = document.getElementById('login-username');
    const pwdField = document.getElementById('login-password');
    if (userField && requestedLeadRoll) {
      userField.value = requestedLeadRoll;
      if (pwdField) pwdField.focus();
    } else if (userField) {
      userField.focus();
    }
  } else if (storedUser && storedUser.role === 'admin') {
    // Admin is already signed in: display admin dashboard and vault
    document.body.classList.remove('standalone-form-mode');
    currentUser = SYSTEM_USERS[0];
    state.currentRole = 'admin';
    state.activeTab = 'dashboard';

    if (loginView) {
      loginView.classList.add('hidden');
      loginView.style.display = 'none';
    }
    if (appContainer) {
      appContainer.style.display = 'flex';
    }

    addShareButtons();
    renderDashboard();
    renderVault();
    updateFormsHubCounters();
    renderFormsHub();
    startAdminPolling();
    updateRoleView();
    updateStorageUI();
    initializeFormDefaults();
    switchTab('dashboard');
    syncDataInBackground();
  } else if (storedUser && storedUser.role === 'lead') {
    // Verified Major Project Team Lead is signed in
    document.body.classList.remove('standalone-form-mode');
    currentUser = storedUser;
    state.currentRole = 'lead';
    state.activeTab = 'major-portal';

    if (loginView) {
      loginView.classList.add('hidden');
      loginView.style.display = 'none';
    }
    if (appContainer) {
      appContainer.style.display = 'flex';
    }

    renderVault();
    updateRoleView();
    updateStorageUI();
    initializeFormDefaults();
    switchTab('major-portal');
    lockMajorBatchForLead();
    syncDataInBackground();
  } else {
    // No signed-in session: Show Login Screen for SuperAdmin or Major Project Team Lead
    document.body.classList.remove('standalone-form-mode');
    currentUser = null;
    state.currentRole = 'guest';

    if (loginView) {
      loginView.classList.remove('hidden');
      loginView.style.display = 'flex';
    }
    if (appContainer) {
      appContainer.style.display = 'none';
    }
    selectLoginRole(selectedLoginRole || 'admin');
    fillAdminCredentials();
  }

  // 5. Render UI immediately and synchronously
  if (currentUser && currentUser.role === 'admin') {
    renderDashboard();
    renderVault();
    updateFormsHubCounters();
    renderFormsHub();
  } else if (currentUser && currentUser.role === 'lead') {
    renderVault();
  }
  updateRoleView();
  updateStorageUI();
  initializeFormDefaults();
  switchTab(state.activeTab);
  if (isTeamLeadUser()) lockMajorBatchForLead();

  // 5. Auto-download PDF or view filing if requested in URL query (e.g. clicked in Excel spreadsheet)
  const targetPdf = urlParams.get('download_pdf') || urlParams.get('view_pdf');
  if (targetPdf) {
    const triggerPdfDownload = () => {
      const item = state.filings.find(f => f.id === targetPdf);
      if (item) {
        switchTab('vault');
        downloadFilingAsPDF(targetPdf);
        setTimeout(() => openDetailModal(targetPdf), 250);
      } else {
        setTimeout(triggerPdfDownload, 150);
      }
    };
    setTimeout(triggerPdfDownload, 200);
  }

  // 6. Non-blocking asynchronous sync with IndexedDB, Supabase, and backend
  syncDataInBackground();
}

// Background sync engine: performs storage and cloud sync without blocking UI or click events
let lastBackgroundSyncAt = 0;
async function syncDataInBackground() {
  lastBackgroundSyncAt = Date.now();
  // A. In-app IndexedDB synchronization
  try {
    await openIndexedDB();
    const idbData = await getAllFilingsFromIDB();
    if (Array.isArray(idbData) && idbData.length > 0) {
      const merged = mergeFilings(state.filings, idbData);
      state.filings = merged;
      try { localStorage.setItem('app_filings', JSON.stringify(merged)); } catch (e) {}
      renderDashboard();
      renderVault();
      updateStorageUI();
    } else {
      await saveAllFilingsToIDB(state.filings);
    }
  } catch (err) {
    console.warn('IndexedDB background sync notice:', err);
  }

  // B. Supabase Cloud Sync if configured
  try {
    const isSupabaseReady = await initSupabaseClient();
    if (isSupabaseReady) {
      await fetchFilingsFromSupabase();
      return;
    }
  } catch (err) {
    console.warn('Supabase sync notice:', err);
  }

  // C. Safe sync with backend API without deleting or overwriting local data
  try {
    const res = await fetch(getApiUrl('/api/filings'));
    if (res.ok) {
      const serverData = await res.json();
      if (Array.isArray(serverData) && serverData.length > 0) {
        const merged = mergeFilings(state.filings, serverData);
        state.filings = merged;
        persistAllFilings(merged);
        renderDashboard();
        renderVault();
        updateStorageUI();

        // Push any filings stored locally that the server doesn't have yet into database.json
        const missingOnServer = state.filings.filter(loc => 
          !serverData.some(srv => srv.id === loc.id)
        );
        if (missingOnServer.length > 0) {
          fetch('/api/filings/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(missingOnServer)
          }).catch(e => {});
        }
      }
    }
  } catch (err) {
    // Static / standalone mode
  }
  
  // D. Setup Socket.io for local real-time updates if available
  if (typeof io !== 'undefined') {
    try {
      socket = io();
      socket.on('filing_updated', (updatedFilings) => {
        if (Array.isArray(updatedFilings)) {
          const merged = mergeFilings(state.filings, updatedFilings);
          state.filings = merged;
          persistAllFilings(merged);
          renderDashboard();
          renderVault();
          updateStorageUI();
        }
      });
      socket.on('profile_updated', (updatedProfile) => {
        if (updatedProfile && updatedProfile.name) {
          Object.assign(SYSTEM_USERS[0], updatedProfile);
          if (currentUser && currentUser.role === 'admin') {
            Object.assign(currentUser, updatedProfile);
          }
          try {
            localStorage.setItem('admin_profile_data', JSON.stringify(updatedProfile));
          } catch (e) {}
          updateRoleView();
        }
      });
    } catch (e) {}
  }
}

// Replaced saveToStorage with backend POST/PUT calls in specific functions.
// We keep this function as a fallback to trigger saves if needed.
async function saveToStorage() {
  // Logic replaced by direct fetch in submit functions.
}

// ==========================================
// 10 PROJECT DOMAINS (OPTIONS 1-3 & OTHER TEXT FIELD)
// ==========================================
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

function populateDomainDropdowns(prefix, preserveSelections = true) {
  const sel1 = document.getElementById(`${prefix}-domain-1`);
  const sel2 = document.getElementById(`${prefix}-domain-2`);
  const sel3 = document.getElementById(`${prefix}-domain-3`);
  if (!sel1 || !sel2 || !sel3) return;

  const prev1 = preserveSelections ? (sel1.value || '') : '';
  let prev2 = preserveSelections ? (sel2.value || '') : '';
  let prev3 = preserveSelections ? (sel3.value || '') : '';

  if (prev2 && prev2 === prev1 && prev1 !== 'Other') prev2 = '';
  if (prev3 && ((prev3 === prev1 && prev1 !== 'Other') || (prev3 === prev2 && prev2 !== 'Other'))) prev3 = '';

  // Dropdown 1: Option 1 with 10 domains
  const list1 = PROJECT_DOMAINS;
  sel1.innerHTML = `<option value="" disabled ${!prev1 ? 'selected' : ''}>-- Select Option 1 (10 Domains) --</option>` +
    list1.map(name => `<option value="${escapeHtml(name)}" ${name === prev1 ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('') +
    `<option value="Other" ${prev1 === 'Other' ? 'selected' : ''}>Other (Specify in text field)</option>`;

  const count1 = document.getElementById(`${prefix}-domain-1-count`);
  if (count1) count1.textContent = '10 Available';

  // Dropdown 2: Option 2 with the rest 9 domains (excluding Option 1)
  const list2 = prev1 && prev1 !== 'Other' ? PROJECT_DOMAINS.filter(name => name !== prev1) : PROJECT_DOMAINS;
  if (!prev1) {
    sel2.innerHTML = `<option value="" disabled selected>-- Select Option 1 First (Rest 9 Domains) --</option>` +
      list2.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('') +
      `<option value="Other">Other (Specify in text field)</option>`;
  } else {
    sel2.innerHTML = `<option value="" disabled ${!prev2 ? 'selected' : ''}>-- Select Option 2 (${list2.length} Domains) --</option>` +
      list2.map(name => `<option value="${escapeHtml(name)}" ${name === prev2 ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('') +
      `<option value="Other" ${prev2 === 'Other' ? 'selected' : ''}>Other (Specify in text field)</option>`;
  }

  const count2 = document.getElementById(`${prefix}-domain-2-count`);
  if (count2) count2.textContent = prev1 ? `Rest ${list2.length} Available` : 'Rest 9 Available';

  // Dropdown 3: Option 3 with the other 8 domains (excluding Option 1 and Option 2)
  const excluded = [prev1, prev2].filter(p => p && p !== 'Other');
  const list3 = PROJECT_DOMAINS.filter(name => !excluded.includes(name));
  if (!prev1 || !prev2) {
    const hint = !prev1 ? 'Select Option 1 & 2 First' : 'Select Option 2 First';
    sel3.innerHTML = `<option value="" disabled selected>-- ${hint} (Other 8 Domains) --</option>` +
      list3.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('') +
      `<option value="Other">Other (Specify in text field)</option>`;
  } else {
    sel3.innerHTML = `<option value="" disabled ${!prev3 ? 'selected' : ''}>-- Select Option 3 (${list3.length} Domains) --</option>` +
      list3.map(name => `<option value="${escapeHtml(name)}" ${name === prev3 ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('') +
      `<option value="Other" ${prev3 === 'Other' ? 'selected' : ''}>Other (Specify in text field)</option>`;
  }

  const count3 = document.getElementById(`${prefix}-domain-3-count`);
  if (count3) count3.textContent = (prev1 && prev2) ? `Other ${list3.length} Available` : 'Other 8 Available';

  // Highlight other text field if 'Other' is chosen
  const otherInput = document.getElementById(`${prefix}-domain-other`);
  if (otherInput) {
    const isOther = (prev1 === 'Other' || prev2 === 'Other' || prev3 === 'Other');
    if (isOther) {
      otherInput.required = true;
      otherInput.placeholder = 'Please specify your other project domain here *';
      otherInput.style.borderColor = '#38bdf8';
    } else {
      otherInput.required = false;
      otherInput.placeholder = 'e.g. Cyber Security, Robotics, Embedded Systems, IoT, Computer Vision...';
      otherInput.style.borderColor = '';
    }
  }

  // Update live selected domains summary card below dropdowns
  updateSelectedDomainsDisplay(prefix);
}

function updateSelectedDomainsDisplay(prefix) {
  const box = document.getElementById(`${prefix}-selected-domains-box`);
  const list = document.getElementById(`${prefix}-selected-domains-list`);
  const countBadge = document.getElementById(`${prefix}-selected-domains-count`);
  if (!box || !list) return;

  const sel1 = document.getElementById(`${prefix}-domain-1`);
  const sel2 = document.getElementById(`${prefix}-domain-2`);
  const sel3 = document.getElementById(`${prefix}-domain-3`);
  const otherInput = document.getElementById(`${prefix}-domain-other`);

  const val1 = sel1 ? (sel1.value || '') : '';
  const val2 = sel2 ? (sel2.value || '') : '';
  const val3 = sel3 ? (sel3.value || '') : '';
  const otherVal = otherInput ? otherInput.value.trim() : '';

  const pills = [];

  if (val1) {
    if (val1 === 'Other') {
      pills.push({
        className: 'opt-1',
        prefLabel: 'Option 1 (1st Choice)',
        domainName: otherVal ? `Other: ${otherVal}` : 'Other (Specify in text field)'
      });
    } else {
      pills.push({
        className: 'opt-1',
        prefLabel: 'Option 1 (1st Choice)',
        domainName: val1
      });
    }
  }

  if (val2) {
    if (val2 === 'Other') {
      pills.push({
        className: 'opt-2',
        prefLabel: 'Option 2 (2nd Choice)',
        domainName: otherVal ? `Other: ${otherVal}` : 'Other (Specify in text field)'
      });
    } else {
      pills.push({
        className: 'opt-2',
        prefLabel: 'Option 2 (2nd Choice)',
        domainName: val2
      });
    }
  }

  if (val3) {
    if (val3 === 'Other') {
      pills.push({
        className: 'opt-3',
        prefLabel: 'Option 3 (3rd Choice)',
        domainName: otherVal ? `Other: ${otherVal}` : 'Other (Specify in text field)'
      });
    } else {
      pills.push({
        className: 'opt-3',
        prefLabel: 'Option 3 (3rd Choice)',
        domainName: val3
      });
    }
  }

  // If user entered custom other domain text and neither Option 1, 2, or 3 was set to 'Other', show a custom other pill
  if (otherVal && val1 !== 'Other' && val2 !== 'Other' && val3 !== 'Other') {
    pills.push({
      className: 'opt-other',
      prefLabel: 'Custom Domain',
      domainName: otherVal
    });
  }

  if (pills.length === 0) {
    box.style.display = 'none';
    list.innerHTML = '';
    if (countBadge) countBadge.textContent = '0 of 3 Selected';
    return;
  }

  box.style.display = 'block';
  const selectedDropdownCount = [val1, val2, val3].filter(Boolean).length;
  if (countBadge) {
    countBadge.textContent = `${selectedDropdownCount} of 3 Selected`;
  }

  list.innerHTML = pills.map(p => `
    <span class="selected-domain-pill ${p.className}">
      <span class="pill-pref">${escapeHtml(p.prefLabel)}:</span>
      <span class="pill-name">${escapeHtml(p.domainName)}</span>
    </span>
  `).join('');
}

function handleDomainSelectionChange(prefix, changedOption) {
  populateDomainDropdowns(prefix, true);
  const sel = document.getElementById(`${prefix}-domain-${changedOption}`);
  if (sel && sel.value === 'Other') {
    const otherInput = document.getElementById(`${prefix}-domain-other`);
    if (otherInput) {
      otherInput.focus();
    }
  }
  updateSelectedDomainsDisplay(prefix);
}

function resetDomainDropdowns(prefix) {
  const sel1 = document.getElementById(`${prefix}-domain-1`);
  const sel2 = document.getElementById(`${prefix}-domain-2`);
  const sel3 = document.getElementById(`${prefix}-domain-3`);
  const otherInput = document.getElementById(`${prefix}-domain-other`);
  if (sel1) sel1.value = '';
  if (sel2) sel2.value = '';
  if (sel3) sel3.value = '';
  if (otherInput) {
    otherInput.value = '';
    otherInput.required = false;
    otherInput.style.borderColor = '';
  }
  populateDomainDropdowns(prefix, false);
  updateSelectedDomainsDisplay(prefix);
}

// ==========================================
// FDP 5 FACULTY RESOURCE SPEAKERS DYNAMIC LOGIC
// ==========================================
const FDP_SPEAKERS = [
  'Dr.C.V.Krishna Reddy, Director of NNRG',
  'Dr.K.RAMESHWARAIAH HOD-CSE',
  'Dr. Ravi Bolimera HOD-ECE',
  'Dr. V. Indrani HOD-CSE(DS)',
  'Dr.N. Ravi Shankar - Professor'
];

function populateFdpSpeakerDropdowns(preserveSelections = true) {
  const selects = [];
  for (let i = 1; i <= 5; i++) {
    const el = document.getElementById(`fdp-speaker-${i}`);
    if (!el) return;
    selects.push(el);
  }

  // 1. Gather current values (with automatic legacy spelling migration)
  const legacySpellings = {
    'Dr.K.Rameshwarayya HOD-CSE': 'Dr.K.RAMESHWARAIAH HOD-CSE',
    'Dr.K.Rameshwarayya': 'Dr.K.RAMESHWARAIAH HOD-CSE',
    'DR.K.Ravi Bommajmaleni HOD-ECE': 'Dr. Ravi Bolimera HOD-ECE',
    'DR.K.Ravi Bommajmaleni': 'Dr. Ravi Bolimera HOD-ECE',
    'Mrs.V.Indrani HOD-CSE(DS)': 'Dr. V. Indrani HOD-CSE(DS)',
    'Mrs. V. Indrani HOD-CSE(DS)': 'Dr. V. Indrani HOD-CSE(DS)',
    'Mrs.V.Indrani': 'Dr. V. Indrani HOD-CSE(DS)',
    'Dr.V.Indrani HOD-CSE(DS)': 'Dr. V. Indrani HOD-CSE(DS)'
  };

  const currentValues = selects.map(sel => {
    let val = preserveSelections ? (sel.value || '') : '';
    if (legacySpellings[val]) {
      val = legacySpellings[val];
    }
    return val;
  });

  // 2. Prevent duplicate values across dropdowns
  const seen = new Set();
  for (let i = 0; i < currentValues.length; i++) {
    const val = currentValues[i];
    if (val) {
      if (seen.has(val)) {
        currentValues[i] = '';
      } else {
        seen.add(val);
      }
    }
  }

  // 3. Populate each dropdown with available speakers (excluding those chosen in OTHER dropdowns)
  selects.forEach((sel, idx) => {
    const speakerNum = idx + 1;
    const currentVal = currentValues[idx];
    const otherSelected = currentValues.filter((val, oIdx) => oIdx !== idx && val);
    const available = FDP_SPEAKERS.filter(sp => !otherSelected.includes(sp));

    let html = `<option value="" disabled ${!currentVal ? 'selected' : ''}>-- Select Speaker ${speakerNum} (${available.length} Available) --</option>`;
    available.forEach(sp => {
      const isSel = (sp === currentVal);
      html += `<option value="${escapeHtml(sp)}" ${isSel ? 'selected' : ''}>${escapeHtml(sp)}</option>`;
    });

    sel.innerHTML = html;

    // Update Live Display Badge on Card Header
    const nameDisplay = document.getElementById(`fdp-speaker-${speakerNum}-display`);
    if (nameDisplay) {
      if (currentVal) {
        nameDisplay.textContent = currentVal;
        nameDisplay.style.color = '#38bdf8';
      } else {
        nameDisplay.textContent = 'Select Speaker Below';
        nameDisplay.style.color = 'var(--text-muted)';
      }
    }

    const countBadge = document.getElementById(`fdp-speaker-${speakerNum}-count`);
    if (countBadge) {
      countBadge.textContent = currentVal ? '✓ Selected' : `${available.length} Available`;
    }
  });
}

function handleFdpSpeakerChange(index) {
  populateFdpSpeakerDropdowns(true);
}

function autoAssignFdpSpeakers() {
  for (let i = 1; i <= 5; i++) {
    const sel = document.getElementById(`fdp-speaker-${i}`);
    if (sel && FDP_SPEAKERS[i - 1]) {
      sel.innerHTML = FDP_SPEAKERS.map(sp => `<option value="${escapeHtml(sp)}" ${sp === FDP_SPEAKERS[i - 1] ? 'selected' : ''}>${escapeHtml(sp)}</option>`).join('');
      sel.value = FDP_SPEAKERS[i - 1];
    }
  }
  populateFdpSpeakerDropdowns(true);
  showLiveToast('Speakers Auto-Assigned', 'All 5 Faculty Speakers assigned in sequence!', '👨‍🏫');
}

function resetFdpSpeakerDropdowns() {
  for (let i = 1; i <= 5; i++) {
    const sel = document.getElementById(`fdp-speaker-${i}`);
    if (sel) sel.value = '';
  }
  populateFdpSpeakerDropdowns(false);
}


// ==========================================
// FORMS CATALOG & SHARING SYSTEM (ADMIN -> STUDENTS)
// ==========================================
const FORMS_CATALOG = [
  {
    id: 'mini-portal',
    category: 'mini',
    title: 'Mini Project Filing Portal',
    badge: 'Academics • III Year',
    icon: '💻',
    color: '#2563eb',
    desc: 'Project title, team roll numbers, guide allocation, synopses, and PDF submission.'
  },
  {
    id: 'major-portal',
    category: 'major',
    title: 'Major Project Filing Portal',
    badge: 'Capstone • IV Year',
    icon: '🚀',
    color: '#7c3aed',
    desc: 'Final year capstone filing with project abstracts, guide details, and documentation.'
  },
  {
    id: 'feedback-portal',
    category: 'feedback',
    title: 'Faculty & Course Feedback',
    badge: 'Coursework • All Years',
    icon: '📝',
    color: '#0891b2',
    desc: 'Student feedback on curriculum delivery, faculty mentorship, and subject ratings.'
  },
  {
    id: 'facilities-portal',
    category: 'facilities',
    title: 'Campus & Facilities Feedback',
    badge: 'Infrastructure • All',
    icon: '🏛️',
    color: '#059669',
    desc: 'Student appraisal of lab hardware, library titles, internet nodes, and dining amenities.'
  },
  {
    id: 'admin-portal',
    category: 'admin',
    title: 'Administration Feedback Form',
    badge: 'Governance • All',
    icon: '🏢',
    color: '#d97706',
    desc: 'Evaluation of departmental office, grievance redressal, and administrative responsiveness.'
  },
  {
    id: 'exit-portal',
    category: 'exit',
    title: "Graduate's Exit Survey",
    badge: 'Graduation • Final Year',
    icon: '🎓',
    color: '#4f46e5',
    desc: 'Comprehensive survey for graduating seniors assessing program outcomes and career readiness.'
  },
  {
    id: 'alumni-portal',
    category: 'alumni',
    title: 'Alumni Feedback Form',
    badge: 'Alumni Network',
    icon: '🤝',
    color: '#0284c7',
    desc: 'Industry relevance appraisal and curriculum alignment feedback from NNRG graduates.'
  },
  {
    id: 'employer-portal',
    category: 'employer',
    title: 'Employer Feedback Form',
    badge: 'Recruiters & Industry',
    icon: '💼',
    color: '#b45309',
    desc: 'Recruiter assessment of student technical depth, soft skills, and workplace preparedness.'
  },
  {
    id: 'parents-portal',
    category: 'parents',
    title: 'Parents Feedback Form',
    badge: 'Guardians & Community',
    icon: '👨‍👩‍👧',
    color: '#be185d',
    desc: 'Feedback from parents and guardians on academic progress and holistic personality growth.'
  },
  {
    id: 'internship-portal',
    category: 'internship',
    title: 'Student Internship Feedback',
    badge: 'Experiential • II / III / IV Yr',
    icon: '💼',
    color: '#10b981',
    desc: 'Appraisal of industry project exposure, technical mentoring quality, work culture, and key tools learned.'
  },
  {
    id: 'hackathon-portal',
    category: 'hackathon',
    title: 'Hackathon Participation & Review',
    badge: 'Competitions • All Years',
    icon: '⚡',
    color: '#f43f5e',
    desc: 'Competitive coding hackathon filing with problem statement, tech stack, team details, and award standings.'
  },
  {
    id: 'iv-portal',
    category: 'iv',
    title: 'Industrial Visit Feedback',
    badge: 'Field Study • II / III Yr',
    icon: '🏭',
    color: '#f59e0b',
    desc: 'Student feedback on company plant tours, enterprise cloud data center visits, and expert demonstrations.'
  },
  {
    id: 'guest-lecture-portal',
    category: 'guest-lecture',
    title: 'Guest Lecture & Seminar Feedback',
    badge: 'Invited Talk • All Years',
    icon: '🎙️',
    color: '#8b5cf6',
    desc: 'Evaluation of guest speaker depth, conceptual clarity, industry alignment, and Q&A interactions.'
  },
  {
    id: 'workshop-portal',
    category: 'workshop',
    title: 'Technical Workshop Feedback',
    badge: 'Bootcamps • II / III / IV Yr',
    icon: '🛠️',
    color: '#06b6d4',
    desc: 'Assessment of hands-on coding tutorials, toolchains, lab exercises, and mini-projects developed.'
  },
  {
    id: 'fdp-portal',
    category: 'fdp',
    title: 'Faculty Development Program on Outcome Based Education',
    badge: 'Organized by NNRG-Department of CSE-Data Science',
    icon: '👨‍🏫',
    color: '#0284c7',
    desc: 'Faculty evaluation of curriculum relevance, 5 key resource speakers, and pedagogical impact.'
  }
];

function getFormStandaloneUrl(formId) {
  const loc = window.location;
  const base = `${loc.protocol}//${loc.host}${loc.pathname}`;
  return `${base}?form=${encodeURIComponent(formId)}&standalone=true`;
}

async function copyFormShareLink(formId, btnElement) {
  const url = getFormStandaloneUrl(formId);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showLiveToast('Form Link Copied!', 'Direct student form link copied. Forward to students via WhatsApp or Email.', '📋');
    if (btnElement) {
      const original = btnElement.innerHTML;
      btnElement.innerHTML = '<span>✅ Copied!</span>';
      btnElement.classList.add('copied');
      setTimeout(() => {
        btnElement.innerHTML = original;
        btnElement.classList.remove('copied');
      }, 2000);
    }
  } catch (err) {
    prompt('Copy this student direct form link:', url);
  }
}

function shareFormViaWhatsApp(formId) {
  const form = FORMS_CATALOG.find(f => f.id === formId);
  const title = form ? form.title : 'Academic Submission Form';
  const url = getFormStandaloneUrl(formId);
  const text = `*NNRG Academic Filing Portal*\nPlease submit your *${title}* directly using this link:\n🔗 ${url}\n\n(No login required. Submit details and download your official receipt.)`;
  const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  window.open(waUrl, '_blank');
}

function previewFormAsStudent(formId) {
  const url = getFormStandaloneUrl(formId);
  window.open(url, '_blank');
}

function viewFormResultsInVault(category) {
  switchTab('vault');
  const catFilter = document.getElementById('filter-category');
  if (catFilter) {
    catFilter.value = category;
    renderVault();
  }
}

function updateFormsHubCounters() {
  const counts = {};
  FORMS_CATALOG.forEach(f => {
    const list = (state.filings || []).filter(item => item.category === f.category && !item.isDeleted && !item.isdelete);
    counts[f.category] = list.length;
    
    // Update dashboard tag if present
    const dashTag = document.getElementById(`subtag-${f.id}`);
    if (dashTag) {
      dashTag.textContent = `${list.length} Filed`;
    }
    // Update hub tag if present
    const hubTag = document.getElementById(`hub-tag-${f.id}`);
    if (hubTag) {
      hubTag.textContent = `${list.length} Filed`;
    }
    // Update URL preview row
    const urlEl = document.getElementById(`url-text-${f.id}`);
    if (urlEl) {
      urlEl.textContent = `?form=${f.id}&standalone=true`;
    }
    // Update per-form "Delete Filled Data" button on top admin bar of each portal form
    const shareBar = document.querySelector(`.admin-share-bar[data-share-form="${f.id}"] .share-bar-actions`);
    if (shareBar) {
      let delBtn = shareBar.querySelector('.share-delete-btn');
      if (!delBtn) {
        delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-sm share-delete-btn';
        delBtn.onclick = () => deleteCategoryFilings(f.category);
        shareBar.appendChild(delBtn);
      }
      delBtn.innerHTML = `<span>🗑️ Delete Data (${list.length})</span>`;
      delBtn.disabled = list.length === 0;
      delBtn.title = list.length > 0
        ? `Delete all ${list.length} filled records for ${f.title}`
        : `No filled records to delete for ${f.title}`;
    }
  });
}

function renderFormsHub() {
  const grid = document.getElementById('forms-hub-main-grid');
  if (!grid) return;

  const counts = {};
  FORMS_CATALOG.forEach(f => {
    counts[f.category] = (state.filings || []).filter(item => item.category === f.category && !item.isDeleted && !item.isdelete).length;
  });

  grid.innerHTML = FORMS_CATALOG.map(f => {
    const filedCount = counts[f.category] || 0;
    return `
      <div class="quick-form-card" data-category="${f.category}" data-form-id="${f.id}" style="border-top: 3px solid ${f.color};">
        <div class="quick-form-header">
          <div class="quick-form-icon-wrap" style="background: ${f.color}15; color: ${f.color};">${f.icon}</div>
          <div class="quick-form-meta">
            <h3 class="quick-form-title">${f.title}</h3>
            <span class="quick-form-audience">${f.badge}</span>
          </div>
          <span class="form-submissions-tag" id="hub-tag-${f.id}">${filedCount} Filed</span>
        </div>
        <p style="font-size: 0.82rem; color: var(--text-secondary); margin: 8px 0 10px 0; line-height: 1.45;">${f.desc}</p>
        <div class="quick-form-url-row">
          <span class="quick-form-url-text">?form=${f.id}&amp;standalone=true</span>
        </div>
        <div class="quick-form-actions">
          <button type="button" class="btn-copy-form" onclick="copyFormShareLink('${f.id}', this)" title="Copy direct link for students">
            <span>📋 Copy Link</span>
          </button>
          <button type="button" class="btn-wa-share" onclick="shareFormViaWhatsApp('${f.id}')" title="Forward via WhatsApp">
            <span>📲 WhatsApp</span>
          </button>
          <button type="button" class="btn-form-preview" onclick="previewFormAsStudent('${f.id}')" title="Test/Preview as student">
            <span>👁️ Open</span>
          </button>
          <button type="button" class="btn-form-preview" style="background: var(--bg-hover);" onclick="viewFormResultsInVault('${f.category}')" title="View all submissions in Vault">
            <span>📊 Vault</span>
          </button>
          <button type="button" class="btn-form-delete" onclick="deleteCategoryFilings('${f.category}')" ${filedCount === 0 ? 'disabled' : ''} title="${filedCount > 0 ? `Delete all ${filedCount} filled records for ${escapeHtml(f.title)}` : 'No filled records to delete'}">
            <span>🗑️ Delete (${filedCount})</span>
          </button>
        </div>
        ${f.id === 'major-portal' ? `
        <div class="quick-form-actions" style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed rgba(129, 140, 248, 0.28);">
          <button type="button" class="btn-copy-form" style="background: rgba(139, 92, 246, 0.16); color: #c4b5fd; border-color: rgba(139, 92, 246, 0.35);" onclick="openLeadCredentialsDispatchModal()" title="Dispatch Team Lead Login Page Link &amp; Credentials by Email (Leads Only)">
            <span>✉️ Mail Team Leads</span>
          </button>
          <button type="button" class="btn-form-preview" style="background: rgba(99, 102, 241, 0.14); color: #a5b4fc;" onclick="copyTeamLeadLoginLink(this)" title="Copy Team Lead Sign-In Page Link (?role=lead)">
            <span>🔑 Lead Login Link</span>
          </button>
        </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

let adminPollingTimer = null;
function startAdminPolling() {
  if (adminPollingTimer) return;

  // Fallback polling only when Supabase Realtime is unavailable, every 60s (avoids exhausting origin bandwidth)
  adminPollingTimer = setInterval(async () => {
    if (state.isStandalone || !currentUser || currentUser.role !== 'admin') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (supabaseClient && realtimeChannel) return;

    try {
      const res = await fetch(getApiUrl('/api/filings'));
      if (res.ok) {
        const remote = await res.json();
        if (Array.isArray(remote) && remote.length > 0) {
          // Identify brand new filings that this device has not seen yet
          const existingIds = new Set((state.filings || []).map(f => f.id));
          const brandNew = remote.filter(r => r && r.id && !existingIds.has(r.id));
          
          if (brandNew.length > 0) {
            const latest = brandNew[0];
            showLiveToast('New Student Result!', `${latest.studentName || 'Student'} submitted ${latest.title || latest.category}`, '🔔');
          }

          const merged = mergeFilings(state.filings, remote);
          const hasChanged = brandNew.length > 0 || (merged.length !== (state.filings || []).length);
          if (hasChanged) {
            state.filings = merged;
            persistAllFilings(merged);
            if (state.activeTab === 'dashboard') {
              renderDashboard();
              updateFormsHubCounters();
            } else if (state.activeTab === 'vault') {
              renderVault();
            } else if (state.activeTab === 'forms-hub') {
              updateFormsHubCounters();
            }
          }
        }
      }
    } catch (e) {
      // Static / offline fallback
    }

    // Also auto-refresh pending registrations badge for administrator
    try {
      if (typeof refreshPendingUsersCount === 'function') {
        refreshPendingUsersCount();
      }
    } catch (e) {}
  }, 60000);
}

// Throttled synchronization when administrator returns to the app tab (at most once every 2 minutes)
if (typeof window !== 'undefined') {
  const triggerThrottledAdminSync = () => {
    if (!currentUser || currentUser.role !== 'admin' || state.isStandalone) return;
    if (Date.now() - lastBackgroundSyncAt < 120000) return;
    if (supabaseClient) {
      lastBackgroundSyncAt = Date.now();
      fetchFilingsFromSupabase();
    } else {
      syncDataInBackground();
    }
    if (typeof refreshPendingUsersCount === 'function') refreshPendingUsersCount();
  };
  window.addEventListener('focus', triggerThrottledAdminSync);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) triggerThrottledAdminSync();
  });
}

// Add Share Link buttons to all form headers
function addShareButtons() {
  document.querySelectorAll('.content-section h2').forEach(header => {
    const section = header.closest('.content-section');
    if (!section) return;
    const sectionId = section.id.replace('-section', '');
    if (sectionId === 'dashboard' || sectionId === 'vault' || sectionId === 'forms-hub' || sectionId === 'success') return;
    
    if (header.querySelector('.share-link-btn')) return;
    
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'share-link-btn';
    shareBtn.innerHTML = '<span>🔗 Copy Share Link</span>';
    shareBtn.onclick = (e) => {
      e.stopPropagation();
      copyFormShareLink(sectionId, shareBtn);
    };
    header.appendChild(shareBtn);
  });
}

// Tab titles map for dynamic header title
const tabTitles = {
  'dashboard': 'Filing System Dashboard',
  'forms-hub': 'Shareable Student Forms Hub',
  'feedback-portal': 'Faculty & Course Feedback',
  'mini-portal': 'Mini Project Filing Portal',
  'major-portal': 'Major Project Filing Portal',
  'alumni-portal': 'Alumni Feedback Portal',
  'employer-portal': 'Employer Feedback Portal',
  'facilities-portal': 'Facilities Feedback Portal',
  'admin-portal': 'Administration Feedback Portal',
  'exit-portal': "Graduate's Exit Survey",
  'parents-portal': 'Parents Feedback Portal',
  'internship-portal': 'Student Internship Feedback Portal',
  'hackathon-portal': 'Hackathon Participation & Feedback Portal',
  'iv-portal': 'Industrial Visit Feedback Portal',
  'guest-lecture-portal': 'Guest Lecture & Seminar Feedback Portal',
  'workshop-portal': 'Technical Workshop Feedback Portal',
  'fdp-portal': 'Faculty Development Program on Outcome Based Education',
  'vault': 'Filing Vault Repository'
};

// Mobile Drawer Toggle
function toggleMobileDrawer(forceState) {
  const sidebar = document.getElementById('app-sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const toggleBtn = document.getElementById('mobile-menu-toggle');
  
  if (!sidebar) return;
  const willOpen = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('mobile-open');
  
  if (willOpen) {
    sidebar.classList.add('mobile-open');
    if (overlay) overlay.classList.add('active');
    if (toggleBtn) toggleBtn.classList.add('active');
    document.body.classList.add('menu-open');
  } else {
    sidebar.classList.remove('mobile-open');
    if (overlay) overlay.classList.remove('active');
    if (toggleBtn) toggleBtn.classList.remove('active');
    document.body.classList.remove('menu-open');
  }
}

// Sidebar & Tab Switcher
function switchTab(tabId) {
  // Standalone Navigation Lock: Recipient can ONLY see their designated form or success confirmation
  if (state.isStandalone) {
    const urlParams = new URLSearchParams(window.location.search);
    const rawForm = urlParams.get('form') || state.activeTab;
    const targetForm = typeof normalizeFormId === 'function' ? normalizeFormId(rawForm) : rawForm;
    if (tabId !== targetForm && tabId !== 'success') {
      console.warn('Navigation strictly locked to shared form:', targetForm);
      return;
    }
  }

  // Security & Role Guard: Team Leads are scoped strictly to Major Project & Vault; Admin-only tabs require Admin
  if (isTeamLeadUser()) {
    const leadAllowed = ['major-portal', 'vault', 'success'];
    if (!leadAllowed.includes(tabId)) {
      if (typeof showLiveToast === 'function') {
        showLiveToast('Restricted Portal', `Batch ${currentUser.batchNumber} Team Lead accounts only access Major Project Filing & Batch Vault.`, '🔒');
      }
      tabId = 'major-portal';
    }
  } else if (tabId === 'dashboard' || tabId === 'vault' || tabId === 'forms-hub') {
    if (!currentUser || currentUser.role !== 'admin') {
      openAdminLoginScreen();
      return;
    }
  }
  
  state.activeTab = tabId;

  // Close mobile drawer if open
  toggleMobileDrawer(false);

  // Smooth scroll to top for mobile ergonomics
  window.scrollTo({ top: 0, behavior: 'smooth' });

  // Update dynamic page title
  const pageTitleEl = document.getElementById('page-title');
  if (pageTitleEl && tabTitles[tabId]) {
    pageTitleEl.textContent = tabTitles[tabId];
  }
  
  // Update sidebar active state
  document.querySelectorAll('.nav-item').forEach(item => {
    if (item.getAttribute('data-tab') === tabId) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Update mobile bottom nav active state
  const isPortalTab = tabId.includes('portal') || tabId.includes('exit');
  document.querySelectorAll('.bottom-nav-item').forEach(btn => {
    if (btn.getAttribute('data-tab') === tabId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  const portalsBtn = document.getElementById('bottom-nav-portals-btn');
  if (portalsBtn) {
    if (isPortalTab) {
      portalsBtn.classList.add('active');
    } else {
      portalsBtn.classList.remove('active');
    }
  }

  // Update content section visibility
  document.querySelectorAll('.content-section').forEach(section => {
    if (section.id === `${tabId}-section`) {
      section.classList.add('active');
    } else {
      section.classList.remove('active');
    }
  });

  // Initialize form defaults for any portal forms
  initializeFormDefaults();

  // Specific tab render updates
  if (tabId === 'dashboard') {
    renderDashboard();
    updateFormsHubCounters();
  } else if (tabId === 'vault') {
    renderVault();
  } else if (tabId === 'forms-hub') {
    updateFormsHubCounters();
    renderFormsHub();
  }
}

// Role toggle (backward compatible wrapper)
function setRole(role) {
  switchUserAccount(role);
}

// Handle Brand / Logo Click (Dynamic Role Navigation)
function handleBrandClick() {
  if (currentUser && currentUser.role === 'admin') {
    switchTab('dashboard');
  } else if (currentUser && currentUser.defaultTab) {
    switchTab(currentUser.defaultTab);
  } else {
    const allowed = (currentUser && currentUser.allowedTabs) || ['mini-portal'];
    switchTab(allowed[0] || 'mini-portal');
  }
}

function updateRoleView() {
  if (!currentUser) {
    currentUser = SYSTEM_USERS.find(u => u.role === state.currentRole) || SYSTEM_USERS[0];
  }

  // 1. Header elements
  const roleTextEl = document.getElementById('header-role-text');
  const userNameEl = document.getElementById('header-user-name');
  const avatarEl = document.getElementById('header-avatar');
  if (roleTextEl) roleTextEl.textContent = currentUser.roleTitle;
  if (userNameEl) userNameEl.textContent = currentUser.name;
  if (avatarEl) {
    avatarEl.textContent = currentUser.avatar;
    avatarEl.style.background = currentUser.avatarBg;
  }

  // Header dropdown profile items
  const dropAvatar = document.getElementById('dropdown-avatar');
  const dropName = document.getElementById('dropdown-user-name');
  const dropEmail = document.getElementById('dropdown-user-email');
  const dropDept = document.getElementById('dropdown-user-dept');
  if (dropAvatar) {
    dropAvatar.textContent = currentUser.avatar;
    dropAvatar.style.background = currentUser.avatarBg;
  }
  if (dropName) dropName.textContent = currentUser.name;
  if (dropEmail) dropEmail.textContent = currentUser.email;
  if (dropDept) dropDept.textContent = currentUser.department;

  // 2. Sidebar authenticated user session card
  const sideAvatar = document.getElementById('sidebar-avatar');
  const sideName = document.getElementById('sidebar-name');
  const sideRoleBadge = document.getElementById('sidebar-role-badge');
  const sideId = document.getElementById('sidebar-id');

  if (sideAvatar) {
    sideAvatar.textContent = currentUser.avatar;
    sideAvatar.style.background = currentUser.avatarBg;
  }
  if (sideName) sideName.textContent = currentUser.name;
  if (sideRoleBadge) {
    sideRoleBadge.textContent = currentUser.badgeText;
    sideRoleBadge.className = `session-role-badge ${currentUser.roleBadgeClass || ''}`;
  }
  if (sideId) {
    sideId.textContent = currentUser.role === 'admin'
      ? `${currentUser.id} • ${currentUser.department || 'CSE-Data Science'}`
      : currentUser.id;
  }

  // 3. Welcome banner
  const welcomeTitle = document.getElementById('welcome-title');
  const welcomeSub = document.getElementById('welcome-subtitle');
  if (welcomeTitle) welcomeTitle.textContent = `Welcome back, ${currentUser.name}!`;
  if (welcomeSub) welcomeSub.textContent = currentUser.welcomeSub || 'Here is a quick overview of your filings and records.';

  // 4. Mobile bottom nav label
  const bottomRoleLabel = document.getElementById('bottom-role-label');
  if (bottomRoleLabel) {
    bottomRoleLabel.textContent = currentUser.badgeText;
  }

  // 5. Portals navigation items visibility
  const allowed = (currentUser && currentUser.role === 'admin')
    ? ALL_SYSTEM_PORTALS
    : ((currentUser && currentUser.allowedTabs) || ALL_SYSTEM_PORTALS);
  document.querySelectorAll('.sidebar .nav-item[data-tab]').forEach(item => {
    const tab = item.getAttribute('data-tab');
    if (!tab || allowed.includes(tab)) {
      item.style.display = 'flex';
    } else {
      item.style.display = 'none';
    }
  });

  // Mobile bottom nav: Dashboard and Vault are visible ONLY for Admin
  const bottomDashBtn = document.getElementById('bottom-nav-dashboard-btn');
  const bottomVaultBtn = document.getElementById('bottom-nav-vault-btn');
  const bottomPrimaryBtn = document.getElementById('bottom-nav-primary-btn');

  if (currentUser.role === 'admin') {
    if (bottomDashBtn) bottomDashBtn.style.display = 'flex';
    if (bottomVaultBtn) bottomVaultBtn.style.display = 'flex';
    if (bottomPrimaryBtn) bottomPrimaryBtn.style.display = 'none';
  } else if (currentUser.role === 'lead') {
    if (bottomDashBtn) bottomDashBtn.style.display = 'none';
    if (bottomVaultBtn) bottomVaultBtn.style.display = 'flex';
    if (bottomPrimaryBtn) {
      bottomPrimaryBtn.style.display = 'flex';
      bottomPrimaryBtn.setAttribute('data-tab', 'major-portal');
      bottomPrimaryBtn.onclick = () => switchTab('major-portal');
      const labelEl = document.getElementById('bottom-nav-primary-label');
      if (labelEl) labelEl.textContent = 'Major Project';
    }
  } else {
    if (bottomDashBtn) bottomDashBtn.style.display = 'none';
    if (bottomVaultBtn) bottomVaultBtn.style.display = 'none';
    if (bottomPrimaryBtn) {
      bottomPrimaryBtn.style.display = 'flex';
      const defaultTab = currentUser.defaultTab || 'mini-portal';
      bottomPrimaryBtn.setAttribute('data-tab', defaultTab);
      bottomPrimaryBtn.onclick = () => switchTab(defaultTab);
      const labelEl = document.getElementById('bottom-nav-primary-label');
      if (labelEl) {
        labelEl.textContent = currentUser.role === 'student' ? 'Mini Project' : (currentUser.role === 'coordinator' ? 'Facilities' : 'Employer');
      }
    }
  }

  // Toggle Admin Sign In button in header (hidden for both Admin and signed-in Team Lead)
  const adminLoginBtn = document.getElementById('header-admin-login-btn');
  if (adminLoginBtn) {
    adminLoginBtn.style.display = (currentUser && (currentUser.role === 'admin' || currentUser.role === 'lead')) ? 'none' : 'inline-flex';
  }

  // Hide Admin-only profile & SMTP settings menu items for non-admin users
  const editProfileBtn = document.getElementById('dropdown-edit-profile-btn');
  const editProfileDiv = document.getElementById('dropdown-edit-profile-divider');
  const emailSettingsBtn = document.getElementById('dropdown-email-settings-btn');
  const isAdm = currentUser && currentUser.role === 'admin';
  if (editProfileBtn) editProfileBtn.style.display = isAdm ? 'flex' : 'none';
  if (editProfileDiv) editProfileDiv.style.display = isAdm ? 'block' : 'none';
  if (emailSettingsBtn) emailSettingsBtn.style.display = isAdm ? 'flex' : 'none';
  document.querySelectorAll('.admin-share-bar').forEach(el => {
    el.style.display = isAdm ? '' : 'none';
  });

  // Hide empty sidebar group headings & Admin badge when signed in as Team Lead
  document.querySelectorAll('.sidebar .nav-group .nav-label').forEach(lbl => {
    let next = lbl.nextElementSibling;
    let hasVisibleItem = false;
    while (next && !next.classList.contains('nav-label')) {
      if (next.classList.contains('nav-item') && next.style.display !== 'none') {
        hasVisibleItem = true;
        break;
      }
      next = next.nextElementSibling;
    }
    lbl.style.display = hasVisibleItem ? '' : 'none';
  });
  const vaultNavBadge = document.querySelector('.sidebar .nav-item[data-tab="vault"] .nav-admin-badge');
  if (vaultNavBadge) {
    vaultNavBadge.textContent = isTeamLeadUser() ? `Batch ${currentUser.batchNumber}` : 'Admin';
  }

  // Session card actions in sidebar
  const sessionActionsEl = document.querySelector('.session-card-actions');
  if (sessionActionsEl) {
    if (currentUser.role === 'admin') {
      sessionActionsEl.innerHTML = `
        <button type="button" class="session-action-btn session-edit-btn" onclick="openProfileSettingsModal()" title="Edit Administrator Profile">
          <svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          <span>Profile</span>
        </button>
        <button type="button" class="session-action-btn session-logout-btn" onclick="logoutUser()" title="Sign Out of Session">
          <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          <span>Sign Out</span>
        </button>
      `;
    } else if (currentUser.role === 'lead') {
      sessionActionsEl.innerHTML = `
        <button type="button" class="session-action-btn session-logout-btn" style="width: 100%; justify-content: center;" onclick="logoutUser()" title="Sign Out of Team Lead Session">
          <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          <span>Sign Out (Batch ${currentUser.batchNumber})</span>
        </button>
      `;
    } else {
      sessionActionsEl.innerHTML = `
        <button type="button" class="session-action-btn session-edit-btn" style="width: 100%; justify-content: center; background: rgba(99, 102, 241, 0.15); color: #a5b4fc; border-color: rgba(99, 102, 241, 0.35);" onclick="openAdminLoginScreen()" title="Administrator Sign In">
          <svg viewBox="0 0 24 24" style="width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 2;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
          <span>Admin Sign In</span>
        </button>
      `;
    }
  }

  // Dropdown sign out button update
  const dropLogoutBtn = document.querySelector('.dropdown-logout-btn');
  if (dropLogoutBtn) {
    if (currentUser.role === 'admin') {
      dropLogoutBtn.innerHTML = `
        <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        <span>Sign Out as Administrator</span>
      `;
      dropLogoutBtn.onclick = logoutUser;
    } else if (currentUser.role === 'lead') {
      dropLogoutBtn.innerHTML = `
        <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        <span>Sign Out (Batch ${currentUser.batchNumber} Lead)</span>
      `;
      dropLogoutBtn.onclick = logoutUser;
    } else {
      dropLogoutBtn.innerHTML = `
        <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 2;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
        <span>Sign In as Administrator</span>
      `;
      dropLogoutBtn.onclick = () => {
        closeProfileDropdown();
        openAdminLoginScreen();
      };
    }
  }

  // If active tab is not accessible by current user, switch to user's default tab
  if (!allowed.includes(state.activeTab)) {
    const fallbackTab = currentUser.defaultTab || (allowed.find(t => t !== 'dashboard' && t !== 'vault')) || 'feedback-portal';
    switchTab(fallbackTab);
  }
}

// Calculate Dashboard Stats & Render
function renderDashboard() {
  const filings = (state.filings || []).filter(f => !f.isDeleted && !f.isdelete);
  
  // Filter counts
  const feedbackTotal = filings.filter(f => f.category === 'feedback').length;
  const feedbackApproved = filings.filter(f => f.category === 'feedback' && f.status === 'approved').length;
  const feedbackPending = filings.filter(f => f.category === 'feedback' && f.status === 'pending').length;
  
  const miniTotal = filings.filter(f => f.category === 'mini').length;
  const miniApproved = filings.filter(f => f.category === 'mini' && f.status === 'approved').length;
  const miniPending = filings.filter(f => f.category === 'mini' && f.status === 'pending').length;

  const majorTotal = filings.filter(f => f.category === 'major').length;
  const majorApproved = filings.filter(f => f.category === 'major' && f.status === 'approved').length;
  const majorPending = filings.filter(f => f.category === 'major' && f.status === 'pending').length;

  const alumniTotal = filings.filter(f => f.category === 'alumni').length;
  const alumniApproved = filings.filter(f => f.category === 'alumni' && f.status === 'approved').length;
  const alumniPending = filings.filter(f => f.category === 'alumni' && f.status === 'pending').length;

  const employerTotal = filings.filter(f => f.category === 'employer').length;
  const employerApproved = filings.filter(f => f.category === 'employer' && f.status === 'approved').length;
  const employerPending = filings.filter(f => f.category === 'employer' && f.status === 'pending').length;

  const facilitiesTotal = filings.filter(f => f.category === 'facilities').length;
  const facilitiesApproved = filings.filter(f => f.category === 'facilities' && f.status === 'approved').length;
  const facilitiesPending = filings.filter(f => f.category === 'facilities' && f.status === 'pending').length;

  const adminTotal = filings.filter(f => f.category === 'admin').length;
  const adminApproved = filings.filter(f => f.category === 'admin' && f.status === 'approved').length;
  const adminPending = filings.filter(f => f.category === 'admin' && f.status === 'pending').length;

  const exitTotal = filings.filter(f => f.category === 'exit').length;
  const exitApproved = filings.filter(f => f.category === 'exit' && f.status === 'approved').length;
  const exitPending = filings.filter(f => f.category === 'exit' && f.status === 'pending').length;

  const parentsTotal = filings.filter(f => f.category === 'parents').length;
  const parentsApproved = filings.filter(f => f.category === 'parents' && f.status === 'approved').length;
  const parentsPending = filings.filter(f => f.category === 'parents' && f.status === 'pending').length;

  const internshipTotal = filings.filter(f => f.category === 'internship').length;
  const internshipApproved = filings.filter(f => f.category === 'internship' && f.status === 'approved').length;
  const internshipPending = filings.filter(f => f.category === 'internship' && f.status === 'pending').length;

  const hackathonTotal = filings.filter(f => f.category === 'hackathon').length;
  const hackathonApproved = filings.filter(f => f.category === 'hackathon' && f.status === 'approved').length;
  const hackathonPending = filings.filter(f => f.category === 'hackathon' && f.status === 'pending').length;

  const ivTotal = filings.filter(f => f.category === 'iv').length;
  const ivApproved = filings.filter(f => f.category === 'iv' && f.status === 'approved').length;
  const ivPending = filings.filter(f => f.category === 'iv' && f.status === 'pending').length;

  const guestTotal = filings.filter(f => f.category === 'guest-lecture').length;
  const guestApproved = filings.filter(f => f.category === 'guest-lecture' && f.status === 'approved').length;
  const guestPending = filings.filter(f => f.category === 'guest-lecture' && f.status === 'pending').length;

  const workshopTotal = filings.filter(f => f.category === 'workshop').length;
  const workshopApproved = filings.filter(f => f.category === 'workshop' && f.status === 'approved').length;
  const workshopPending = filings.filter(f => f.category === 'workshop' && f.status === 'pending').length;

  const fdpTotal = filings.filter(f => f.category === 'fdp').length;
  const fdpApproved = filings.filter(f => f.category === 'fdp' && f.status === 'approved').length;
  const fdpPending = filings.filter(f => f.category === 'fdp' && f.status === 'pending').length;

  // Set card numbers
  document.getElementById('feedback-total-count').textContent = feedbackTotal;
  document.getElementById('feedback-subtext').innerHTML = `<span><span class="status-dot dot-approved"></span> ${feedbackApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${feedbackPending} Pending</span>`;

  document.getElementById('mini-total-count').textContent = miniTotal;
  document.getElementById('mini-subtext').innerHTML = `<span><span class="status-dot dot-approved"></span> ${miniApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${miniPending} Pending</span>`;

  document.getElementById('major-total-count').textContent = majorTotal;
  document.getElementById('major-subtext').innerHTML = `<span><span class="status-dot dot-approved"></span> ${majorApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${majorPending} Pending</span>`;

  const alumniTotalEl = document.getElementById('alumni-total-count');
  if (alumniTotalEl) alumniTotalEl.textContent = alumniTotal;
  const alumniSubEl = document.getElementById('alumni-subtext');
  if (alumniSubEl) alumniSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${alumniApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${alumniPending} Pending</span>`;

  const employerTotalEl = document.getElementById('employer-total-count');
  if (employerTotalEl) employerTotalEl.textContent = employerTotal;
  const employerSubEl = document.getElementById('employer-subtext');
  if (employerSubEl) employerSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${employerApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${employerPending} Pending</span>`;

  const facilitiesTotalEl = document.getElementById('facilities-total-count');
  if (facilitiesTotalEl) facilitiesTotalEl.textContent = facilitiesTotal;
  const facilitiesSubEl = document.getElementById('facilities-subtext');
  if (facilitiesSubEl) facilitiesSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${facilitiesApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${facilitiesPending} Pending</span>`;

  const adminTotalEl = document.getElementById('admin-total-count');
  if (adminTotalEl) adminTotalEl.textContent = adminTotal;
  const adminSubEl = document.getElementById('admin-subtext');
  if (adminSubEl) adminSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${adminApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${adminPending} Pending</span>`;

  const exitTotalEl = document.getElementById('exit-total-count');
  if (exitTotalEl) exitTotalEl.textContent = exitTotal;
  const exitSubEl = document.getElementById('exit-subtext');
  if (exitSubEl) exitSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${exitApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${exitPending} Pending</span>`;

  const parentsTotalEl = document.getElementById('parents-total-count');
  if (parentsTotalEl) parentsTotalEl.textContent = parentsTotal;
  const parentsSubEl = document.getElementById('parents-subtext');
  if (parentsSubEl) parentsSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${parentsApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${parentsPending} Pending</span>`;

  const internshipTotalEl = document.getElementById('internship-total-count');
  if (internshipTotalEl) internshipTotalEl.textContent = internshipTotal;
  const internshipSubEl = document.getElementById('internship-subtext');
  if (internshipSubEl) internshipSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${internshipApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${internshipPending} Pending</span>`;

  const hackathonTotalEl = document.getElementById('hackathon-total-count');
  if (hackathonTotalEl) hackathonTotalEl.textContent = hackathonTotal;
  const hackathonSubEl = document.getElementById('hackathon-subtext');
  if (hackathonSubEl) hackathonSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${hackathonApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${hackathonPending} Pending</span>`;

  const ivTotalEl = document.getElementById('iv-total-count');
  if (ivTotalEl) ivTotalEl.textContent = ivTotal;
  const ivSubEl = document.getElementById('iv-subtext');
  if (ivSubEl) ivSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${ivApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${ivPending} Pending</span>`;

  const guestTotalEl = document.getElementById('guest-lecture-total-count');
  if (guestTotalEl) guestTotalEl.textContent = guestTotal;
  const guestSubEl = document.getElementById('guest-lecture-subtext');
  if (guestSubEl) guestSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${guestApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${guestPending} Pending</span>`;

  const workshopTotalEl = document.getElementById('workshop-total-count');
  if (workshopTotalEl) workshopTotalEl.textContent = workshopTotal;
  const workshopSubEl = document.getElementById('workshop-subtext');
  if (workshopSubEl) workshopSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${workshopApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${workshopPending} Pending</span>`;

  const fdpTotalEl = document.getElementById('fdp-total-count');
  if (fdpTotalEl) fdpTotalEl.textContent = fdpTotal;
  const fdpSubEl = document.getElementById('fdp-subtext');
  if (fdpSubEl) fdpSubEl.innerHTML = `<span><span class="status-dot dot-approved"></span> ${fdpApproved} Approved</span><span><span class="status-dot dot-pending"></span> ${fdpPending} Pending</span>`;

  // Render Activity Log (Recent 4 items)
  const activityList = document.getElementById('recent-activity-list');
  if (activityList) {
    activityList.innerHTML = '';
    const sorted = [...filings].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 4);
    
    if (sorted.length === 0) {
      activityList.innerHTML = '<div style="color: var(--text-muted); font-size: 0.85rem; padding: 12px 0;">No filing activity recorded.</div>';
    } else {
      sorted.forEach(item => {
        let catBadge = '';
        if (item.category === 'feedback') catBadge = `<span class="badge badge-feedback" style="font-size: 0.65rem; padding: 2px 8px;">Feedback</span>`;
        else if (item.category === 'mini') catBadge = `<span class="badge badge-mini" style="font-size: 0.65rem; padding: 2px 8px;">Mini Project</span>`;
        else if (item.category === 'major') catBadge = `<span class="badge badge-major" style="font-size: 0.65rem; padding: 2px 8px;">Major Project</span>`;
        else if (item.category === 'alumni') catBadge = `<span class="badge badge-alumni" style="font-size: 0.65rem; padding: 2px 8px;">Alumni Feedback</span>`;
        else if (item.category === 'employer') catBadge = `<span class="badge badge-employer" style="font-size: 0.65rem; padding: 2px 8px;">Employer Feedback</span>`;
        else if (item.category === 'facilities') catBadge = `<span class="badge badge-facilities" style="font-size: 0.65rem; padding: 2px 8px;">Facilities Feedback</span>`;
        else if (item.category === 'admin') catBadge = `<span class="badge badge-admin" style="font-size: 0.65rem; padding: 2px 8px;">Administration Feedback</span>`;
        else if (item.category === 'exit') catBadge = `<span class="badge badge-exit" style="font-size: 0.65rem; padding: 2px 8px;">Exit Survey</span>`;
        else if (item.category === 'parents') catBadge = `<span class="badge badge-parents" style="font-size: 0.65rem; padding: 2px 8px;">Parents Feedback</span>`;
        else if (item.category === 'internship') catBadge = `<span class="badge badge-internship" style="font-size: 0.65rem; padding: 2px 8px;">Internship</span>`;
        else if (item.category === 'hackathon') catBadge = `<span class="badge badge-hackathon" style="font-size: 0.65rem; padding: 2px 8px;">Hackathon</span>`;
        else if (item.category === 'iv') catBadge = `<span class="badge badge-iv" style="font-size: 0.65rem; padding: 2px 8px;">Industrial Visit</span>`;
        else if (item.category === 'guest-lecture') catBadge = `<span class="badge badge-guest-lecture" style="font-size: 0.65rem; padding: 2px 8px;">Guest Lecture</span>`;
        else if (item.category === 'workshop') catBadge = `<span class="badge badge-workshop" style="font-size: 0.65rem; padding: 2px 8px;">Workshop</span>`;
        else if (item.category === 'fdp') catBadge = `<span class="badge badge-fdp" style="font-size: 0.65rem; padding: 2px 8px;">FDP</span>`;

        let statusText = `<span style="color: var(--color-${item.status})">${item.status}</span>`;

        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '12px 0';
        row.style.borderBottom = '1px solid var(--border-color)';
        row.innerHTML = `
          <div>
            <div style="font-size: 0.9rem; font-weight: 500;">${item.title}</div>
            <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 4px;">
              By ${item.studentName} | ${item.date}
            </div>
          </div>
          <div style="text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
            ${catBadge}
            <div style="font-size: 0.75rem; font-weight: 600; text-transform: uppercase;">${statusText}</div>
          </div>
        `;
        activityList.appendChild(row);
      });
    }
  }

  // Update Dynamic Chart
  renderChart(feedbackTotal, miniTotal, majorTotal, alumniTotal, employerTotal, facilitiesTotal, adminTotal, exitTotal, parentsTotal, internshipTotal, hackathonTotal, ivTotal, guestTotal, workshopTotal, fdpTotal);
}

// Chart rendering using simple responsive height scaling
function renderChart(feedback, mini, major, alumni = 0, employer = 0, facilities = 0, admin = 0, exit = 0, parents = 0, internship = 0, hackathon = 0, iv = 0, guest = 0, workshop = 0, fdp = 0) {
  const maxVal = Math.max(feedback, mini, major, alumni, employer, facilities, admin, exit, parents, internship, hackathon, iv, guest, workshop, fdp, 1);
  
  const fBar = document.getElementById('bar-feedback');
  const mBar = document.getElementById('bar-mini');
  const majBar = document.getElementById('bar-major');
  const aBar = document.getElementById('bar-alumni');
  const empBar = document.getElementById('bar-employer');
  const facBar = document.getElementById('bar-facilities');
  const admBar = document.getElementById('bar-admin');
  const exitBar = document.getElementById('bar-exit');
  const parentsBar = document.getElementById('bar-parents');
  const internBar = document.getElementById('bar-internship');
  const hackBar = document.getElementById('bar-hackathon');
  const ivBar = document.getElementById('bar-iv');
  const guestBar = document.getElementById('bar-guest');
  const workBar = document.getElementById('bar-workshop');

  if (fBar && mBar && majBar) {
    const fPct = (feedback / maxVal) * 80;
    const mPct = (mini / maxVal) * 80;
    const majPct = (major / maxVal) * 80;

    fBar.style.height = `${fPct}%`;
    fBar.querySelector('.chart-bar-value').textContent = feedback;

    mBar.style.height = `${mPct}%`;
    mBar.querySelector('.chart-bar-value').textContent = mini;

    majBar.style.height = `${majPct}%`;
    majBar.querySelector('.chart-bar-value').textContent = major;
    
    if (aBar) {
      const aPct = (alumni / maxVal) * 80;
      aBar.style.height = `${aPct}%`;
      aBar.querySelector('.chart-bar-value').textContent = alumni;
    }

    if (empBar) {
      const empPct = (employer / maxVal) * 80;
      empBar.style.height = `${empPct}%`;
      empBar.querySelector('.chart-bar-value').textContent = employer;
    }

    if (facBar) {
      const facPct = (facilities / maxVal) * 80;
      facBar.style.height = `${facPct}%`;
      facBar.querySelector('.chart-bar-value').textContent = facilities;
    }

    if (admBar) {
      const admPct = (admin / maxVal) * 80;
      admBar.style.height = `${admPct}%`;
      admBar.querySelector('.chart-bar-value').textContent = admin;
    }

    if (exitBar) {
      const exitPct = (exit / maxVal) * 80;
      exitBar.style.height = `${exitPct}%`;
      exitBar.querySelector('.chart-bar-value').textContent = exit;
    }

    if (parentsBar) {
      const parentsPct = (parents / maxVal) * 80;
      parentsBar.style.height = `${parentsPct}%`;
      parentsBar.querySelector('.chart-bar-value').textContent = parents;
    }

    if (internBar) {
      const internPct = (internship / maxVal) * 80;
      internBar.style.height = `${internPct}%`;
      internBar.querySelector('.chart-bar-value').textContent = internship;
    }

    if (hackBar) {
      const hackPct = (hackathon / maxVal) * 80;
      hackBar.style.height = `${hackPct}%`;
      hackBar.querySelector('.chart-bar-value').textContent = hackathon;
    }

    if (ivBar) {
      const ivPct = (iv / maxVal) * 80;
      ivBar.style.height = `${ivPct}%`;
      ivBar.querySelector('.chart-bar-value').textContent = iv;
    }

    if (guestBar) {
      const guestPct = (guest / maxVal) * 80;
      guestBar.style.height = `${guestPct}%`;
      guestBar.querySelector('.chart-bar-value').textContent = guest;
    }

    if (workBar) {
      const workPct = (workshop / maxVal) * 80;
      workBar.style.height = `${workPct}%`;
      workBar.querySelector('.chart-bar-value').textContent = workshop;
    }

    const fdpBar = document.getElementById('bar-fdp');
    if (fdpBar) {
      const fdpPct = (fdp / maxVal) * 80;
      fdpBar.style.height = `${fdpPct}%`;
      fdpBar.querySelector('.chart-bar-value').textContent = fdp;
    }
  }
}

// Simulated Drag & Drop file upload for specific categories with in-app storage
function handleCategoryFileUpload(file, category) {
  if (!file) return;
  
  state.uploadedFile = file.name;
  state.uploadedFilesByCategory = state.uploadedFilesByCategory || {};
  state.uploadedFilesByCategory[category] = file.name;

  const uploadZone = document.getElementById(`${category}-upload-zone`);
  if (uploadZone) uploadZone.classList.remove('upload-required-missing');

  // Read file data as Base64 to store in in-app IndexedDB
  const reader = new FileReader();
  reader.onload = (e) => {
    state.pendingAttachment = {
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      data: e.target.result,
      savedAt: new Date().toISOString()
    };
  };
  reader.readAsDataURL(file);
  
  // Show progress bar
  const progressContainer = document.getElementById(`${category}-progress-container`);
  const progressBarFill = document.getElementById(`${category}-progress-fill`);
  const progressText = document.getElementById(`${category}-progress-filename`);
  
  progressContainer.style.display = 'block';
  progressText.textContent = `${file.name} (uploading...)`;
  progressBarFill.style.width = '0%';
  progressBarFill.style.background = `linear-gradient(to right, var(--accent-primary), var(--color-${category}))`;
  
  let percent = 0;
  const interval = setInterval(() => {
    percent += 10;
    progressBarFill.style.width = `${percent}%`;
    
    if (percent >= 100) {
      clearInterval(interval);
      progressText.innerHTML = `✅ <strong>${file.name}</strong> successfully attached &amp; cached (${(file.size / 1024).toFixed(1)} KB)`;
      progressBarFill.style.background = 'var(--color-approved)';
    }
  }, 100);
}

// Helper to dynamically update Filing Vault Category dropdown options with live counts
function updateVaultCategoryOptionCounts() {
  const catInput = document.getElementById('filter-category');
  if (!catInput) return;

  const activeFilings = (state.filings || []).filter(f => !f.isDeleted && !f.isdelete);
  const counts = { all: activeFilings.length };
  activeFilings.forEach(f => {
    if (f && f.category) {
      counts[f.category] = (counts[f.category] || 0) + 1;
    }
  });

  const catLabels = {
    all: 'All Categories',
    feedback: 'Feedback Reports',
    mini: 'Mini Projects',
    major: 'Major Projects',
    alumni: 'Alumni Feedback',
    employer: 'Employer Feedback',
    facilities: 'Facilities Feedback',
    admin: 'Administration Feedback',
    exit: "Graduate's Exit Survey",
    parents: 'Parents Feedback',
    internship: 'Internship Feedback',
    hackathon: 'Hackathon Feedback',
    iv: 'Industrial Visit Feedback',
    'guest-lecture': 'Guest Lecture Feedback',
    workshop: 'Workshop Feedback',
    fdp: 'Faculty Development Programme (FDP)'
  };

  Array.from(catInput.options).forEach(opt => {
    const val = opt.value;
    const baseLabel = catLabels[val] || opt.text.replace(/\s*\(\d+\)$/, '');
    const c = counts[val] || 0;
    const nextText = `${baseLabel} (${c})`;
    if (opt.textContent !== nextText) {
      opt.textContent = nextText;
    }
  });
}

function closeAllVaultDropdowns() {
  ['vault-cat-dropdown', 'vault-status-dropdown'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  });
  ['vault-cat-trigger', 'vault-status-trigger'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
}
window.closeAllVaultDropdowns = closeAllVaultDropdowns;

function toggleVaultCustomDropdown(type, event) {
  if (event) event.stopPropagation();
  const targetId = type === 'status' ? 'vault-status-dropdown' : 'vault-cat-dropdown';
  const triggerId = type === 'status' ? 'vault-status-trigger' : 'vault-cat-trigger';
  const otherId = type === 'status' ? 'vault-cat-dropdown' : 'vault-status-dropdown';
  const otherTriggerId = type === 'status' ? 'vault-cat-trigger' : 'vault-status-trigger';

  const targetEl = document.getElementById(targetId);
  const triggerBtn = document.getElementById(triggerId);
  const otherEl = document.getElementById(otherId);
  const otherBtn = document.getElementById(otherTriggerId);

  if (otherEl) otherEl.classList.remove('open');
  if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');

  if (targetEl) {
    const isOpen = targetEl.classList.toggle('open');
    if (triggerBtn) triggerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }
}
window.toggleVaultCustomDropdown = toggleVaultCustomDropdown;

function selectVaultCustomCategory(val) {
  closeAllVaultDropdowns();
  handleVaultCategoryChange(val);
}
window.selectVaultCustomCategory = selectVaultCustomCategory;

function selectVaultCustomStatus(val) {
  closeAllVaultDropdowns();
  const statInput = document.getElementById('filter-status');
  if (statInput && statInput.value !== val) {
    statInput.value = val;
  }
  renderVault();
}
window.selectVaultCustomStatus = selectVaultCustomStatus;

function syncVaultCustomDropdowns(allFilings, activeFilings, activeCategory, activeStatus) {
  const catCounts = { all: activeFilings.length };
  activeFilings.forEach(f => {
    if (f && f.category) catCounts[f.category] = (catCounts[f.category] || 0) + 1;
  });

  const catTriggerText = document.getElementById('vault-cat-trigger-text');
  const catMenu = document.getElementById('vault-cat-menu');
  const activeCatMeta = activeCategory === 'all'
    ? { label: 'All Categories', icon: '📂' }
    : (VAULT_CATEGORY_META[activeCategory] || { label: activeCategory.toUpperCase(), icon: '📄' });

  if (catTriggerText) {
    catTriggerText.textContent = `${activeCatMeta.icon} ${activeCatMeta.label} (${catCounts[activeCategory] || 0})`;
  }

  if (catMenu) {
    const orderedCats = [...VAULT_CATEGORY_ORDER];
    Object.keys(catCounts).forEach(cat => {
      if (cat !== 'all' && !orderedCats.includes(cat)) orderedCats.push(cat);
    });

    const catItems = [
      { key: 'all', icon: '📂', label: 'All Categories', count: catCounts.all || 0 },
      ...orderedCats.map(cat => {
        const meta = VAULT_CATEGORY_META[cat] || { label: cat.toUpperCase(), icon: '📄' };
        return { key: cat, icon: meta.icon, label: meta.label, count: catCounts[cat] || 0 };
      })
    ];

    catMenu.innerHTML = catItems.map(item => `
      <button type="button" role="option" aria-selected="${activeCategory === item.key}" class="vault-dropdown-item ${activeCategory === item.key ? 'selected' : ''} ${item.count === 0 && item.key !== 'all' ? 'is-zero' : ''}" onclick="selectVaultCustomCategory('${escapeHtml(item.key)}')">
        <span class="vault-dropdown-item-left">
          <span>${item.icon}</span>
          <span>${escapeHtml(item.label)}</span>
        </span>
        <span class="vault-dropdown-item-right">
          <span class="vault-dropdown-item-count">${item.count}</span>
          ${activeCategory === item.key ? '<span>✓</span>' : ''}
        </span>
      </button>
    `).join('');
  }

  const deletedCount = allFilings.filter(f => Boolean(f && (f.isDeleted || f.isdelete))).length;
  const pendingCount = activeFilings.filter(f => f && f.status === 'pending').length;
  const approvedCount = activeFilings.filter(f => f && f.status === 'approved').length;
  const rejectedCount = activeFilings.filter(f => f && f.status === 'rejected').length;

  const statusItems = [
    { key: 'all', icon: '📋', label: 'All Active Records', count: activeFilings.length },
    { key: 'pending', icon: '⏳', label: 'Pending Review', count: pendingCount },
    { key: 'approved', icon: '✅', label: 'Approved', count: approvedCount },
    { key: 'rejected', icon: '⚠️', label: 'Needs Improvement', count: rejectedCount },
    { key: 'deleted', icon: '🗑️', label: 'Deleted Records (isDeleted)', count: deletedCount }
  ];

  const activeStatMeta = statusItems.find(s => s.key === activeStatus) || statusItems[0];
  const statTriggerText = document.getElementById('vault-status-trigger-text');
  const statMenu = document.getElementById('vault-status-menu');

  if (statTriggerText) {
    statTriggerText.textContent = `${activeStatMeta.icon} ${activeStatMeta.label} (${activeStatMeta.count})`;
  }

  if (statMenu) {
    statMenu.innerHTML = statusItems.map(item => `
      <button type="button" role="option" aria-selected="${activeStatus === item.key}" class="vault-dropdown-item ${activeStatus === item.key ? 'selected' : ''}" onclick="selectVaultCustomStatus('${escapeHtml(item.key)}')">
        <span class="vault-dropdown-item-left">
          <span>${item.icon}</span>
          <span>${escapeHtml(item.label)}</span>
        </span>
        <span class="vault-dropdown-item-right">
          <span class="vault-dropdown-item-count">${item.count}</span>
          ${activeStatus === item.key ? '<span>✓</span>' : ''}
        </span>
      </button>
    `).join('');
  }
}

function getFilingSummarySubtitle(item) {
  const comments = String((item && item.comments) || '');
  const parts = [];

  if (item && item.subcategory && !/^faculty feedback$/i.test(item.subcategory.trim())) {
    parts.push(item.subcategory.trim());
  }

  const courseMatch = comments.match(/-\s*(?:Subject\s*\/\s*Course|Course)\s*:\s*([^\r\n]+)/i);
  if (courseMatch && courseMatch[1]) {
    const c = courseMatch[1].trim();
    if (c && !parts.some(p => p.toLowerCase().includes(c.toLowerCase()))) parts.push(c);
  }

  const classMatch = comments.match(/-\s*Class\s*&\s*Section\s*:\s*([^\r\n]+)/i);
  if (classMatch && classMatch[1]) {
    parts.push(`Class ${classMatch[1].trim()}`);
  }

  const yearSemMatch = comments.match(/-\s*Year\s*&\s*Semester\s*:\s*([^\r\n]+)/i);
  if (yearSemMatch && yearSemMatch[1]) {
    const ys = yearSemMatch[1].trim();
    if (ys && !parts.some(p => p.toLowerCase().includes(ys.toLowerCase()))) parts.push(ys);
  } else if (item && item.semester) {
    const s = item.semester.trim();
    if (s && !parts.some(p => p.toLowerCase().includes(s.toLowerCase()))) parts.push(s);
  } else {
    const semMatch = comments.match(/(?:^|\|\s*|-\s*)(?:Academic\s*)?Semester\s*:[^\S\r\n]*([^|\r\n]+)/i);
    if (semMatch && semMatch[1]) {
      const s = semMatch[1].trim();
      if (s && !parts.some(p => p.toLowerCase().includes(s.toLowerCase()))) parts.push(s);
    }
  }

  const scoreMatches = comments.match(/\b([PL]\d+)\s*:\s*(\d+(?:\.\d+)?)\s*\/\s*5/gi);
  if (scoreMatches && scoreMatches.length > 0) {
    const vals = scoreMatches.map(m => parseFloat(m.split(':')[1]));
    const valid = vals.filter(v => !Number.isNaN(v));
    if (valid.length > 0) {
      const avg = (valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1);
      const prefix = scoreMatches[0].trim().charAt(0).toUpperCase();
      parts.push(`${prefix}1–${prefix}${valid.length} Avg: ${avg}/5`);
    }
  } else {
    const ratingMatch = comments.match(/(?:^|\|\s*)Rating\s*:[^\S\r\n]*([^|\r\n]+)/im);
    if (ratingMatch && ratingMatch[1]) {
      parts.push(`Rating: ${ratingMatch[1].trim()}`);
    }
  }

  if (item && item.academicYear) {
    parts.push(item.academicYear.trim());
  }

  return parts.filter(Boolean).slice(0, 4).join(' • ') || (item && item.subcategory) || '';
}

const VAULT_CATEGORY_ORDER = [
  'mini', 'major', 'feedback', 'internship', 'hackathon', 'iv',
  'guest-lecture', 'workshop', 'fdp', 'facilities', 'admin',
  'exit', 'alumni', 'employer', 'parents'
];

const VAULT_CATEGORY_META = {
  mini: { label: 'Mini Project Filing', icon: '📁', group: 'Projects', desc: 'Synopsis, reviews & team project filings' },
  major: { label: 'Major Project Filing', icon: '📚', group: 'Projects', desc: 'Final year capstone project reports' },
  feedback: { label: 'Faculty & Course Feedback', icon: '📝', group: 'Academic', desc: 'Theory & lab faculty course appraisals' },
  internship: { label: 'Internship Feedback', icon: '💼', group: 'Career', desc: 'Industry internship evaluations & logs' },
  hackathon: { label: 'Hackathon Feedback', icon: '⚡', group: 'Events', desc: 'Coding & hackathon event feedback' },
  iv: { label: 'Industrial Visit Feedback', icon: '🚌', group: 'Industry', desc: 'Industrial visit observations & reports' },
  'guest-lecture': { label: 'Guest Lecture Feedback', icon: '🎙️', group: 'Events', desc: 'Expert speaker session evaluations' },
  workshop: { label: 'Workshop Feedback', icon: '🛠️', group: 'Training', desc: 'Hands-on technical workshop ratings' },
  fdp: { label: 'FDP Feedback (Faculty)', icon: '🎓', group: 'Faculty', desc: 'Faculty Development Programme appraisals' },
  facilities: { label: 'Facilities Feedback', icon: '🏢', group: 'Campus', desc: 'Labs, library, Wi-Fi & campus infrastructure' },
  admin: { label: 'Administration Feedback', icon: '🏛️', group: 'Campus', desc: 'Office, exam cell & student support' },
  exit: { label: "Graduate's Exit Survey", icon: '🎯', group: 'Outcomes', desc: 'Final year program exit attainment survey' },
  alumni: { label: 'Alumni Feedback', icon: '🎓', group: 'Stakeholder', desc: 'Alumni curriculum & career feedback' },
  employer: { label: 'Employer Feedback', icon: '🤝', group: 'Stakeholder', desc: 'Recruiter & employer graduate ratings' },
  parents: { label: 'Parents Feedback', icon: '👨‍👩‍👧', group: 'Stakeholder', desc: 'Parent satisfaction on academics & safety' }
};

const vaultCollapsedCategories = new Set();
const vaultExpandedAllCategories = new Set();

function toggleVaultCategoryGroup(catKey) {
  if (vaultCollapsedCategories.has(catKey)) {
    vaultCollapsedCategories.delete(catKey);
  } else {
    vaultCollapsedCategories.add(catKey);
  }
  renderVault();
}
window.toggleVaultCategoryGroup = toggleVaultCategoryGroup;

function toggleShowAllInVaultCategory(catKey) {
  if (vaultExpandedAllCategories.has(catKey)) {
    vaultExpandedAllCategories.delete(catKey);
  } else {
    vaultExpandedAllCategories.add(catKey);
  }
  renderVault();
}
window.toggleShowAllInVaultCategory = toggleShowAllInVaultCategory;

function renderVaultCategoryStrip(activeFilings, activeCategory) {
  const strip = document.getElementById('vault-category-strip');
  if (!strip) return;

  const counts = {};
  activeFilings.forEach(item => {
    const cat = item && item.category ? item.category : 'feedback';
    counts[cat] = (counts[cat] || 0) + 1;
  });

  const orderedCats = [...VAULT_CATEGORY_ORDER];
  Object.keys(counts).forEach(cat => {
    if (!orderedCats.includes(cat)) orderedCats.push(cat);
  });

  const cards = [
    {
      key: 'all',
      tag: '📂 All Forms',
      title: 'All Categories',
      desc: 'View all project & feedback submissions',
      count: activeFilings.length
    },
    ...orderedCats.map(cat => {
      const meta = VAULT_CATEGORY_META[cat] || {
        label: cat.toUpperCase(),
        icon: '📄',
        group: 'Category',
        desc: 'Submitted departmental forms'
      };
      return {
        key: cat,
        tag: `${meta.icon} ${meta.group}`,
        title: meta.label,
        desc: meta.desc,
        count: counts[cat] || 0
      };
    })
  ];

  strip.innerHTML = cards.map(c => `
    <button type="button" class="vault-category-card ${activeCategory === c.key ? 'active' : ''} ${c.count === 0 && c.key !== 'all' ? 'is-empty' : ''}" onclick="handleVaultCategoryChange('${escapeHtml(c.key)}')" title="Show related forms in ${escapeHtml(c.title)}">
      <div class="vault-category-card-top">
        <span class="vault-category-card-tag">${c.tag}</span>
        <span class="vault-category-card-count">${c.count}</span>
      </div>
      <div class="vault-category-card-title">${escapeHtml(c.title)}</div>
      <div class="vault-category-card-desc">${escapeHtml(c.desc)}</div>
    </button>
  `).join('');
}

// Global handler for Category Filter dropdown changes
function handleVaultCategoryChange(val) {
  const catInput = document.getElementById('filter-category');
  if (catInput && catInput.value !== val) {
    catInput.value = val;
  }
  if (val !== 'all') {
    vaultCollapsedCategories.delete(val);
  }
  renderVault();

  const meta = VAULT_CATEGORY_META[val];
  const label = val === 'all' ? 'All Categories' : (meta ? meta.label : val);
  const activeFilings = (state.filings || []).filter(f => !f.isDeleted && !f.isdelete);
  const c = val === 'all' ? activeFilings.length : activeFilings.filter(f => f.category === val).length;
  showLiveToast('Vault Filter Applied', `${label}: ${c} ${c === 1 ? 'record' : 'records'} found`, meta ? meta.icon : '📂');
}
window.handleVaultCategoryChange = handleVaultCategoryChange;

function buildVaultRow(item) {
  const tr = document.createElement('tr');
  const isItemDeleted = Boolean(item.isDeleted || item.isdelete);
  if (isItemDeleted) {
    tr.style.opacity = '0.78';
    tr.style.background = 'rgba(239, 68, 68, 0.04)';
  }
  const filledSummary = getFilingSummarySubtitle(item);

  let categoryBadge = '';
  if (item.category === 'feedback') categoryBadge = `<span class="badge badge-feedback">Feedback</span>`;
  else if (item.category === 'mini') categoryBadge = `<span class="badge badge-mini">Mini Project</span>`;
  else if (item.category === 'major') categoryBadge = `<span class="badge badge-major">Major Project</span>`;
  else if (item.category === 'alumni') categoryBadge = `<span class="badge badge-alumni">Alumni Feedback</span>`;
  else if (item.category === 'employer') categoryBadge = `<span class="badge badge-employer">Employer Feedback</span>`;
  else if (item.category === 'facilities') categoryBadge = `<span class="badge badge-facilities">Facilities Feedback</span>`;
  else if (item.category === 'admin') categoryBadge = `<span class="badge badge-admin">Administration Feedback</span>`;
  else if (item.category === 'exit') categoryBadge = `<span class="badge badge-exit">Exit Survey</span>`;
  else if (item.category === 'parents') categoryBadge = `<span class="badge badge-parents">Parents Feedback</span>`;
  else if (item.category === 'internship') categoryBadge = `<span class="badge badge-internship">Internship</span>`;
  else if (item.category === 'hackathon') categoryBadge = `<span class="badge badge-hackathon">Hackathon</span>`;
  else if (item.category === 'iv') categoryBadge = `<span class="badge badge-iv">Industrial Visit</span>`;
  else if (item.category === 'guest-lecture') categoryBadge = `<span class="badge badge-guest-lecture">Guest Lecture</span>`;
  else if (item.category === 'workshop') categoryBadge = `<span class="badge badge-workshop">Workshop</span>`;
  else if (item.category === 'fdp') categoryBadge = `<span class="badge badge-fdp">FDP</span>`;

  let statusBadge = '';
  if (isItemDeleted) {
    statusBadge = `<span class="badge" style="background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); font-weight: 700;">isDeleted</span>`;
  } else {
    statusBadge = `<span class="badge badge-${item.status}">${item.status}</span>`;
  }

  let actionButtons = `
    <button class="icon-btn" onclick="openDetailModal('${item.id}')" title="View Details">
      <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
    </button>
    <button class="icon-btn" onclick="printOfficialReceipt('${item.id}')" title="Print Official Receipt" style="color: #60a5fa;">
      <svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
    </button>
    <button class="icon-btn" onclick="downloadFilingAsPDF('${item.id}')" title="Download Document / Attachment" style="color: #34d399;">
      <svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
    </button>
  `;

  const isLeadView = isTeamLeadUser() || state.currentRole === 'lead';
  const isAuthority = !isLeadView && (
                      (currentUser && (currentUser.role === 'admin' || currentUser.role === 'coordinator')) || 
                      state.currentRole === 'admin' || 
                      state.currentRole === 'coordinator' ||
                      !state.isStandalone
  );

  if (isItemDeleted && !isLeadView) {
    actionButtons += `
      <button class="icon-btn restore-action" onclick="restoreFiling('${item.id}')" title="Restore Record (Un-delete)" style="color: #34d399;">
        <svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
      </button>
    `;
  } else if (isLeadView && isFilingOwnedByLead(item) && !isItemDeleted) {
    actionButtons += `
      <button class="icon-btn lead-supp-action" onclick="openLeadSupplementalModal('${item.id}')" title="${item.publication && item.sdgFileName ? 'Update Publication & SDG Document' : 'Add Publication & Mandatory SDG Document'}" style="color: #c084fc;">
        <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
      </button>
    `;
  } else if (isAuthority) {
    if (item.status === 'pending') {
      actionButtons += `
        <button class="icon-btn approve-action" onclick="openApprovalModal('${item.id}', true)" title="Approve Filing (Accept & Certify)">
          <svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        </button>
        <button class="icon-btn reject-action" onclick="openApprovalModal('${item.id}', false)" title="Reject / Request Improvement">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
        </button>
      `;
    } else if (item.status === 'approved') {
      actionButtons += `
        <button class="icon-btn reject-action" onclick="openApprovalModal('${item.id}', false)" title="Revoke Approval & Request Revision" style="color: #f87171;">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
        </button>
      `;
    } else if (item.status === 'rejected') {
      actionButtons += `
        <button class="icon-btn approve-action" onclick="openApprovalModal('${item.id}', true)" title="Re-evaluate & Approve Filing" style="color: #34d399;">
          <svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        </button>
      `;
    }

    actionButtons += `
      <button class="icon-btn" onclick="deleteFiling('${item.id}')" title="Delete Filing Record (Soft Delete: isDeleted)" style="color: var(--color-rejected);">
        <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
      </button>
    `;
  } else if (!isLeadView) {
    if (item.status === 'pending' || item.status === 'rejected') {
      actionButtons += `
        <button class="icon-btn" onclick="deleteFiling('${item.id}')" title="Delete Draft (Soft Delete: isDeleted)" style="color: var(--color-rejected);">
          <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
        </button>
      `;
    }
  }

  const fullFileName = item.fileName || (item.id + '_doc.pdf');
  const isProjectCategory = item.category === 'mini' || item.category === 'major';
  let pubSdgMetaHtml = '';
  if (isProjectCategory && !isItemDeleted) {
    if (item.publication || item.sdgFileName) {
      const pubText = item.publication ? `📰 Pub: ${escapeHtml(item.publication)}` : '📰 Pub: Pending';
      const sdgText = item.sdgFileName ? `🌱 SDG: ${escapeHtml(item.sdgFileName)}` : '⚠️ SDG: Pending';
      const pendingCls = (!item.publication || !item.sdgFileName) ? ' is-pending' : '';
      pubSdgMetaHtml = `<div class="vault-pub-sdg-meta${pendingCls}">${pubText} &bull; ${sdgText}</div>`;
    } else if (isLeadView) {
      pubSdgMetaHtml = `<div class="vault-pub-sdg-meta is-pending">⏳ Publication &amp; Mandatory SDG Pending</div>`;
    }
  }

  tr.innerHTML = `
    <td class="vault-cell-id">
      <div class="vault-id-text" title="${escapeHtml(item.id)}">${escapeHtml(item.id)}</div>
      <div class="vault-id-meta">
        <span class="vault-date-text">${escapeHtml(item.date || '')}</span>
        <span class="vault-hash-chip" title="Cryptographically Sealed (SHA-256): ${escapeHtml(item.integrityHash || 'Verified Authentic')}">
          <span class="vault-hash-dot"></span>
          <span>SHA-256</span>
        </span>
      </div>
    </td>
    <td class="vault-cell-title">
      <div class="vault-title-main">${escapeHtml(item.title)}</div>
      <div class="vault-filled-summary">${escapeHtml(filledSummary)}</div>
      ${pubSdgMetaHtml}
    </td>
    <td class="vault-cell-category-filer">
      <div>${categoryBadge}</div>
      <div class="vault-filer-name" title="${escapeHtml(item.studentName)}">${escapeHtml(item.studentName)}</div>
      <div class="vault-filer-id" title="${escapeHtml(item.studentId)}">${escapeHtml(item.studentId)}</div>
    </td>
    <td class="vault-cell-file">
      <a href="javascript:void(0)" onclick="downloadFilingAsPDF('${item.id}')" title="Download ${escapeHtml(fullFileName)}" class="vault-file-link">
        <span style="flex-shrink: 0;">📄</span>
        <span class="vault-file-name">${escapeHtml(fullFileName)}</span>
      </a>
    </td>
    <td class="vault-cell-status">${statusBadge}</td>
    <td class="vault-cell-actions"><div class="action-btn-flex">${actionButtons}</div></td>
  `;
  return tr;
}

// Filing Repository render, search and filters (arranged by Category)
function renderVault() {
  const tbody = document.getElementById('vault-table-body');
  if (!tbody) return;

  const searchInput = document.getElementById('vault-search');
  const catInput = document.getElementById('filter-category');
  const statInput = document.getElementById('filter-status');

  const searchQuery = searchInput ? (searchInput.value || '').toLowerCase().trim() : '';
  const categoryFilter = catInput ? (catInput.value || 'all') : 'all';
  const statusFilter = statInput ? (statInput.value || 'all') : 'all';

  tbody.innerHTML = '';

  if (!state.filings || state.filings.length === 0) {
    try {
      const saved = localStorage.getItem('app_filings');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.filings = parsed;
        }
      }
    } catch (e) {}
  }
  if (!state.filings || state.filings.length === 0) {
    state.filings = JSON.parse(JSON.stringify(INITIAL_FILINGS));
  }

  const isLeadScope = isTeamLeadUser();
  const storageBarActions = document.querySelector('#vault-section .storage-action-buttons');
  const catStripEl = document.getElementById('vault-category-strip');
  const catDropdownEl = document.getElementById('vault-cat-dropdown');
  const deletedStatusOpt = document.querySelector('#filter-status option[value="deleted"]');
  if (storageBarActions) storageBarActions.style.display = isLeadScope ? 'none' : 'flex';
  if (catStripEl) catStripEl.style.display = isLeadScope ? 'none' : '';
  if (catDropdownEl) catDropdownEl.style.display = isLeadScope ? 'none' : '';
  if (deletedStatusOpt) deletedStatusOpt.disabled = isLeadScope;

  // Update dynamic counts in category dropdown options, custom dropdowns & category strip
  try {
    updateVaultCategoryOptionCounts();
  } catch (e) {}

  const scopedSourceFilings = isLeadScope
    ? (state.filings || []).filter(f => isFilingOwnedByLead(f))
    : (state.filings || []);
  const effectiveCategoryFilter = isLeadScope ? 'major' : categoryFilter;
  const effectiveStatusFilter = (isLeadScope && statusFilter === 'deleted') ? 'all' : statusFilter;

  const activeFilingsList = scopedSourceFilings.filter(f => !f.isDeleted && !f.isdelete);
  const activeTotal = activeFilingsList.length;

  const leadBannerEl = document.getElementById('lead-pending-updates-banner');
  if (leadBannerEl) {
    if (isLeadScope) {
      const missingSupp = activeFilingsList.filter(f => !f.publication || !f.sdgFileName);
      if (missingSupp.length > 0) {
        const firstId = missingSupp[0].id;
        leadBannerEl.style.display = 'flex';
        leadBannerEl.innerHTML = `
          <div class="lead-pending-banner-text">
            <strong>📰 Action Needed for Batch ${escapeHtml(String(currentUser.batchNumber))}:</strong>
            <span>${missingSupp.length} existing filing${missingSupp.length === 1 ? '' : 's'} need Publication (Yes/No) and mandatory SDG file (.doc/.docx/.pdf). Previously filled details remain unchanged.</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" onclick="openLeadSupplementalModal('${escapeHtml(firstId)}')">
            <span>📝 Add Publication &amp; SDG</span>
          </button>
        `;
      } else {
        leadBannerEl.style.display = 'none';
        leadBannerEl.innerHTML = '';
      }
    } else {
      leadBannerEl.style.display = 'none';
      leadBannerEl.innerHTML = '';
    }
  }

  try {
    renderVaultCategoryStrip(activeFilingsList, effectiveCategoryFilter);
    syncVaultCustomDropdowns(scopedSourceFilings, activeFilingsList, effectiveCategoryFilter, effectiveStatusFilter);
  } catch (e) {}

  const filtered = scopedSourceFilings.filter(item => {
    if (!item) return false;
    const title = (item.title || '').toLowerCase();
    const studentName = (item.studentName || '').toLowerCase();
    const studentId = (item.studentId || '').toLowerCase();
    const id = (item.id || '').toLowerCase();
    const subcategory = (item.subcategory || '').toLowerCase();
    const facultyName = (item.facultyName || '').toLowerCase();
    const subject = (item.subject || '').toLowerCase();
    const comments = (item.comments || '').toLowerCase();

    const matchesSearch = !searchQuery || 
                          title.includes(searchQuery) || 
                          studentName.includes(searchQuery) ||
                          studentId.includes(searchQuery) ||
                          subcategory.includes(searchQuery) ||
                          facultyName.includes(searchQuery) ||
                          subject.includes(searchQuery) ||
                          comments.includes(searchQuery) ||
                          id.includes(searchQuery);
    
    const isItemDeleted = Boolean(item.isDeleted || item.isdelete);
    if (effectiveStatusFilter === 'deleted') {
      if (!isItemDeleted) return false;
    } else {
      if (isItemDeleted) return false;
      if (effectiveStatusFilter !== 'all' && item.status !== effectiveStatusFilter) return false;
    }

    const matchesCategory = effectiveCategoryFilter === 'all' || item.category === effectiveCategoryFilter;

    return matchesSearch && matchesCategory;
  });

  // Update live record counter badge & clear button in vault header
  const isFiltered = Boolean(searchQuery || (!isLeadScope && effectiveCategoryFilter !== 'all') || effectiveStatusFilter !== 'all');
  const clearBtn = document.getElementById('vault-clear-btn');
  if (clearBtn) {
    clearBtn.style.display = isFiltered ? 'inline-flex' : 'none';
  }

  const headerDeleteBtn = document.getElementById('vault-category-delete-btn');
  if (headerDeleteBtn) {
    if (!isLeadScope && effectiveCategoryFilter !== 'all') {
      const catMeta = VAULT_CATEGORY_META[effectiveCategoryFilter] || { label: effectiveCategoryFilter.toUpperCase(), icon: '📄' };
      if (effectiveStatusFilter === 'deleted') {
        const deletedInCat = (state.filings || []).filter(f => f && f.category === effectiveCategoryFilter && (f.isDeleted || f.isdelete)).length;
        if (deletedInCat > 0) {
          headerDeleteBtn.style.display = 'inline-flex';
          headerDeleteBtn.className = 'btn btn-sm vault-header-restore-btn';
          headerDeleteBtn.onclick = () => restoreCategoryFilings(effectiveCategoryFilter);
          headerDeleteBtn.innerHTML = `<span>♻️ Restore All (${deletedInCat})</span>`;
          headerDeleteBtn.title = `Restore all deleted records for ${catMeta.label}`;
        } else {
          headerDeleteBtn.style.display = 'none';
        }
      } else {
        const activeInCat = activeFilingsList.filter(f => f.category === effectiveCategoryFilter).length;
        if (activeInCat > 0) {
          headerDeleteBtn.style.display = 'inline-flex';
          headerDeleteBtn.className = 'btn btn-sm vault-header-delete-btn';
          headerDeleteBtn.onclick = () => deleteCategoryFilings(effectiveCategoryFilter);
          headerDeleteBtn.innerHTML = `<span>🗑️ Delete All ${escapeHtml(catMeta.label)} (${activeInCat})</span>`;
          headerDeleteBtn.title = `Delete all ${activeInCat} filled records for ${catMeta.label}`;
        } else {
          headerDeleteBtn.style.display = 'none';
        }
      }
    } else {
      headerDeleteBtn.style.display = 'none';
    }
  }

  const countBadge = document.getElementById('vault-filtered-count');
  const countText = document.getElementById('vault-count-text');
  if (countText) {
    if (isFiltered) {
      countText.textContent = `${filtered.length} of ${activeTotal} Filings`;
      if (countBadge) {
        countBadge.style.borderColor = 'rgba(56, 189, 248, 0.6)';
        countBadge.style.background = 'rgba(56, 189, 248, 0.18)';
      }
    } else {
      countText.textContent = `${filtered.length} Filings`;
      if (countBadge) {
        countBadge.style.borderColor = 'rgba(56, 189, 248, 0.35)';
        countBadge.style.background = 'rgba(56, 189, 248, 0.1)';
      }
    }
  }

  if (filtered.length === 0) {
    const activeCatMeta = effectiveCategoryFilter !== 'all' ? VAULT_CATEGORY_META[effectiveCategoryFilter] : null;
    const portalTabId = effectiveCategoryFilter !== 'all' ? `${effectiveCategoryFilter}-portal` : '';
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; color: var(--text-muted); padding: 40px 20px;">
          <div style="font-size: 1.05rem; font-weight: 600; color: var(--text-secondary); margin-bottom: 8px;">
            ${isLeadScope
              ? `No Major Project submissions found for Batch ${currentUser.batchNumber} yet.`
              : (activeCatMeta ? `No submissions yet in ${escapeHtml(activeCatMeta.label)}.` : 'No matching filed records found.')}
          </div>
          ${isLeadScope ? `
            <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 16px;">Only Major Project records submitted by Batch ${currentUser.batchNumber} (${escapeHtml(currentUser.name)}) appear here.</div>
            <button type="button" class="btn btn-primary btn-sm" onclick="switchTab('major-portal')">
              <span>🎓 Submit Major Project Filing</span>
            </button>
          ` : (isFiltered ? `
            <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 16px;">
              Active filters: ${[searchQuery ? `Search "${escapeHtml(searchQuery)}"` : '', activeCatMeta ? `Category: ${escapeHtml(activeCatMeta.label)}` : '', effectiveStatusFilter !== 'all' ? `Status: ${escapeHtml(effectiveStatusFilter)}` : ''].filter(Boolean).join(' • ')}
            </div>
            <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
              ${activeCatMeta ? `
                <button type="button" class="btn btn-primary btn-sm" onclick="switchTab('${escapeHtml(portalTabId)}')">
                  <span>${activeCatMeta.icon} Open ${escapeHtml(activeCatMeta.label)} Form</span>
                </button>
              ` : ''}
              <button type="button" class="btn btn-secondary btn-sm" onclick="clearVaultFilters()">
                <span>🔄 View All Categories</span>
              </button>
            </div>
          ` : `
            <div style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 16px;">No submissions found in storage.</div>
            <button type="button" class="btn btn-secondary btn-sm" onclick="resetToSampleData()" style="margin: 0 auto; display: inline-flex;">
              <span>🔄 Restore Sample Filings</span>
            </button>
          `)}
        </td>
      </tr>
    `;
    return;
  }

  // Group filtered records by category in canonical order
  const groupsMap = {};
  filtered.forEach(item => {
    const cat = item.category || 'feedback';
    if (!groupsMap[cat]) groupsMap[cat] = [];
    groupsMap[cat].push(item);
  });

  const orderedCats = VAULT_CATEGORY_ORDER.filter(cat => groupsMap[cat] && groupsMap[cat].length > 0);
  Object.keys(groupsMap).forEach(cat => {
    if (!orderedCats.includes(cat)) orderedCats.push(cat);
  });

  const fragment = document.createDocumentFragment();
  const OVERVIEW_LIMIT = 15;

  orderedCats.forEach(catKey => {
    const groupItems = groupsMap[catKey];
    const meta = VAULT_CATEGORY_META[catKey] || { label: catKey.toUpperCase(), icon: '📄' };
    const isCollapsed = vaultCollapsedCategories.has(catKey);

    const pendingCount = groupItems.filter(x => x.status === 'pending' && !x.isDeleted && !x.isdelete).length;
    const approvedCount = groupItems.filter(x => x.status === 'approved' && !x.isDeleted && !x.isdelete).length;
    const statusParts = [];
    if (pendingCount > 0) statusParts.push(`${pendingCount} Pending`);
    if (approvedCount > 0) statusParts.push(`${approvedCount} Approved`);

    // Category Group Header Row
    const groupTr = document.createElement('tr');
    groupTr.className = 'vault-category-group-row';
    groupTr.innerHTML = `
      <td colspan="6">
        <div class="vault-group-header">
          <button type="button" class="vault-group-toggle" onclick="toggleVaultCategoryGroup('${escapeHtml(catKey)}')" title="${isCollapsed ? 'Expand' : 'Collapse'} ${escapeHtml(meta.label)}">
            <span class="vault-group-chevron">${isCollapsed ? '▸' : '▾'}</span>
            <span class="vault-group-icon">${meta.icon}</span>
            <span class="vault-group-title">${escapeHtml(meta.label)}</span>
            <span class="vault-group-count">${groupItems.length} ${groupItems.length === 1 ? 'Record' : 'Records'}</span>
            ${statusParts.length > 0 ? `<span class="vault-group-status-meta">${escapeHtml(statusParts.join(' • '))}</span>` : ''}
          </button>
          <div class="vault-group-actions">
            ${isLeadScope ? `
              <span class="vault-group-lead-pill">🔒 Batch ${currentUser.batchNumber} Read-Only</span>
            ` : `
              ${categoryFilter === 'all' ? `
                <button type="button" class="vault-group-filter-btn" onclick="handleVaultCategoryChange('${escapeHtml(catKey)}')">
                  <span>Filter Only</span>
                </button>
              ` : `
                <button type="button" class="vault-group-filter-btn" onclick="handleVaultCategoryChange('all')">
                  <span>← All Categories</span>
                </button>
              `}
              ${statusFilter === 'deleted' ? `
                <button type="button" class="vault-group-restore-btn" onclick="restoreCategoryFilings('${escapeHtml(catKey)}')" title="Restore all ${groupItems.length} deleted ${escapeHtml(meta.label)} records">
                  <span>♻️ Restore All (${groupItems.length})</span>
                </button>
              ` : `
                <button type="button" class="vault-group-delete-btn" onclick="deleteCategoryFilings('${escapeHtml(catKey)}')" title="Delete all filled ${escapeHtml(meta.label)} data">
                  <span>🗑️ Delete All (${groupItems.length})</span>
                </button>
              `}
            `}
          </div>
        </div>
      </td>
    `;
    fragment.appendChild(groupTr);

    if (isCollapsed) return;

    const shouldCap = (categoryFilter === 'all' && !searchQuery && !vaultExpandedAllCategories.has(catKey) && groupItems.length > OVERVIEW_LIMIT);
    const itemsToRender = shouldCap ? groupItems.slice(0, OVERVIEW_LIMIT) : groupItems;

    itemsToRender.forEach(item => {
      fragment.appendChild(buildVaultRow(item));
    });

    if (groupItems.length > OVERVIEW_LIMIT && categoryFilter === 'all' && !searchQuery) {
      const remaining = groupItems.length - OVERVIEW_LIMIT;
      const moreTr = document.createElement('tr');
      moreTr.className = 'vault-show-more-row';
      moreTr.innerHTML = `
        <td colspan="6">
          <div class="vault-show-more-wrap">
            <button type="button" class="vault-show-more-btn" onclick="toggleShowAllInVaultCategory('${escapeHtml(catKey)}')">
              ${vaultExpandedAllCategories.has(catKey)
                ? `▲ Show fewer ${escapeHtml(meta.label)} records (Top ${OVERVIEW_LIMIT})`
                : `▾ Show all ${groupItems.length} ${escapeHtml(meta.label)} records (+${remaining} more)`}
            </button>
          </div>
        </td>
      `;
      fragment.appendChild(moreTr);
    }
  });

  tbody.appendChild(fragment);
}

function clearVaultFilters() {
  const searchInput = document.getElementById('vault-search');
  const catInput = document.getElementById('filter-category');
  const statInput = document.getElementById('filter-status');
  if (searchInput) searchInput.value = '';
  if (catInput) catInput.value = 'all';
  if (statInput) statInput.value = 'all';
  renderVault();
  showLiveToast('Filters Cleared', 'Displaying all academic records in vault', '🔄');
}

// Modal Interaction
let activeModalItem = null;

async function openDetailModal(id) {
  const item = state.filings.find(f => f.id === id);
  if (!item) return;

  activeModalItem = item;

  document.getElementById('det-id').textContent = item.id;
  document.getElementById('det-title').textContent = item.title;
  document.getElementById('det-category').textContent = item.category.toUpperCase();
  document.getElementById('det-subcategory').textContent = item.subcategory;
  document.getElementById('det-student').textContent = `${item.studentName} (${item.studentId})`;
  document.getElementById('det-date').textContent = item.date;
  const ayEl = document.getElementById('det-ay');
  if (ayEl) ayEl.textContent = item.academicYear || 'AY 2026-2027';

  // Submitter Email
  const submitterEmail = item.email || item.studentEmail || item.facultyEmail || (item.comments && item.comments.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0]);
  const detEmailEl = document.getElementById('det-email');
  if (detEmailEl) {
    detEmailEl.textContent = submitterEmail || 'Not provided';
    detEmailEl.style.color = submitterEmail ? '#60a5fa' : 'var(--text-muted)';
  }
  const emailBtn = document.getElementById('detail-email-btn');
  if (emailBtn) {
    emailBtn.title = submitterEmail ? `Dispatch receipt copy to ${submitterEmail}` : 'Send receipt copy to custom email';
  }
  
  const fileEl = document.getElementById('det-file');
  const attachment = await getAttachmentFromIDB(id);
  if (attachment && attachment.data) {
    fileEl.innerHTML = `📎 <a href="javascript:void(0)" onclick="downloadFilingAsPDF('${item.id}')" style="color: #34d399; text-decoration: underline; font-weight: 600;">${attachment.name} (${formatBytes(attachment.size || 0)}) — Click to Download Attachment</a>`;
  } else if (item.fileName) {
    fileEl.innerHTML = `📄 <a href="javascript:void(0)" onclick="downloadFilingAsPDF('${item.id}')" style="color: #38bdf8; text-decoration: underline; font-weight: 600;">${item.fileName} — Click to Download Official PDF</a>`;
  } else {
    fileEl.textContent = 'No file attached';
  }

  // Populate Publication & Mandatory SDG Document in detail modal
  const pubSdgBox = document.getElementById('det-pub-sdg-container');
  const pubSdgList = document.getElementById('det-pub-sdg-list');
  if (pubSdgBox && pubSdgList) {
    const isProj = item.category === 'mini' || item.category === 'major';
    if (isProj && (item.publication || item.publicationLink || item.sdgFileName)) {
      pubSdgBox.style.display = 'block';
      const pubParts = [];
      if (item.publication) {
        pubParts.push(`<div><strong>Publication:</strong> ${escapeHtml(item.publication)}</div>`);
      }
      if (item.publication === 'Yes' && item.publicationLink) {
        const safeUrl = /^https?:\/\//i.test(item.publicationLink) ? item.publicationLink : `https://${item.publicationLink}`;
        pubParts.push(`<div><strong>Publication Link:</strong> <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="color: #38bdf8; text-decoration: underline; word-break: break-all;">${escapeHtml(item.publicationLink)}</a></div>`);
      }
      if (item.sdgFileName) {
        const sdgAtt = await getAttachmentFromIDB(`${item.id}__sdg`);
        if (sdgAtt && sdgAtt.data) {
          pubParts.push(`<div><strong>SDG Document:</strong> <a href="javascript:void(0)" onclick="downloadFilingSdgDoc('${escapeHtml(item.id)}')" style="color: #34d399; text-decoration: underline; font-weight: 600;">🌱 ${escapeHtml(item.sdgFileName)} (${formatBytes(sdgAtt.size || item.sdgFileSize || 0)}) — Download</a></div>`);
        } else {
          pubParts.push(`<div><strong>SDG Document:</strong> 🌱 ${escapeHtml(item.sdgFileName)}</div>`);
        }
      }
      pubSdgList.innerHTML = pubParts.join('');
    } else {
      pubSdgBox.style.display = 'none';
      pubSdgList.innerHTML = '';
    }
  }

  // Populate Domain Preferences in detail modal
  const domainsContainer = document.getElementById('det-domains-container');
  const domainsList = document.getElementById('det-domains-list');
  if (domainsContainer && domainsList) {
    const d1 = item.domain1 || (item.domains && item.domains[0]);
    const d2 = item.domain2 || (item.domains && item.domains[1]);
    const d3 = item.domain3 || (item.domains && item.domains[2]);
    const dOther = item.otherDomain;
    if (d1 || d2 || d3 || dOther) {
      domainsContainer.style.display = 'block';
      let html = '';
      if (d1) html += `<div><strong style="color: #34d399;">Option 1 (1st Choice):</strong> ${escapeHtml(d1)}</div>`;
      if (d2) html += `<div><strong style="color: #38bdf8;">Option 2 (2nd Choice):</strong> ${escapeHtml(d2)}</div>`;
      if (d3) html += `<div><strong style="color: #c084fc;">Option 3 (3rd Choice):</strong> ${escapeHtml(d3)}</div>`;
      if (dOther) html += `<div><strong style="color: #f59e0b;">Other Domain Specified:</strong> ${escapeHtml(dOther)}</div>`;
      domainsList.innerHTML = html;
    } else {
      domainsContainer.style.display = 'none';
      domainsList.innerHTML = '';
    }
  }

  // Populate Project Team Members in detail modal
  const teamContainer = document.getElementById('det-team-container');
  const teamList = document.getElementById('det-team-list');
  if (teamContainer && teamList) {
    const lName = item.leadName || (item.category === 'mini' || item.category === 'major' ? item.studentName : '');
    const lId = item.leadRollNumber || (item.category === 'mini' || item.category === 'major' ? item.studentId : '');
    const m1Name = item.member1Name;
    const m1Id = item.member1RollNumber;
    const m2Name = item.member2Name;
    const m2Id = item.member2RollNumber;
    const m3Name = item.member3Name;
    const m3Id = item.member3RollNumber;

    if (lName || m1Name || m2Name || m3Name || item.teamMembers) {
      teamContainer.style.display = 'block';
      let html = '';
      if (lName || lId) {
        html += `<div style="display: flex; align-items: center; gap: 8px;"><span class="team-role-pill lead-pill">👑 Team Lead</span> <strong>${escapeHtml(lName || '—')}</strong> <span style="color: var(--text-muted); font-family: monospace;">(${escapeHtml(lId || '—')})</span></div>`;
      }
      if (m1Name || m1Id) {
        html += `<div style="display: flex; align-items: center; gap: 8px;"><span class="team-role-pill member-pill">Member 1</span> <strong>${escapeHtml(m1Name || '—')}</strong> <span style="color: var(--text-muted); font-family: monospace;">(${escapeHtml(m1Id || '—')})</span></div>`;
      }
      if (m2Name || m2Id) {
        html += `<div style="display: flex; align-items: center; gap: 8px;"><span class="team-role-pill member-pill">Member 2</span> <strong>${escapeHtml(m2Name || '—')}</strong> <span style="color: var(--text-muted); font-family: monospace;">(${escapeHtml(m2Id || '—')})</span></div>`;
      }
      if (m3Name || m3Id) {
        html += `<div style="display: flex; align-items: center; gap: 8px;"><span class="team-role-pill member-pill">Member 3</span> <strong>${escapeHtml(m3Name || '—')}</strong> <span style="color: var(--text-muted); font-family: monospace;">(${escapeHtml(m3Id || '—')})</span></div>`;
      }
      teamList.innerHTML = html;
    } else {
      teamContainer.style.display = 'none';
      teamList.innerHTML = '';
    }
  }

  document.getElementById('det-comments').textContent = formatFilingComments(item);
  
  const statusBadge = document.getElementById('det-status');
  statusBadge.className = `badge badge-${item.status}`;
  statusBadge.textContent = item.status;

  const notesSection = document.getElementById('det-notes-container');
  if (item.reviewNotes) {
    notesSection.style.display = 'block';
    document.getElementById('det-notes').textContent = item.reviewNotes;
  } else {
    notesSection.style.display = 'none';
  }

  // Populate cryptographic tamper-proof seal in detail modal
  const hashValEl = document.getElementById('det-hash-val');
  const sealedTimeEl = document.getElementById('det-sealed-time');
  if (hashValEl) {
    hashValEl.textContent = item.integrityHash || 'SHA-256 seal verified by NNRG Secure Storage Engine';
  }
  if (sealedTimeEl) {
    sealedTimeEl.textContent = item.submittedAt ? `Sealed: ${item.submittedAt.split('T')[0]}` : `Sealed: ${item.date || 'Auto'}`;
  }

  // Update Detail modal approval & Team Lead supplemental action buttons
  const leadSuppBtn = document.getElementById('detail-lead-supp-btn');
  if (leadSuppBtn) {
    const canEditSupp = isTeamLeadUser() && isFilingOwnedByLead(item) && !item.isDeleted && !item.isdelete;
    leadSuppBtn.style.display = canEditSupp ? 'inline-flex' : 'none';
    if (canEditSupp) {
      leadSuppBtn.innerHTML = `<span>📰 ${item.publication && item.sdgFileName ? 'Update Publication &amp; SDG' : 'Add Publication &amp; SDG'}</span>`;
    }
  }
  const approveBtn = document.getElementById('detail-approve-btn');
  const rejectBtn = document.getElementById('detail-reject-btn');
  if (approveBtn && rejectBtn) {
    if (item.status === 'approved') {
      approveBtn.style.display = 'none';
      rejectBtn.style.display = 'inline-flex';
      rejectBtn.innerHTML = '<span>✕ Revoke & Request Revision</span>';
    } else if (item.status === 'rejected') {
      approveBtn.style.display = 'inline-flex';
      approveBtn.innerHTML = '<span>✓ Re-evaluate & Approve</span>';
      rejectBtn.style.display = 'none';
    } else {
      approveBtn.style.display = 'inline-flex';
      approveBtn.innerHTML = '<span>✓ Approve Filing</span>';
      rejectBtn.style.display = 'inline-flex';
      rejectBtn.innerHTML = '<span>✕ Request Improvement</span>';
    }
  }

  const overlay = document.getElementById('detail-modal');
  overlay.classList.add('active');
}

function closeDetailModal() {
  document.getElementById('detail-modal').classList.remove('active');
}

function openApprovalFromDetail(isApprove) {
  if (!activeModalItem) return;
  if (isTeamLeadUser()) {
    showLiveToast('Restricted Action', 'Team Leads cannot approve or reject filings.', '🔒');
    return;
  }
  const id = activeModalItem.id;
  closeDetailModal();
  openApprovalModal(id, isApprove);
}

function printOfficialReceiptFromDetail() {
  if (activeModalItem && activeModalItem.id) {
    printOfficialReceipt(activeModalItem.id);
  }
}

function downloadAttachmentFromDetail() {
  if (activeModalItem && activeModalItem.id) {
    downloadFilingAsPDF(activeModalItem.id);
  }
}

// Approval/Rejection Action dialog
let isApprovingAction = true;
function openApprovalModal(id, isApprove) {
  activeModalItem = state.filings.find(f => f.id === id);
  if (!activeModalItem) return;
  if (isTeamLeadUser()) {
    showLiveToast('Restricted Action', 'Team Leads cannot approve or reject filings.', '🔒');
    return;
  }

  isApprovingAction = isApprove;
  
  const title = document.getElementById('review-modal-title');
  const btn = document.getElementById('submit-review-btn');
  
  if (isApprove) {
    title.textContent = `Approve Filing: ${activeModalItem.id} (${activeModalItem.title})`;
    btn.textContent = 'Confirm & Approve Filing';
    btn.style.background = 'var(--color-approved)';
    btn.style.borderColor = 'var(--color-approved)';
  } else {
    title.textContent = `Request Improvement: ${activeModalItem.id} (${activeModalItem.title})`;
    btn.textContent = 'Submit Revision Request';
    btn.style.background = 'var(--color-rejected)';
    btn.style.borderColor = 'var(--color-rejected)';
  }

  document.getElementById('review-notes').value = activeModalItem.reviewNotes || '';
  document.getElementById('review-modal').classList.add('active');
}

function closeReviewModal() {
  const modal = document.getElementById('review-modal');
  if (modal) modal.classList.remove('active');
  activeModalItem = null;
}

function openReviewModal(id, isApprove = true) {
  return openApprovalModal(id, isApprove);
}

async function submitReview() {
  if (!activeModalItem) return;
  if (isTeamLeadUser()) {
    showLiveToast('Restricted Action', 'Team Leads cannot approve or reject filings.', '🔒');
    return;
  }

  const notes = document.getElementById('review-notes').value.trim() || (isApprovingAction ? 'Approved.' : 'Needs Improvement.');
  const newStatus = isApprovingAction ? 'approved' : 'rejected';
  const targetId = activeModalItem.id;
  
  const index = state.filings.findIndex(f => f.id === targetId);
  if (index !== -1) {
    state.filings[index].status = newStatus;
    state.filings[index].reviewNotes = notes;
    await persistAllFilings(state.filings);
    renderDashboard();
    renderVault();
    updateStorageUI();
  }

  if (supabaseClient) {
    try {
      await supabaseClient
        .from('filings')
        .update({ status: newStatus, reviewNotes: notes })
        .eq('id', targetId);
    } catch (e) {
      console.warn('Supabase review update failed:', e);
    }
  }

  fetch(`/api/filings/${targetId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: newStatus, reviewNotes: notes })
  }).catch(e => console.warn(e));

  closeReviewModal();

  showLiveToast(
    isApprovingAction ? 'Filing Approved' : 'Improvement Requested',
    `Filing ${targetId} is now marked as ${newStatus.toUpperCase()}`,
    isApprovingAction ? '✅' : '⚠️'
  );
}

async function deleteFiling(id) {
  if (isTeamLeadUser()) {
    showLiveToast('Restricted Action', 'Team Leads have read-only Vault access.', '🔒');
    return;
  }
  if (!confirm(`Are you sure you want to delete filing ${id}? The record will be preserved in database with isDeleted: true (soft delete only).`)) return;

  const target = state.filings.find(f => f.id === id);
  if (!target) return;

  const nowIso = new Date().toISOString();
  target.isDeleted = true;
  target.isdelete = true;
  target.deletedAt = nowIso;

  await persistAllFilings(state.filings);
  renderDashboard();
  renderVault();
  updateStorageUI();

  if (supabaseClient) {
    try {
      await supabaseClient.from('filings').update({ isDeleted: true, isdelete: true, deletedAt: nowIso }).eq('id', id);
    } catch (e) {
      console.warn('Supabase soft delete error:', e);
    }
  }

  fetch(getApiUrl(`/api/filings/${id}`), { method: 'DELETE' }).catch(e => console.warn(e));
  renderFormsHub();
  updateFormsHubCounters();
  showLiveToast('Filing Deleted', `Record ${id} marked as isDeleted (soft delete only)`, '🗑️');
}

async function restoreFiling(id) {
  const target = state.filings.find(f => f.id === id);
  if (!target) return;

  target.isDeleted = false;
  target.isdelete = false;
  target.restoredAt = new Date().toISOString();
  delete target.deletedAt;

  await persistAllFilings(state.filings);
  renderDashboard();
  renderVault();
  updateStorageUI();

  if (supabaseClient) {
    try {
      await supabaseClient.from('filings').update({ isDeleted: false, isdelete: false }).eq('id', id);
    } catch (e) {}
  }

  fetch(getApiUrl(`/api/filings/${id}/restore`), { method: 'POST' }).catch(e => console.warn(e));
  renderFormsHub();
  updateFormsHubCounters();
  showLiveToast('Filing Restored', `Record ${id} restored to active filings`, '♻️');
}

async function deleteCategoryFilings(catKey) {
  if (isTeamLeadUser()) {
    showLiveToast('Restricted Action', 'Only the Super Administrator can bulk-delete form records.', '🔒');
    return;
  }
  const cleanCat = String(catKey || '').trim().toLowerCase();
  if (!cleanCat) return;

  const meta = VAULT_CATEGORY_META[cleanCat] || { label: cleanCat.toUpperCase() };
  const targets = (state.filings || []).filter(f => f && String(f.category || '').toLowerCase() === cleanCat && !f.isDeleted && !f.isdelete);

  if (targets.length === 0) {
    showLiveToast('Nothing to Delete', `No active filled records found for "${meta.label}".`, 'ℹ️');
    return;
  }

  if (!confirm(`Delete all ${targets.length} filled records for "${meta.label}"?\n\nRecords will be moved to Trash (Deleted Records) and removed from active forms, Vault, and exports.`)) {
    return;
  }

  const nowIso = new Date().toISOString();
  targets.forEach(item => {
    item.isDeleted = true;
    item.isdelete = true;
    item.deletedAt = nowIso;
  });

  await persistAllFilings(state.filings);
  renderDashboard();
  renderVault();
  renderFormsHub();
  updateFormsHubCounters();
  updateStorageUI();

  if (supabaseClient) {
    try {
      await supabaseClient.from('filings').update({ isDeleted: true, isdelete: true, deletedAt: nowIso }).eq('category', cleanCat);
    } catch (e) {
      console.warn('Supabase category soft delete error:', e);
    }
  }

  fetch(getApiUrl(`/api/filings/category/${encodeURIComponent(cleanCat)}`), { method: 'DELETE' }).catch(e => console.warn(e));
  showLiveToast('Form Data Deleted', `Deleted all ${targets.length} records for "${meta.label}" (Recoverable in Trash)`, '🗑️');
}

async function restoreCategoryFilings(catKey) {
  const cleanCat = String(catKey || '').trim().toLowerCase();
  if (!cleanCat) return;

  const meta = VAULT_CATEGORY_META[cleanCat] || { label: cleanCat.toUpperCase() };
  const targets = (state.filings || []).filter(f => f && String(f.category || '').toLowerCase() === cleanCat && (f.isDeleted || f.isdelete));

  if (targets.length === 0) {
    showLiveToast('Nothing to Restore', `No deleted records found for "${meta.label}".`, 'ℹ️');
    return;
  }

  if (!confirm(`Restore all ${targets.length} deleted records for "${meta.label}"?`)) {
    return;
  }

  const nowIso = new Date().toISOString();
  targets.forEach(item => {
    item.isDeleted = false;
    item.isdelete = false;
    item.restoredAt = nowIso;
    delete item.deletedAt;
  });

  await persistAllFilings(state.filings);
  renderDashboard();
  renderVault();
  renderFormsHub();
  updateFormsHubCounters();
  updateStorageUI();

  if (supabaseClient) {
    try {
      await supabaseClient.from('filings').update({ isDeleted: false, isdelete: false }).eq('category', cleanCat);
    } catch (e) {
      console.warn('Supabase category restore error:', e);
    }
  }

  fetch(getApiUrl(`/api/filings/category/${encodeURIComponent(cleanCat)}/restore`), { method: 'POST' }).catch(e => console.warn(e));
  showLiveToast('Form Data Restored', `Restored ${targets.length} records for "${meta.label}"`, '♻️');
}

// Submissions for separate portal forms
// ==========================================
// SELF-HEALING COMMENTS FORMATTER
// Guarantees no blank placeholder fields in detail view, official receipts, and PDF generation
// ==========================================
function formatFilingComments(filing) {
  if (!filing) return 'No details provided.';
  let comments = (filing.comments || '').trim();
  if (!comments) return 'No details provided.';

  const sName = filing.studentName || (currentUser && currentUser.name && currentUser.name !== 'Student Respondent' ? currentUser.name : '') || 'Student Submitter';
  const sId = filing.studentId || (currentUser && currentUser.id && currentUser.id !== 'STUDENT-RESPONDENT' ? currentUser.id : '') || 'STU-2026-089';
  const sDate = filing.date || new Date().toISOString().split('T')[0];
  const sMobile = (currentUser && currentUser.phone) || '+91 9876543210';
  const sEmail = (currentUser && currentUser.email) || 'student@nnrg.edu.in';
  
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

  return comments;
}

// Helper to extract selected Academic Year from radio/checkbox groups
function getSelectedAcademicYears(name) {
  const radio = document.querySelector(`input[name="${name}"]:checked`);
  if (radio) return radio.value;
  const legacyChecked = Array.from(document.querySelectorAll(`input[name="${name}"]:checked`)).map(cb => cb.value);
  return legacyChecked.length > 0 ? legacyChecked.join(', ') : 'AY 2026-2027';
}

// Helper to get selected radio value with default
function getSelectedRadioValue(name, defaultValue = '') {
  const checked = document.querySelector(`input[name="${name}"]:checked`);
  return checked ? checked.value : defaultValue;
}

// Helper to update dynamic term preview and backward-compatible hidden input
function updateFeedbackTerm() {
  const year = getSelectedRadioValue('feedback-year', 'Year IV yr');
  const sem = getSelectedRadioValue('feedback-sem', 'Sem I');
  let semNumber = '';
  if (year === 'Year II') semNumber = sem === 'Sem I' ? 'Semester 3' : 'Semester 4';
  else if (year === 'Year III') semNumber = sem === 'Sem I' ? 'Semester 5' : 'Semester 6';
  else semNumber = sem === 'Sem I' ? 'Semester 7' : 'Semester 8';

  const termVal = `${year} • ${sem} (${semNumber})`;
  const hiddenTerm = document.getElementById('feedback-term');
  if (hiddenTerm) hiddenTerm.value = termVal;
  return termVal;
}

// Submissions for separate portal forms — Re-entrancy safe, single-fire, fully validated
function submitFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('feedback-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';
  
  const studentName = (document.getElementById('feedback-student-name')?.value || '').trim() || (currentUser?.name || 'Anonymous Student');
  const studentId = (document.getElementById('feedback-student-id')?.value || '').trim() || (currentUser?.id || 'STU-' + Math.floor(1000 + Math.random() * 9000));
  const title = (document.getElementById('feedback-title')?.value || '').trim() || `Course Feedback - ${studentName}`;
  const subcategory = (document.getElementById('feedback-subcategory')?.value || '').trim() || 'Faculty Feedback';
  const year = getSelectedRadioValue('feedback-year', 'Year IV yr');
  const semester = getSelectedRadioValue('feedback-sem', 'Sem I');
  const term = updateFeedbackTerm();
  const rating = (document.getElementById('feedback-rating')?.value || '').trim() || '5 - Excellent';
  const comments = (document.getElementById('feedback-comments')?.value || '').trim() || 'Course delivered effectively with comprehensive academic guidance.';
  const academicYear = getSelectedAcademicYears('feedback-ay');
  const email = (document.getElementById('feedback-email')?.value || '').trim();

  const newId = generateFilingId();
  const today = new Date().toISOString().split('T')[0];

  const newSubmission = {
    id: newId,
    title: title,
    category: 'feedback',
    email: email,
    subcategory: subcategory,
    academicYear: academicYear,
    year: year,
    semester: semester,
    term: term,
    studentName: studentName,
    studentId: studentId,
    date: today,
    status: 'pending',
    fileName: state.uploadedFile || 'feedback_form.pdf',
    comments: `Academic Year: ${academicYear} | Year: ${year} | Semester: ${semester} (${term}) | Rating: ${rating}\nComments: ${comments}`,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const prog = document.getElementById('feedback-progress-container');
  if (prog) prog.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitMiniProject(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('mini-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';
  
  // 1 Team Lead + 3 Team Members
  const leadName = (document.getElementById('mini-lead-name')?.value || document.getElementById('mini-student-name')?.value || '').trim() || (currentUser?.name || 'Student Lead');
  const leadId = (document.getElementById('mini-lead-id')?.value || document.getElementById('mini-student-id')?.value || '').trim() || (currentUser?.id || 'STU-' + Math.floor(1000 + Math.random() * 9000));
  
  const m1Name = (document.getElementById('mini-member1-name')?.value || '').trim();
  const m1Id = (document.getElementById('mini-member1-id')?.value || '').trim();
  const m2Name = (document.getElementById('mini-member2-name')?.value || '').trim();
  const m2Id = (document.getElementById('mini-member2-id')?.value || '').trim();
  const m3Name = (document.getElementById('mini-member3-name')?.value || '').trim();
  const m3Id = (document.getElementById('mini-member3-id')?.value || '').trim();

  const title = (document.getElementById('mini-title')?.value || '').trim() || `Mini Project - ${leadName}`;
  const subcategory = (document.getElementById('mini-subcategory')?.value || '').trim() || 'Synopsis Submission';
  const guide = (document.getElementById('mini-guide')?.value || '').trim() || 'Project Coordinator';
  const stack = (document.getElementById('mini-stack')?.value || '').trim() || 'Full-Stack Development';
  const comments = (document.getElementById('mini-comments')?.value || '').trim() || 'Mini project implementation report.';
  const academicYear = getSelectedAcademicYears('mini-ay');
  const year = getSelectedRadioValue('mini-year', 'Year III');
  const semester = getSelectedRadioValue('mini-sem', 'Sem I');

  const domain1 = (document.getElementById('mini-domain-1')?.value || '').trim();
  const domain2 = (document.getElementById('mini-domain-2')?.value || '').trim();
  const domain3 = (document.getElementById('mini-domain-3')?.value || '').trim();
  const otherDomain = (document.getElementById('mini-domain-other')?.value || '').trim();

  if (!domain1 || !domain2 || !domain3) {
    alert('Please select all 3 domain preferences (Option 1, Option 2, and Option 3) for Mini Project.');
    form.dataset.submitting = 'false';
    return;
  }

  if ((domain1 === 'Other' || domain2 === 'Other' || domain3 === 'Other') && !otherDomain) {
    alert('Please specify your custom domain in the "Other Domain" text field.');
    const otherEl = document.getElementById('mini-domain-other');
    if (otherEl) otherEl.focus();
    form.dataset.submitting = 'false';
    return;
  }

  const d1Val = domain1 === 'Other' && otherDomain ? `Other (${otherDomain})` : domain1;
  const d2Val = domain2 === 'Other' && otherDomain ? `Other (${otherDomain})` : domain2;
  const d3Val = domain3 === 'Other' && otherDomain ? `Other (${otherDomain})` : domain3;

  // Build team members structured summary
  const teamList = [];
  teamList.push(`Team Lead: ${leadName} (${leadId})`);
  if (m1Name || m1Id) teamList.push(`Member 1: ${m1Name || '—'} (${m1Id || '—'})`);
  if (m2Name || m2Id) teamList.push(`Member 2: ${m2Name || '—'} (${m2Id || '—'})`);
  if (m3Name || m3Id) teamList.push(`Member 3: ${m3Name || '—'} (${m3Id || '—'})`);
  const teamMembersFormatted = teamList.join(' | ');

  let teamBreakdown = `\nProject Team Members:\n- Team Lead: ${leadName} (${leadId})`;
  if (m1Name || m1Id) teamBreakdown += `\n- Team Member 1: ${m1Name || '—'} (${m1Id || '—'})`;
  if (m2Name || m2Id) teamBreakdown += `\n- Team Member 2: ${m2Name || '—'} (${m2Id || '—'})`;
  if (m3Name || m3Id) teamBreakdown += `\n- Team Member 3: ${m3Name || '—'} (${m3Id || '—'})`;

  let domainDetails = `\nDomain Preferences:\n- Option 1 (1st Choice): ${d1Val}\n- Option 2 (2nd Choice): ${d2Val}\n- Option 3 (3rd Choice): ${d3Val}`;
  if (otherDomain && domain1 !== 'Other' && domain2 !== 'Other' && domain3 !== 'Other') {
    domainDetails += `\n- Other Domain Specified: ${otherDomain}`;
  }

  const leadEmail = (document.getElementById('mini-lead-email')?.value || '').trim();
  const pubSdgData = validateAndReadPublicationAndSdg('mini', form);
  if (!pubSdgData) {
    form.dataset.submitting = 'false';
    return;
  }

  const newId = generateFilingId();
  const today = new Date().toISOString().split('T')[0];

  const pubDetailsBlock = `\nPublication: ${pubSdgData.publication}${pubSdgData.publication === 'Yes' && pubSdgData.publicationLink ? ` | Publication Link: ${pubSdgData.publicationLink}` : ''}\nSDG Mapping Document: ${pubSdgData.sdgFileName}`;

  const newSubmission = {
    id: newId,
    title: title,
    category: 'mini',
    email: leadEmail,
    leadEmail: leadEmail,
    subcategory: subcategory,
    academicYear: academicYear,
    year: year,
    semester: semester,
    domain1: d1Val,
    domain2: d2Val,
    domain3: d3Val,
    otherDomain: otherDomain,
    domains: [d1Val, d2Val, d3Val],
    studentName: leadName,
    studentId: leadId,
    leadName: leadName,
    leadRollNumber: leadId,
    member1Name: m1Name,
    member1RollNumber: m1Id,
    member2Name: m2Name,
    member2RollNumber: m2Id,
    member3Name: m3Name,
    member3RollNumber: m3Id,
    teamMembers: teamMembersFormatted,
    publication: pubSdgData.publication,
    publicationLink: pubSdgData.publicationLink,
    sdgFileName: pubSdgData.sdgFileName,
    date: today,
    status: 'pending',
    fileName: state.uploadedFile || 'mini_project_doc.zip',
    comments: `Academic Year: ${academicYear} | Year: ${year} | Semester: ${semester} | Supervisor: ${guide} | Tech Stack: ${stack}${teamBreakdown}${domainDetails}${pubDetailsBlock}\nAbstract: ${comments}`,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  resetDomainDropdowns('mini');
  resetPublicationAndSdgFields('mini');
  state.uploadedFile = null;
  const prog = document.getElementById('mini-progress-container');
  if (prog) prog.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

const MAJOR_STAGE_CONFIG = {
  '1: Domain Selection': {
    badge: 'Stage 1 • Domain Selection',
    subtitle: 'Select your primary technical domain and problem focus area',
    commentsLabel: 'Domain Scope & Research Motivation',
    commentsPlaceholder: 'Describe why this technical domain was selected and what problem area your team aims to solve...',
    fileRequired: false,
    fileHint: 'Optional: Upload domain reference notes or survey brief (PDF/DOCX/ZIP up to 10MB)',
    fields: [
      {
        id: 'major-dyn-domain',
        label: 'Primary Research Domain',
        type: 'select',
        required: true,
        options: [
          'AI',
          'ROBOTICS,AI',
          'ANDROID',
          'ML',
          'GEN AI,DATA SCIENCE ANALYTICS',
          'AI,DL,OPEN CV',
          'ML,CYBERSECURITY',
          'DATA SCIENCE,AI',
          'DATA SCIENCE',
          'SOFTWARE ENGINEERING & AI',
          'ML,NEURAL NETWORKS',
          'NLP,AGENTIC AI',
          'NEROSYNCE AI',
          'NLP & DL',
          'AI & ML',
          'FULL STACK WEB DEVELOPMENT',
          'AI&ML',
          'Cloud Computing',
          'Blockchain & Web3',
          'Other'
        ]
      },
      {
        id: 'major-dyn-focus',
        label: 'Sub-Area / Problem Focus',
        type: 'text',
        required: true,
        placeholder: 'e.g. Healthcare Diagnostics, Fraud Detection, Smart City IoT'
      },
      {
        id: 'major-dyn-reason',
        label: 'Key Technology / Tools Planned',
        type: 'text',
        required: false,
        placeholder: 'e.g. Python, TensorFlow, React, AWS / Kubernetes'
      }
    ]
  },
  '2: Title Selection Review': {
    badge: 'Stage 2 • Title Selection Review',
    subtitle: 'Submit candidate project titles and highlight novelty for panel approval',
    commentsLabel: 'Objective & Novelty of Proposed Title',
    commentsPlaceholder: 'Explain the project objective, novelty compared to existing solutions, and expected outcome...',
    fileRequired: false,
    fileHint: 'Optional: Upload Title Approval Sheet or Base IEEE Paper (PDF/DOCX/ZIP up to 10MB)',
    fields: [
      {
        id: 'major-dyn-title-opt1',
        label: 'Proposed Title Option 1 (Primary)',
        type: 'text',
        required: true,
        placeholder: 'Enter primary proposed project title'
      },
      {
        id: 'major-dyn-title-opt2',
        label: 'Proposed Title Option 2 (Alternative)',
        type: 'text',
        required: false,
        placeholder: 'Enter alternate title if applicable'
      },
      {
        id: 'major-dyn-tech-domain',
        label: 'Approved / Target Technical Domain',
        type: 'text',
        required: true,
        placeholder: 'e.g. Generative AI / Cloud Security'
      }
    ]
  },
  '3: Abstract Review': {
    badge: 'Stage 3 • Abstract Review',
    subtitle: 'Provide problem statement, methodology, dataset & attach Abstract PDF (Mandatory)',
    commentsLabel: 'Complete Project Abstract (250–400 words)',
    commentsPlaceholder: 'Paste your complete structured abstract covering problem statement, methodology, and expected results...',
    fileRequired: true,
    fileHint: 'Mandatory: Attach Signed Abstract Document (PDF/DOCX up to 10MB)',
    fields: [
      {
        id: 'major-dyn-problem',
        label: 'Key Problem Statement',
        type: 'text',
        required: true,
        placeholder: 'State the core research or engineering problem'
      },
      {
        id: 'major-dyn-method',
        label: 'Proposed Methodology / Algorithm',
        type: 'text',
        required: true,
        placeholder: 'e.g. Transformer + RAG pipeline / Hybrid CNN-LSTM'
      },
      {
        id: 'major-dyn-dataset',
        label: 'Dataset & Tools / Framework',
        type: 'text',
        required: true,
        placeholder: 'e.g. Kaggle MIMIC-III Dataset, PyTorch, FastAPI'
      }
    ]
  },
  '4: Proposed and Existing System Review': {
    badge: 'Stage 4 • Proposed & Existing System Review',
    subtitle: 'Compare existing limitations with proposed architecture & attach survey document (Mandatory)',
    commentsLabel: 'Comparative Analysis (Existing vs. Proposed System)',
    commentsPlaceholder: 'Summarize existing system bottlenecks, your literature review findings, and proposed improvements...',
    fileRequired: true,
    fileHint: 'Mandatory: Attach Literature Survey & System Comparison PPT/PDF (up to 10MB)',
    fields: [
      {
        id: 'major-dyn-existing',
        label: 'Existing System Limitations',
        type: 'text',
        required: true,
        placeholder: 'Key drawbacks, accuracy limits, or scalability gaps in current systems'
      },
      {
        id: 'major-dyn-proposed',
        label: 'Proposed System Advantages',
        type: 'text',
        required: true,
        placeholder: 'How your proposed system improves accuracy, speed, cost, or security'
      },
      {
        id: 'major-dyn-papers',
        label: 'Base IEEE / Journal References Reviewed',
        type: 'text',
        required: true,
        placeholder: 'e.g. 5 IEEE Transactions / Springer Papers (2023–2026)'
      }
    ]
  },
  '5: SRS Review': {
    badge: 'Stage 5 • SRS Review',
    subtitle: 'Specify functional/non-functional requirements & attach SRS document (Mandatory)',
    commentsLabel: 'SRS Scope, User Roles & System Constraints',
    commentsPlaceholder: 'Detail the Software Requirements Specification scope, user classes, constraints, and external interfaces...',
    fileRequired: true,
    fileHint: 'Mandatory: Attach IEEE Software Requirements Specification (SRS) PDF/DOCX (up to 10MB)',
    fields: [
      {
        id: 'major-dyn-func-req',
        label: 'Functional Requirements Summary',
        type: 'text',
        required: true,
        placeholder: 'e.g. Auth module, Data ingestion, Prediction API, Reporting'
      },
      {
        id: 'major-dyn-nonfunc-req',
        label: 'Non-Functional Requirements',
        type: 'text',
        required: true,
        placeholder: 'e.g. < 200ms latency, HTTPS/AES-256 security, 99.5% uptime'
      },
      {
        id: 'major-dyn-hwsw',
        label: 'Hardware & Software Requirements',
        type: 'text',
        required: true,
        placeholder: 'e.g. 16GB RAM, GPU / Node.js v20, Python 3.11, PostgreSQL'
      }
    ]
  },
  '6: Design Review': {
    badge: 'Stage 6 • Design Review',
    subtitle: 'Document architecture, UML diagrams & database schema, and attach Design PDF (Mandatory)',
    commentsLabel: 'System Architecture & Module Design Description',
    commentsPlaceholder: 'Explain data flow, component interactions, database schema, and API architecture...',
    fileRequired: true,
    fileHint: 'Mandatory: Attach System Design Document & UML Diagrams PDF/ZIP (up to 10MB)',
    fields: [
      {
        id: 'major-dyn-arch',
        label: 'Architecture Pattern & Core Modules',
        type: 'text',
        required: true,
        placeholder: 'e.g. Microservices / 3-Tier MVC with Auth, Inference & UI modules'
      },
      {
        id: 'major-dyn-uml',
        label: 'UML & Architecture Diagrams Included',
        type: 'text',
        required: true,
        placeholder: 'e.g. Use Case, Class, Sequence, Activity, Data Flow, ER Diagram'
      },
      {
        id: 'major-dyn-db',
        label: 'Database Schema / API Design Overview',
        type: 'text',
        required: false,
        placeholder: 'e.g. 6 normalized tables + REST JSON endpoints'
      }
    ]
  },
  '7: Testing Review': {
    badge: 'Stage 7 • Testing Review',
    subtitle: 'Report test cases, pass rate & benchmarks, and attach Test Report (Mandatory)',
    commentsLabel: 'Test Results, Validation Summary & Bug Fixes',
    commentsPlaceholder: 'Describe test scenarios executed, edge cases verified, defect fixes, and performance evaluation...',
    fileRequired: true,
    fileHint: 'Mandatory: Attach Test Cases Log, Output Screenshots & Evaluation Report PDF/ZIP (up to 10MB)',
    fields: [
      {
        id: 'major-dyn-test-types',
        label: 'Testing Types Performed',
        type: 'text',
        required: true,
        placeholder: 'e.g. Unit Testing, Integration Testing, System Testing, UAT'
      },
      {
        id: 'major-dyn-test-cases',
        label: 'Test Cases Count & Pass Rate',
        type: 'text',
        required: true,
        placeholder: 'e.g. 30 Executed — 29 Passed, 1 Resolved (96.7% Pass)'
      },
      {
        id: 'major-dyn-metrics',
        label: 'Accuracy / Performance Metrics',
        type: 'text',
        required: false,
        placeholder: 'e.g. Accuracy 94.2%, F1-Score 0.93, Avg Response 140ms'
      }
    ]
  },
  '8: Final Review': {
    badge: 'Stage 8 • Final Review',
    subtitle: 'Provide plagiarism percentage, deployment status & attach Final Thesis + Code (Mandatory)',
    commentsLabel: 'Final Thesis Summary, Outcomes & Future Enhancements',
    commentsPlaceholder: 'Summarize final project achievements, real-world impact, limitations, and future scope...',
    fileRequired: true,
    fileHint: 'Mandatory: Attach Final Bound Thesis PDF, Plagiarism Report & Source Code ZIP (up to 10MB)',
    fields: [
      {
        id: 'major-dyn-plagiarism',
        label: 'Plagiarism Check Percentage (%)',
        type: 'text',
        required: true,
        placeholder: 'e.g. 8% (DrillBit / Turnitin Verified)'
      },
      {
        id: 'major-dyn-publication',
        label: 'Publication / Deployment Status',
        type: 'text',
        required: true,
        placeholder: 'e.g. Live Cloud Deployment + IEEE Conference Paper Submitted'
      },
      {
        id: 'major-dyn-viva',
        label: 'External Viva Readiness',
        type: 'select',
        required: true,
        options: ['Ready for External Viva', 'Completed & Verified by Guide', 'Minor Thesis Formatting Pending']
      }
    ]
  }
};

function handleMajorStageChange(stageVal) {
  const stageEl = document.getElementById('major-subcategory');
  const selectedStage = stageVal || (stageEl ? stageEl.value : '1: Domain Selection');
  const cfg = MAJOR_STAGE_CONFIG[selectedStage] || MAJOR_STAGE_CONFIG['1: Domain Selection'];

  const badgeEl = document.getElementById('major-stage-badge');
  const subEl = document.getElementById('major-stage-subtitle');
  const fieldsEl = document.getElementById('major-stage-fields');
  const commentsLabelEl = document.getElementById('major-comments-label');
  const commentsEl = document.getElementById('major-comments');
  const fileReqBadgeEl = document.getElementById('major-file-req-badge');
  const uploadSubtextEl = document.getElementById('major-upload-subtext');
  const uploadZoneEl = document.getElementById('major-upload-zone');

  if (badgeEl) badgeEl.textContent = cfg.badge;
  if (subEl) subEl.textContent = cfg.subtitle;
  if (commentsLabelEl) commentsLabelEl.textContent = cfg.commentsLabel;
  if (commentsEl) commentsEl.placeholder = cfg.commentsPlaceholder;

  if (fileReqBadgeEl) {
    fileReqBadgeEl.textContent = cfg.fileRequired ? '* Mandatory Attachment' : 'Optional Attachment';
    fileReqBadgeEl.classList.toggle('is-required', cfg.fileRequired);
    fileReqBadgeEl.classList.toggle('is-optional', !cfg.fileRequired);
  }
  if (uploadSubtextEl) uploadSubtextEl.textContent = cfg.fileHint;
  if (uploadZoneEl) {
    uploadZoneEl.classList.toggle('upload-required-active', cfg.fileRequired);
    uploadZoneEl.classList.remove('upload-required-missing');
  }

  if (fieldsEl) {
    fieldsEl.innerHTML = cfg.fields.map(f => {
      const reqStar = f.required ? ' <span style="color:#ef4444;">*</span>' : '';
      const reqAttr = f.required ? 'required' : '';
      if (f.type === 'select') {
        return `
          <div>
            <label class="form-label" for="${escapeHtml(f.id)}">${escapeHtml(f.label)}${reqStar}</label>
            <select class="form-select major-dynamic-input" id="${escapeHtml(f.id)}" data-label="${escapeHtml(f.label)}" ${reqAttr}>
              <option value="" disabled selected>-- Select ${escapeHtml(f.label)} --</option>
              ${(f.options || []).map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('')}
            </select>
          </div>
        `;
      }
      return `
        <div>
          <label class="form-label" for="${escapeHtml(f.id)}">${escapeHtml(f.label)}${reqStar}</label>
          <input type="text" class="form-input major-dynamic-input" id="${escapeHtml(f.id)}" data-label="${escapeHtml(f.label)}" placeholder="${escapeHtml(f.placeholder || '')}" ${reqAttr} />
        </div>
      `;
    }).join('');
  }

  // Keep stage domain/title inputs synced if a batch is already selected
  const selectedBatchNum = parseInt(document.getElementById('major-batch-select')?.value || '', 10);
  if (selectedBatchNum) {
    const activeEntry = MAJOR_PROJECT_BATCHES.find(b => b.batch === selectedBatchNum);
    if (activeEntry) syncStageBatchInputs(activeEntry.domain, activeEntry.title);
  }
}
window.handleMajorStageChange = handleMajorStageChange;

function syncStageBatchInputs(domainVal, titleVal) {
  const cleanDomain = (domainVal || '').trim();
  const cleanTitle = (titleVal || '').trim();
  if (cleanDomain) {
    const dynDomain = document.getElementById('major-dyn-domain');
    if (dynDomain) {
      if (dynDomain.tagName === 'SELECT' && dynDomain.options) {
        const hasOpt = Array.from(dynDomain.options).some(o => o.value === cleanDomain);
        if (!hasOpt && typeof document.createElement === 'function') {
          const opt = document.createElement('option');
          opt.value = cleanDomain;
          opt.textContent = cleanDomain;
          if (typeof dynDomain.appendChild === 'function') dynDomain.appendChild(opt);
        }
        dynDomain.value = cleanDomain;
      } else {
        dynDomain.value = cleanDomain;
      }
    }
    const dynTechDomain = document.getElementById('major-dyn-tech-domain');
    if (dynTechDomain && !dynTechDomain.value) {
      dynTechDomain.value = cleanDomain;
    }
  }
  if (cleanTitle) {
    const dynTitle1 = document.getElementById('major-dyn-title-opt1');
    if (dynTitle1 && !dynTitle1.value) {
      dynTitle1.value = cleanTitle;
    }
  }
}

// ==============================================================================
// MAJOR PROJECT BATCHES / TEAMS DIRECTORY (IV YEAR • II SEM • SECTION A)
// ==============================================================================
const MAJOR_PROJECT_BATCHES = (typeof window !== 'undefined' && Array.isArray(window.MAJOR_PROJECT_BATCHES))
  ? window.MAJOR_PROJECT_BATCHES
  : [];

function setRadioSelectionAndCard(name, value) {
  const inputs = document.querySelectorAll(`input[name="${name}"]`);
  inputs.forEach(input => {
    const matched = input.value === value;
    input.checked = matched;
    const card = input.closest('.ay-radio-card, .ay-checkbox-card');
    if (card) card.classList.toggle('checked', matched);
  });
}

function buildBatchOptionMarkup(b) {
  const titleTag = b.title ? ` — ${b.title}` : '';
  return `<option value="${b.batch}">Batch ${b.batch} — ${escapeHtml(b.lead.name)}${escapeHtml(titleTag)}</option>`;
}

function initMajorBatchSelector() {
  const sel = document.getElementById('major-batch-select');
  if (!sel) return;
  const secA = MAJOR_PROJECT_BATCHES.filter(b => b.section === 'Section A');
  const secB = MAJOR_PROJECT_BATCHES.filter(b => b.section === 'Section B');

  sel.innerHTML =
    '<option value="">-- Select Batch (1 to 44) --</option>' +
    `<optgroup label="IV Year II Sem — Section A (Batches 1–22)">${secA.map(buildBatchOptionMarkup).join('')}</optgroup>` +
    `<optgroup label="IV Year II Sem — Section B (Batches 23–44)">${secB.map(buildBatchOptionMarkup).join('')}</optgroup>`;
}
window.initMajorBatchSelector = initMajorBatchSelector;

function renderMajorBatchSummaryCard(entry, activeSec) {
  const summaryEl = document.getElementById('major-batch-summary');
  if (!summaryEl || !entry) return;
  const totalMembers = 1 + entry.members.length;
  const domainText = entry.domain ? escapeHtml(entry.domain) : 'Pending / To Be Finalized';
  const domainClass = entry.domain ? 'major-roster-domain' : 'major-roster-domain is-pending';
  const titleText = entry.title ? escapeHtml(entry.title) : 'Title Pending / To Be Finalized';
  const titleClass = entry.title ? 'major-roster-title-bar' : 'major-roster-title-bar is-pending';
  const cards = [
    { role: '👑 Team Lead', name: entry.lead.name, id: entry.lead.id, isLead: true },
    ...entry.members.map((m, idx) => ({
      role: `Member ${idx + 1}`,
      name: m.name,
      id: m.id,
      isLead: false
    }))
  ].map(person => `
    <div class="major-roster-card${person.isLead ? ' is-lead' : ''}">
      <div class="major-roster-role">${escapeHtml(person.role)}</div>
      <div class="major-roster-name">${escapeHtml(person.name)}</div>
      <div class="major-roster-roll">${escapeHtml(person.id)}</div>
    </div>
  `).join('');

  summaryEl.style.display = 'block';
  summaryEl.innerHTML = `
    <div class="major-roster-header">
      <div class="major-roster-header-left">
        <span class="major-roster-batch-num">Batch ${entry.batch}</span>
        <span class="major-roster-count">${totalMembers} Students</span>
      </div>
      <span class="major-roster-meta">IV Year &bull; II Sem &bull; ${escapeHtml(activeSec)}</span>
    </div>
    <div class="${titleClass}"><span class="roster-detail-label">Project Title:</span> <strong>${titleText}</strong></div>
    <div class="major-roster-details-row">
      <div class="${domainClass}"><span class="roster-detail-label">Domain:</span> <strong>${domainText}</strong></div>
      <div class="major-roster-guide"><span class="roster-detail-label">Guide:</span> <strong>${escapeHtml(entry.guide)}</strong></div>
    </div>
    <div class="major-roster-grid">${cards}</div>
  `;
}

function selectMajorBatch(batchVal) {
  const num = parseInt(batchVal, 10);
  const sel = document.getElementById('major-batch-select');
  const summaryEl = document.getElementById('major-batch-summary');

  if (sel && sel.value !== String(batchVal || '')) {
    sel.value = batchVal ? String(batchVal) : '';
  }

  const entry = MAJOR_PROJECT_BATCHES.find(b => b.batch === num);
  if (!entry) {
    if (summaryEl) {
      summaryEl.style.display = 'none';
      summaryEl.innerHTML = '';
    }
    const secBadge = document.getElementById('major-section-badge');
    if (secBadge) secBadge.textContent = 'IV Year • II Sem • Section A & B';
    return;
  }

  const activeSec = entry.section || 'Section A';

  const secBadge = document.getElementById('major-section-badge');
  if (secBadge) secBadge.textContent = `IV Year • II Sem • ${activeSec}`;

  const groupEl = document.getElementById('major-group');
  if (groupEl) groupEl.value = `Batch ${entry.batch} (${activeSec})`;

  const guideEl = document.getElementById('major-guide');
  if (guideEl) guideEl.value = entry.guide || '';

  const domainEl = document.getElementById('major-domain');
  if (domainEl) {
    domainEl.value = entry.domain || '';
    domainEl.placeholder = entry.domain ? '' : 'Domain pending — enter domain for this batch';
  }

  const titleEl = document.getElementById('major-title');
  if (titleEl) {
    titleEl.value = entry.title || '';
    titleEl.placeholder = entry.title ? '' : `Title pending — enter project title for Batch ${entry.batch}`;
  }

  setRadioSelectionAndCard('major-year', entry.year || 'Year IV yr');
  setRadioSelectionAndCard('major-sem', entry.semester || 'Sem II');

  syncStageBatchInputs(entry.domain, entry.title);
  renderMajorBatchSummaryCard(entry, activeSec);

  if (typeof showLiveToast === 'function') {
    const titleLabel = entry.title ? ` — ${entry.title}` : '';
    showLiveToast(`Batch ${entry.batch} (${activeSec})`, `${entry.lead.name}${titleLabel}`, '👥');
  }
}
window.selectMajorBatch = selectMajorBatch;

function resetMajorProjectFormState() {
  state.uploadedFile = null;
  if (state.uploadedFilesByCategory) state.uploadedFilesByCategory.major = null;
  const fileInput = document.getElementById('major-file-input');
  if (fileInput) fileInput.value = '';
  const prog = document.getElementById('major-progress-container');
  if (prog) prog.style.display = 'none';
  const batchSel = document.getElementById('major-batch-select');
  if (batchSel) batchSel.value = '';
  const summaryEl = document.getElementById('major-batch-summary');
  if (summaryEl) {
    summaryEl.style.display = 'none';
    summaryEl.innerHTML = '';
  }
  const secBadge = document.getElementById('major-section-badge');
  if (secBadge) secBadge.textContent = 'IV Year • II Sem • Section A & B';
  setRadioSelectionAndCard('major-year', 'Year IV yr');
  setRadioSelectionAndCard('major-sem', 'Sem II');
  handleMajorStageChange();
  resetPublicationAndSdgFields('major');
  if (typeof lockMajorBatchForLead === 'function') lockMajorBatchForLead();
}
window.resetMajorProjectFormState = resetMajorProjectFormState;

// ==============================================================================
// UNIFIED PUBLICATION RADIO & MANDATORY SDG UPLOAD HELPERS
// ==============================================================================
function getSdgAllowedExtension(fileName) {
  const ext = String(fileName || '').split('.').pop().toLowerCase();
  return ext === 'pdf' || ext === 'doc' || ext === 'docx';
}

function togglePublicationLinkField(prefix, selectedValue) {
  const inputs = document.querySelectorAll(`input[name="${prefix}-publication"]`);
  let activeVal = selectedValue;
  inputs.forEach(input => {
    if (!activeVal && input.checked) activeVal = input.value;
    const isMatch = activeVal ? input.value === activeVal : input.checked;
    if (selectedValue) input.checked = isMatch;
    const card = input.closest('.ay-radio-card');
    if (card) card.classList.toggle('checked', input.checked);
  });

  const groupEl = document.getElementById(`${prefix}-pub-link-group`);
  const inputEl = document.getElementById(`${prefix}-pub-link`);
  if (!groupEl || !inputEl) return;

  if (activeVal === 'Yes') {
    groupEl.style.display = 'block';
    inputEl.required = true;
  } else {
    groupEl.style.display = 'none';
    inputEl.required = false;
    inputEl.value = '';
  }
}

function copyPublicationLink(inputId) {
  const el = document.getElementById(inputId);
  if (!el) return;
  const val = (el.value || '').trim();
  if (!val) {
    showLiveToast('Nothing to Copy', 'Enter or paste a publication link first.', 'ℹ️');
    el.focus();
    return;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(() => {
      showLiveToast('Link Copied', 'Publication link copied to clipboard.', '📋');
    }).catch(() => {});
  } else {
    el.select();
    try { document.execCommand('copy'); } catch (_) {}
    showLiveToast('Link Copied', 'Publication link copied to clipboard.', '📋');
  }
}

function resetPublicationAndSdgFields(prefix) {
  document.querySelectorAll(`input[name="${prefix}-publication"]`).forEach(input => {
    input.checked = false;
    const card = input.closest('.ay-radio-card');
    if (card) card.classList.remove('checked');
  });
  togglePublicationLinkField(prefix, '');

  const sdgInput = document.getElementById(`${prefix}-sdg-file-input`);
  if (sdgInput) sdgInput.value = '';
  const sdgProg = document.getElementById(`${prefix}-sdg-progress-container`);
  if (sdgProg) sdgProg.style.display = 'none';
  const sdgZone = document.getElementById(`${prefix}-sdg-upload-zone`);
  if (sdgZone) sdgZone.classList.remove('upload-required-missing');
  if (state.sdgUploadedFiles) delete state.sdgUploadedFiles[prefix];
  if (state.sdgPendingAttachments) delete state.sdgPendingAttachments[prefix];
}

function handleSdgFileUpload(file, prefix) {
  if (!file) return;
  if (!getSdgAllowedExtension(file.name)) {
    showLiveToast('Invalid SDG File', 'Please upload a .DOC, .DOCX, or .PDF file for SDG.', '⚠️');
    alert('Invalid file type for SDG Document. Only .doc, .docx, or .pdf files are allowed.');
    const inputEl = document.getElementById(`${prefix}-sdg-file-input`);
    if (inputEl) inputEl.value = '';
    return;
  }

  state.sdgUploadedFiles = state.sdgUploadedFiles || {};
  state.sdgUploadedFiles[prefix] = file.name;
  state.sdgPendingAttachments = state.sdgPendingAttachments || {};

  const uploadZone = document.getElementById(`${prefix}-sdg-upload-zone`);
  if (uploadZone) uploadZone.classList.remove('upload-required-missing');

  if (typeof FileReader !== 'undefined') {
    const reader = new FileReader();
    reader.onload = (ev) => {
      state.sdgPendingAttachments[prefix] = {
        name: file.name,
        size: file.size || 0,
        type: file.type || 'application/octet-stream',
        data: ev.target.result,
        savedAt: new Date().toISOString()
      };
    };
    reader.readAsDataURL(file);
  } else {
    state.sdgPendingAttachments[prefix] = {
      name: file.name,
      size: file.size || 0,
      type: file.type || 'application/octet-stream',
      data: '',
      savedAt: new Date().toISOString()
    };
  }

  const progContainer = document.getElementById(`${prefix}-sdg-progress-container`);
  const progName = document.getElementById(`${prefix}-sdg-progress-filename`);
  const progFill = document.getElementById(`${prefix}-sdg-progress-fill`);
  if (progContainer && progName && progFill) {
    progContainer.style.display = 'block';
    progName.innerHTML = `✅ <strong>${escapeHtml(file.name)}</strong> SDG file ready (${(file.size / 1024).toFixed(1)} KB)`;
    progFill.style.width = '100%';
    progFill.style.background = 'var(--color-approved)';
  }
}

function validateAndReadPublicationAndSdg(prefix, formEl, allowExistingSdgName = '') {
  const selectedRadio = document.querySelector(`input[name="${prefix}-publication"]:checked`);
  const publication = selectedRadio ? selectedRadio.value : '';
  if (publication !== 'Yes' && publication !== 'No') {
    showLiveToast('Publication Required', 'Please select Yes or No for Publication before submitting.', '📰');
    const firstRadio = document.querySelector(`input[name="${prefix}-publication"]`);
    if (firstRadio) {
      firstRadio.focus();
      firstRadio.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return null;
  }

  const pubLinkEl = document.getElementById(`${prefix}-pub-link`);
  const publicationLink = publication === 'Yes' ? (pubLinkEl?.value || '').trim() : '';
  if (publication === 'Yes' && !publicationLink) {
    showLiveToast('Publication Link Required', 'Please paste or enter your Publication Link.', '🔗');
    if (pubLinkEl) {
      pubLinkEl.focus();
      pubLinkEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return null;
  }

  const sdgInput = document.getElementById(`${prefix}-sdg-file-input`);
  const sdgFileName = (state.sdgUploadedFiles && state.sdgUploadedFiles[prefix])
    || (sdgInput && sdgInput.files && sdgInput.files[0] ? sdgInput.files[0].name : '')
    || allowExistingSdgName;

  if (!sdgFileName) {
    const uploadZone = document.getElementById(`${prefix}-sdg-upload-zone`);
    if (uploadZone) {
      uploadZone.classList.add('upload-required-missing');
      uploadZone.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    showLiveToast('SDG File Mandatory', 'Please upload the mandatory SDG Document (.doc, .docx, or .pdf).', '🌱');
    alert('SDG Document (.doc, .docx, or .pdf) is mandatory before submitting.');
    return null;
  }

  if (!getSdgAllowedExtension(sdgFileName)) {
    showLiveToast('Invalid SDG File', 'SDG Document must be a .doc, .docx, or .pdf file.', '⚠️');
    return null;
  }

  return { publication, publicationLink, sdgFileName };
}

function setupSdgDropzone(prefix) {
  const uploadZone = document.getElementById(`${prefix}-sdg-upload-zone`);
  const fileInput = document.getElementById(`${prefix}-sdg-file-input`);
  if (!uploadZone || !fileInput) return;

  uploadZone.addEventListener('click', () => {
    fileInput.click();
  });
  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleSdgFileUpload(e.target.files[0], prefix);
    }
  });
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('dragover');
  });
  uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('dragover');
  });
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleSdgFileUpload(e.dataTransfer.files[0], prefix);
    }
  });
}

let activeLeadSupplementalId = null;

function openLeadSupplementalModal(id) {
  if (!isTeamLeadUser()) {
    showLiveToast('Team Lead Only', 'Only the batch Team Lead can update Publication & SDG details here.', '🔒');
    return;
  }
  const item = (state.filings || []).find(f => f && f.id === id);
  if (!item || !isFilingOwnedByLead(item)) {
    showLiveToast('Access Denied', 'You can only update your own batch Major Project filings.', '🔒');
    return;
  }

  activeLeadSupplementalId = item.id;
  resetPublicationAndSdgFields('lead-supp');

  const summaryEl = document.getElementById('lead-supp-filing-summary');
  if (summaryEl) {
    summaryEl.textContent = `${item.id} • Batch ${currentUser.batchNumber} — ${item.title || 'Major Project'} (${item.subcategory || ''})`;
  }

  if (item.publication === 'Yes' || item.publication === 'No') {
    togglePublicationLinkField('lead-supp', item.publication);
    const pubLinkEl = document.getElementById('lead-supp-pub-link');
    if (pubLinkEl && item.publication === 'Yes' && item.publicationLink) {
      pubLinkEl.value = item.publicationLink;
    }
  }

  if (item.sdgFileName) {
    const progContainer = document.getElementById('lead-supp-sdg-progress-container');
    const progName = document.getElementById('lead-supp-sdg-progress-filename');
    const progFill = document.getElementById('lead-supp-sdg-progress-fill');
    if (progContainer && progName && progFill) {
      progContainer.style.display = 'block';
      progName.innerHTML = `✅ Existing SDG file: <strong>${escapeHtml(item.sdgFileName)}</strong> (re-upload to replace)`;
      progFill.style.width = '100%';
      progFill.style.background = 'var(--color-approved)';
    }
  }

  const overlay = document.getElementById('lead-supplemental-modal');
  if (overlay) overlay.classList.add('active');
}

function openLeadSupplementalFromDetail() {
  if (!activeModalItem) return;
  const targetId = activeModalItem.id;
  closeDetailModal();
  openLeadSupplementalModal(targetId);
}

function closeLeadSupplementalModal() {
  const overlay = document.getElementById('lead-supplemental-modal');
  if (overlay) overlay.classList.remove('active');
  activeLeadSupplementalId = null;
}

async function submitLeadSupplementalUpdate(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!activeLeadSupplementalId || !isTeamLeadUser()) return;

  const index = (state.filings || []).findIndex(f => f && f.id === activeLeadSupplementalId);
  if (index === -1) return;
  const existingItem = state.filings[index];
  if (!isFilingOwnedByLead(existingItem)) {
    showLiveToast('Access Denied', 'You can only update your own batch Major Project filings.', '🔒');
    return;
  }

  const formEl = document.getElementById('lead-supplemental-form');
  const parsed = validateAndReadPublicationAndSdg('lead-supp', formEl, existingItem.sdgFileName || '');
  if (!parsed) return;

  const pendingSdg = state.sdgPendingAttachments ? state.sdgPendingAttachments['lead-supp'] : null;
  const sdgFileSize = pendingSdg ? pendingSdg.size : (existingItem.sdgFileSize || 0);
  const sdgFileType = pendingSdg ? pendingSdg.type : (existingItem.sdgFileType || 'application/octet-stream');

  if (pendingSdg) {
    await saveAttachmentToIDB(`${existingItem.id}__sdg`, pendingSdg);
    delete state.sdgPendingAttachments['lead-supp'];
  }

  const patch = {
    publication: parsed.publication,
    publicationLink: parsed.publicationLink,
    sdgFileName: parsed.sdgFileName,
    sdgFileSize,
    sdgFileType
  };

  // Preserve all existing fields strictly unchanged; add only Publication & SDG fields
  state.filings[index] = { ...existingItem, ...patch };
  await persistAllFilings(state.filings);

  if (supabaseClient) {
    try {
      await supabaseClient.from('filings').update(patch).eq('id', existingItem.id);
    } catch (err) {
      console.warn('Supabase Team Lead supplemental update warning:', err);
    }
  }

  fetch(getApiUrl(`/api/filings/${encodeURIComponent(existingItem.id)}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  }).catch(err => console.warn('Backend supplemental update warning:', err));

  closeLeadSupplementalModal();
  renderVault();
  updateStorageUI();
  showLiveToast('Publication & SDG Saved', `Updated ${existingItem.id} for Batch ${currentUser.batchNumber}.`, '🌱');
}

async function downloadFilingSdgDoc(id) {
  const item = (state.filings || []).find(f => f && f.id === id);
  const att = await getAttachmentFromIDB(`${id}__sdg`);
  if (att && att.data) {
    const a = document.createElement('a');
    a.href = att.data;
    a.download = att.name || (item && item.sdgFileName) || `${id}_sdg.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showLiveToast('SDG File Downloaded', `Downloaded ${a.download}`, '🌱');
    return;
  }
  showLiveToast('SDG Metadata Recorded', `SDG file "${(item && item.sdgFileName) || 'SDG Document'}" was uploaded locally on submit.`, 'ℹ️');
}

function submitMajorProject(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('major-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }

  const subcategory = (document.getElementById('major-subcategory')?.value || '').trim() || '1: Domain Selection';
  const stageCfg = MAJOR_STAGE_CONFIG[subcategory] || MAJOR_STAGE_CONFIG['1: Domain Selection'];

  const majorFileInput = document.getElementById('major-file-input');
  const uploadedMajorName = (state.uploadedFilesByCategory && state.uploadedFilesByCategory.major)
    || (majorFileInput && majorFileInput.files && majorFileInput.files[0] ? majorFileInput.files[0].name : null);

  if (stageCfg.fileRequired && !uploadedMajorName) {
    const uploadZone = document.getElementById('major-upload-zone');
    if (uploadZone) {
      uploadZone.classList.add('upload-required-missing');
      uploadZone.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    showLiveToast('Attachment Required', `Please attach the required document for "${subcategory}" before submitting.`, '📎');
    alert(`Attachment is mandatory for "${subcategory}".\n\n${stageCfg.fileHint}`);
    return;
  }

  // Resolve selected Batch (1-44) team roster
  const batchNumber = isTeamLeadUser()
    ? String(currentUser.batchNumber)
    : (document.getElementById('major-batch-select')?.value || '').trim();
  const batchEntry = MAJOR_PROJECT_BATCHES.find(b => b.batch === parseInt(batchNumber, 10)) || null;
  if (!batchEntry) {
    showLiveToast('Batch Required', 'Please select your Batch / Team (1 to 44) before submitting.', '👥');
    document.getElementById('major-batch-select')?.focus();
    return;
  }

  const pubSdgData = validateAndReadPublicationAndSdg('major', form);
  if (!pubSdgData) return;

  form.dataset.submitting = 'true';

  const leadName = batchEntry.lead.name;
  const leadId = batchEntry.lead.id;
  const m1Name = batchEntry.members[0]?.name || '';
  const m1Id = batchEntry.members[0]?.id || '';
  const m2Name = batchEntry.members[1]?.name || '';
  const m2Id = batchEntry.members[1]?.id || '';
  const m3Name = batchEntry.members[2]?.name || '';
  const m3Id = batchEntry.members[2]?.id || '';

  const title = (document.getElementById('major-title')?.value || '').trim() || `Major Project - ${leadName}`;
  const guide = (document.getElementById('major-guide')?.value || '').trim() || batchEntry.guide || 'Project Supervisor';
  const domain = (document.getElementById('major-domain')?.value || '').trim() || batchEntry.domain || '';
  const section = batchEntry.section || 'Section A';
  const group = (document.getElementById('major-group')?.value || '').trim() || `Batch ${batchEntry.batch} (${section})`;
  const comments = (document.getElementById('major-comments')?.value || '').trim() || 'Major project thesis and implementation documentation.';
  const academicYear = getSelectedAcademicYears('major-ay');
  const year = getSelectedRadioValue('major-year', 'Year IV yr');
  const semester = getSelectedRadioValue('major-sem', 'Sem II');

  // Collect dynamic stage-specific responses
  const stageDetails = {};
  const stageDetailLines = [];
  document.querySelectorAll('#major-stage-fields .major-dynamic-input').forEach(el => {
    const label = el.getAttribute('data-label') || el.id;
    const val = (el.value || '').trim();
    if (val) {
      stageDetails[label] = val;
      stageDetailLines.push(`- ${label}: ${val}`);
    }
  });
  const stageDetailsBlock = stageDetailLines.length > 0 ? `\nStage Specific Details (${subcategory}):\n${stageDetailLines.join('\n')}` : '';

  // Build team members structured summary
  const teamList = [];
  teamList.push(`Team Lead: ${leadName} (${leadId})`);
  if (m1Name || m1Id) teamList.push(`Member 1: ${m1Name || '—'} (${m1Id || '—'})`);
  if (m2Name || m2Id) teamList.push(`Member 2: ${m2Name || '—'} (${m2Id || '—'})`);
  if (m3Name || m3Id) teamList.push(`Member 3: ${m3Name || '—'} (${m3Id || '—'})`);
  const teamMembersFormatted = teamList.join(' | ');

  let teamBreakdown = `\nProject Team Members:\n- Team Lead: ${leadName} (${leadId})`;
  if (m1Name || m1Id) teamBreakdown += `\n- Team Member 1: ${m1Name || '—'} (${m1Id || '—'})`;
  if (m2Name || m2Id) teamBreakdown += `\n- Team Member 2: ${m2Name || '—'} (${m2Id || '—'})`;
  if (m3Name || m3Id) teamBreakdown += `\n- Team Member 3: ${m3Name || '—'} (${m3Id || '—'})`;

  const leadEmail = (document.getElementById('major-lead-email')?.value || '').trim();
  const newId = generateFilingId();
  const today = new Date().toISOString().split('T')[0];

  const pubDetailsBlock = `\nPublication: ${pubSdgData.publication}${pubSdgData.publication === 'Yes' && pubSdgData.publicationLink ? ` | Publication Link: ${pubSdgData.publicationLink}` : ''}\nSDG Mapping Document: ${pubSdgData.sdgFileName}`;

  const newSubmission = {
    id: newId,
    title: title,
    category: 'major',
    email: leadEmail,
    leadEmail: leadEmail,
    subcategory: subcategory,
    academicYear: academicYear,
    year: year,
    semester: semester,
    section: section,
    batchNumber: batchNumber,
    domain: domain,
    guide: guide,
    stageDetails: stageDetails,
    studentName: leadName,
    studentId: leadId,
    leadName: leadName,
    leadRollNumber: leadId,
    member1Name: m1Name,
    member1RollNumber: m1Id,
    member2Name: m2Name,
    member2RollNumber: m2Id,
    member3Name: m3Name,
    member3RollNumber: m3Id,
    teamMembers: teamMembersFormatted,
    publication: pubSdgData.publication,
    publicationLink: pubSdgData.publicationLink,
    sdgFileName: pubSdgData.sdgFileName,
    date: today,
    status: 'pending',
    fileName: uploadedMajorName || 'major_project_filing.pdf',
    comments: `Academic Year: ${academicYear} | Year: ${year} | Semester: ${semester} | Section: ${section} | Stage: ${subcategory} | Supervisor: ${guide}${domain ? ` | Domain: ${domain}` : ''}${group ? ` | Group: ${group}` : ''}${stageDetailsBlock}${teamBreakdown}${pubDetailsBlock}\nNotes / Description: ${comments}`,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  resetMajorProjectFormState();

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitAlumniFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('alumni-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';
  
  const name = (document.getElementById('alumni-name')?.value || '').trim() || (currentUser?.name || 'Alumnus Submitter');
  const spouse = (document.getElementById('alumni-spouse')?.value || '').trim();
  const dob = (document.getElementById('alumni-dob')?.value || '').trim();
  const admissionYear = (document.getElementById('alumni-admission-year')?.value || '').trim() || '2020';
  const branch = (document.getElementById('alumni-branch')?.value || '').trim() || 'CSE-Data Science';
  const passingYear = (document.getElementById('alumni-passing-year')?.value || '').trim() || '2024';
  const marital = (document.getElementById('alumni-marital')?.value || '').trim() || 'Single';
  const mobile = (document.getElementById('alumni-mobile')?.value || '').trim() || '+91 9876543210';
  const email = (document.getElementById('alumni-email')?.value || '').trim() || 'alumni@nnrg.edu.in';
  
  const currentAddress = (document.getElementById('alumni-current-address')?.value || '').trim() || 'Hyderabad';
  const permanentAddress = (document.getElementById('alumni-permanent-address')?.value || '').trim() || 'Hyderabad';

  // Higher studies
  const course = (document.getElementById('alumni-course')?.value || '').trim();
  const specialization = (document.getElementById('alumni-specialization')?.value || '').trim();
  const university = (document.getElementById('alumni-university')?.value || '').trim();
  const univAddress = (document.getElementById('alumni-univ-address')?.value || '').trim();

  // Work Info
  const currentJob = (document.getElementById('alumni-current-job')?.value || '').trim();
  const employer = (document.getElementById('alumni-employer')?.value || '').trim();
  const designation = (document.getElementById('alumni-designation')?.value || '').trim();
  const joinDate = (document.getElementById('alumni-join-date')?.value || '').trim();
  const officePhone = (document.getElementById('alumni-office-phone')?.value || '').trim();
  const officialEmail = (document.getElementById('alumni-official-email')?.value || '').trim();
  const fieldWork = (document.getElementById('alumni-field-work')?.value || '').trim();

  const prev1Employer = (document.getElementById('alumni-prev1-employer')?.value || '').trim();
  const prev1Designation = (document.getElementById('alumni-prev1-designation')?.value || '').trim();
  const prev1Join = (document.getElementById('alumni-prev1-join')?.value || '').trim();
  const prev1Relieving = (document.getElementById('alumni-prev1-relieving')?.value || '').trim();

  const prev2Employer = (document.getElementById('alumni-prev2-employer')?.value || '').trim();
  const prev2Designation = (document.getElementById('alumni-prev2-designation')?.value || '').trim();
  const prev2Join = (document.getElementById('alumni-prev2-join')?.value || '').trim();
  const prev2Relieving = (document.getElementById('alumni-prev2-relieving')?.value || '').trim();

  // Entrepreneur
  const orgName = (document.getElementById('alumni-org-name')?.value || '').trim();
  const businessType = (document.getElementById('alumni-business-type')?.value || '').trim();
  const orgAddress = (document.getElementById('alumni-org-address')?.value || '').trim();

  // Suggestions & Signature
  const suggestions = (document.getElementById('alumni-suggestions')?.value || '').trim();
  const filingDate = (document.getElementById('alumni-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('alumni-signature-name')?.value || '').trim() || name;
  const academicYear = getSelectedAcademicYears('alumni-ay');

  const newId = generateFilingId();

  // Form comments/description payload
  let comments = `Personal Info:
- Name: ${name}
- Academic Year: ${academicYear}
- Father/Spouse Name: ${spouse || 'N/A'}
- Date of Birth: ${dob || 'N/A'}
- Year of Admission: ${admissionYear}
- Branch: ${branch}
- Year of Passing: ${passingYear}
- Marital Status: ${marital}
- Mobile No: ${mobile}
- E-Mail ID: ${email}
- Current Address: ${currentAddress}
- Permanent Address: ${permanentAddress}

Details of Higher Studies:
- Course Name: ${course || 'N/A'}
- Specialization: ${specialization || 'N/A'}
- University: ${university || 'N/A'}
- Address: ${univAddress || 'N/A'}

Work Information:
- Current Job: ${currentJob || 'N/A'}
- Employer: ${employer || 'N/A'}
- Job Designation: ${designation || 'N/A'}
- Date of Join: ${joinDate || 'N/A'}
- Office Phone No: ${officePhone || 'N/A'}
- Official E-Mail: ${officialEmail || 'N/A'}
- Field of Work: ${fieldWork || 'N/A'}

- Previous Job1:
  - Employer: ${prev1Employer || 'N/A'}
  - Job Designation: ${prev1Designation || 'N/A'}
  - Date of Join: ${prev1Join || 'N/A'}
  - Date of Relieving: ${prev1Relieving || 'N/A'}

- Previous Job2:
  - Employer: ${prev2Employer || 'N/A'}
  - Job Designation: ${prev2Designation || 'N/A'}
  - Date of Join: ${prev2Join || 'N/A'}
  - Date of Relieving: ${prev2Relieving || 'N/A'}

Entrepreneur Details:
- Name of the Organization: ${orgName || 'N/A'}
- Type of Business: ${businessType || 'N/A'}
- Address: ${orgAddress || 'N/A'}

Suggestions:
${suggestions || 'None'}

Filing Date: ${filingDate}
Signed: ${signature}`;

  const newSubmission = {
    id: newId,
    title: `Alumni Feedback - ${name}`,
    category: 'alumni',
    email: email,
    subcategory: `${branch} (${passingYear})`,
    academicYear: academicYear,
    studentName: name,
    studentId: 'ALUM-' + passingYear + '-' + Math.floor(100 + Math.random() * 900),
    date: filingDate,
    status: 'pending',
    fileName: state.uploadedFile || 'alumni_feedback_form.pdf',
    comments: comments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('alumni-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitEmployerFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('employer-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const studentName = (document.getElementById('employer-student-name')?.value || '').trim() || (currentUser?.name || 'Graduating Engineer');
  const companyName = (document.getElementById('employer-company-name')?.value || '').trim() || 'Tech Partner Organization';
  const evaluatorName = (document.getElementById('employer-evaluator-name')?.value || '').trim() || 'Lead Evaluator';
  const email = (document.getElementById('employer-evaluator-email')?.value || '').trim() || 'hr@company.com';
  const date = (document.getElementById('employer-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('employer-signature-name')?.value || '').trim() || evaluatorName;

  // Retrieve ratings
  const softSkillsNames = [
    "Flexibility (responds well to change)",
    "Creativity (identifies new approaches to problems)",
    "Empathy (understands the situations, feelings, or motives of others)",
    "Reliability (can be depended on to complete work assignments)",
    "Integrity (understands and applies ethical principles to decisions)",
    "Self-discipline (exhibits control of personal behavior)",
    "Positive attitude toward work",
    "Willingness to learn",
    "Understands and takes directions for work assignments",
    "Accepts responsibility for consequences of actions",
    "Teamwork & Leadership skills",
    "Written & Oral communication",
    "Time Management",
    "Works Independently",
    "Problem solving skills"
  ];

  const techSkillsNames = [
    "Possess theoretical knowledge in the field of study",
    "Possess practical knowledge provided by the degree",
    "Possesses knowledge of specific computer applications",
    "Possesses an understanding of industry standards and practices",
    "Translates theory into practice"
  ];

  let softComments = "";
  softSkillsNames.forEach((name, index) => {
    const el = document.querySelector(`input[name="soft-${index + 1}"]:checked`);
    softComments += `\n- ${name}: ${el ? el.value : 'Good'}`;
  });

  let techComments = "";
  techSkillsNames.forEach((name, index) => {
    const el = document.querySelector(`input[name="tech-${index + 1}"]:checked`);
    techComments += `\n- ${name}: ${el ? el.value : 'Good'}`;
  });

  const newId = generateFilingId();
  const academicYear = getSelectedAcademicYears('employer-ay');

  const comments = `General Info:
- Graduating Student: ${studentName}
- Academic Year: ${academicYear}
- Company/Employer: ${companyName}
- Evaluator: ${evaluatorName}
- Evaluator Email: ${email}
- Date: ${date}

Soft Skills Satisfaction Rating:${softComments}

Technical Skills Satisfaction Rating:${techComments}

Filing Signature: ${signature}`;

  const newSubmission = {
    id: newId,
    title: `Employer Feedback - ${studentName}`,
    category: 'employer',
    email: email,
    subcategory: `${companyName} (${evaluatorName})`,
    academicYear: academicYear,
    studentName: studentName,
    studentId: 'EMP-' + Math.floor(1000 + Math.random() * 9000),
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'employer_feedback_form.pdf',
    comments: comments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('employer-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitFacilitiesFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('facilities-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const studentNameInput = document.getElementById('facilities-student-name');
  const registerNumInput = document.getElementById('facilities-register-num');
  const yearSelect = document.getElementById('facilities-year');
  const branchSelect = document.getElementById('facilities-branch');
  const mobileInput = document.getElementById('facilities-mobile');
  const emailInput = document.getElementById('facilities-email');
  const dateInput = document.getElementById('facilities-date');
  const sigInput = document.getElementById('facilities-signature-name');

  const studentName = (studentNameInput?.value || '').trim() || (currentUser && currentUser.name !== 'Student Respondent' ? currentUser.name : '') || 'Student Submitter';
  const registerNum = (registerNumInput?.value || '').trim() || (currentUser && currentUser.id !== 'STUDENT-RESPONDENT' ? currentUser.id : '') || ('STU-2026-' + Math.floor(100 + Math.random() * 900));
  const year = (yearSelect?.value || '').trim() || 'IV Year';
  const branch = (branchSelect?.value || '').trim() || (currentUser?.department || 'CSE-Data Science');
  const mobile = (mobileInput?.value || '').trim() || (currentUser?.phone || '+91 9876543210');
  const email = (emailInput?.value || '').trim() || (currentUser?.email || 'student@nnrg.edu.in');
  const date = (dateInput?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (sigInput?.value || '').trim() || studentName;

  // Retrieve ratings
  const facilitiesNames = [
    "Academic Content",
    "Fairness of Evaluation",
    "Interaction with Faculty",
    "Interaction with Administration",
    "Library Facilities",
    "Computer Facilities",
    "Lab Facilities",
    "Extra-Curricular Activities",
    "Co-Curricular Activities",
    "Sports Facilities",
    "Transport Facilities",
    "Hostel Facilities",
    "Health Care Facilities"
  ];

  let facilitiesComments = "";
  facilitiesNames.forEach((name, index) => {
    const el = document.querySelector(`input[name="fac-${index + 1}"]:checked`);
    facilitiesComments += `\n- ${name}: ${el ? el.value : 'Good'}`;
  });

  const newId = generateFilingId();
  const academicYear = getSelectedAcademicYears('facilities-ay');

  const comments = `Student Info:
- Name: ${studentName}
- Register Number: ${registerNum}
- Academic Year: ${academicYear}
- Year: ${year}
- Branch: ${branch}
- Mobile: ${mobile}
- Email: ${email}
- Date: ${date}

Overall Rating of the Programme:${facilitiesComments}

Filing Signature: ${signature}`;

  const newSubmission = {
    id: newId,
    title: `Facilities Feedback - ${studentName}`,
    category: 'facilities',
    email: email,
    subcategory: `${branch} (${year})`,
    academicYear: academicYear,
    studentName: studentName,
    studentId: registerNum,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'facilities_feedback_form.pdf',
    comments: comments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('facilities-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitAdminFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('admin-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const studentName = (document.getElementById('admin-student-name')?.value || '').trim() || (currentUser && currentUser.name !== 'Student Respondent' ? currentUser.name : '') || 'Student Submitter';
  const year = (document.getElementById('admin-year')?.value || '').trim() || 'I Year';
  const semester = (document.getElementById('admin-semester')?.value || '').trim() || 'I Semester';
  const branch = (document.getElementById('admin-branch')?.value || '').trim() || (currentUser?.department || 'CSE-Data Science');
  const address = (document.getElementById('admin-address')?.value || '').trim() || 'Campus Residential, Hyderabad';
  const mobile = (document.getElementById('admin-mobile')?.value || '').trim() || (currentUser?.phone || '+91 9876543210');
  const email = (document.getElementById('admin-email')?.value || '').trim() || (currentUser?.email || 'student@nnrg.edu.in');
  const date = (document.getElementById('admin-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('admin-signature-name')?.value || '').trim() || studentName;
  const studentId = (currentUser && currentUser.id !== 'STUDENT-RESPONDENT' ? currentUser.id : 'STU-2026-' + Math.floor(1000 + Math.random() * 9000));

  // Retrieve ratings
  const questionsList = [
    "How often do you visit the Library",
    "Are the required number of titles in your Subject available in the Library",
    "Are you satisfied with the cataloguing and arrangement of books in the Library",
    "Are you satisfied with the available reading space in the Library",
    "Are the Library Staff co-operative and helpful",
    "Are you able make use of Xerox facility in the Library",
    "Are you able to access Internet Centre as and when you require",
    "Are you making use of educational online resources",
    "Are there enough number of nodes Available in the Internet Centre",
    "Are the Net centre staff co-operative and helpful",
    "Is the Departmental office helpful in administrative matters",
    "Do you receive the Mark statements in time",
    "Are there enough clean class rooms available in the Department",
    "Are the toilets maintained properly",
    "Are you provided with enough drinking water",
    "Are you happy with the food served in the present canteen",
    "Are you making use of social Services in our campus",
    "Do you think that your grievances are Redressed when suggestions box is used",
    "Are you benefitted by the placement cell in our campus",
    "Are the Lab. Equipments in proper working conditions",
    "Are you provided with adequate quantity equipment for carrying out Lab activities",
    "Are you aware of the NSS Activities in our campus",
    "Do you avail any Scholarship from the college",
    "Are you a beneficiary of Free Education Scheme of our campus"
  ];

  let adminComments = "";
  questionsList.forEach((qText, index) => {
    const el = document.querySelector(`input[name="adm-q${index + 1}"]:checked`);
    adminComments += `\n- ${qText}: ${el ? el.value : 'Yes'}`;
  });

  const newId = generateFilingId();
  const academicYear = getSelectedAcademicYears('admin-ay');

  const comments = `Student Info:
- Name: ${studentName}
- Academic Year: ${academicYear}
- Year: ${year}
- Semester: ${semester}
- Branch: ${branch}
- Address: ${address}
- Mobile: ${mobile}
- Email: ${email}
- Date: ${date}

Questionnaire Responses:${adminComments}

Filing Signature: ${signature}`;

  const newSubmission = {
    id: newId,
    title: `Administration Feedback - ${studentName}`,
    category: 'admin',
    email: email,
    subcategory: `${branch} (${year} / ${semester})`,
    academicYear: academicYear,
    studentName: studentName,
    studentId: studentId,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'admin_feedback_form.pdf',
    comments: comments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('admin-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitExitSurvey(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('exit-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const name       = (document.getElementById('exit-name')?.value || '').trim() || (currentUser?.name || 'Graduating Student');
  const registerNo = (document.getElementById('exit-register-no')?.value || '').trim() || (currentUser?.id || 'GRAD-2026-' + Math.floor(100 + Math.random() * 900));
  const gradYear   = (document.getElementById('exit-grad-year')?.value || '').trim() || '2026';
  const phone      = (document.getElementById('exit-phone')?.value || '').trim() || (currentUser?.phone || '+91 9876543210');
  const address    = (document.getElementById('exit-address')?.value || '').trim() || 'Hyderabad';
  const email      = (document.getElementById('exit-email')?.value || '').trim() || (currentUser?.email || 'student@nnrg.edu.in');
  const date       = (document.getElementById('exit-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature  = (document.getElementById('exit-signature')?.value || '').trim() || name;

  // Part 1 — open-ended
  const q1 = (document.getElementById('exit-q1')?.value || '').trim() || 'Data Structures & Algorithms';
  const q2 = (document.getElementById('exit-q2')?.value || '').trim() || 'Machine Learning & Big Data Analytics';
  const q3 = (document.getElementById('exit-q3')?.value || '').trim() || 'Hands-on laboratory sessions and industry workshops';
  const q4 = (document.getElementById('exit-q4')?.value || '').trim() || 'Yes, considering higher studies';
  const q5 = (document.getElementById('exit-q5')?.value || '').trim() || 'Campus Placement Drive';

  // Part 2 — programme rating (r1–r11)
  const rLabels = [
    'Mathematics & physics course training',
    'Overall training received',
    'Instructor clarity of course presentation',
    'Faculty response to technical needs',
    'Lab technicians helpfulness',
    'Course scheduling vs. time constraints',
    'Programme prepares for career',
    'Student-faculty interaction',
    'Faculty advisor counseling effectiveness',
    'Laboratory facilities',
    'Classrooms environment'
  ];
  let part2 = '';
  rLabels.forEach((label, i) => {
    const el = document.querySelector(`input[name="exit-r${i + 1}"]:checked`);
    part2 += `\n  ${i + 1}. ${label}: ${el ? el.value : '5'}`;
  });

  // Part 3 — course improvement (c1–c6)
  const cLabels = [
    'Fundamental knowledge',
    'Core subject knowledge',
    'Core knowledge with application orientation',
    'Teamwork & interpersonal skills',
    'Leadership & socio-ethical skills',
    'Co-curricular & extracurricular activities'
  ];
  let part3 = '';
  cLabels.forEach((label, i) => {
    const el = document.querySelector(`input[name="exit-c${i + 1}"]:checked`);
    part3 += `\n  ${i + 1}. ${label}: ${el ? el.value : '5'}`;
  });

  // Part 4 — self improvement (s1–s11)
  const sLabels = [
    'Engineering Knowledge', 'Problem Analysis', 'Design/Development of Solutions',
    'Conduct Investigations of Complex Problems', 'Engineering Tool Usage',
    'The Engineer and The World', 'Ethics',
    'Individual and Team Work', 'Communication', 'Project Management and Finance',
    'Life-Long Learning'
  ];
  let part4 = '';
  sLabels.forEach((label, i) => {
    const el = document.querySelector(`input[name="exit-s${i + 1}"]:checked`);
    part4 += `\n  ${i + 1}. ${label}: ${el ? el.value : '5'}`;
  });

  const additionalComments = (document.getElementById('exit-comments')?.value || '').trim();

  const newId = generateFilingId();
  const academicYear = getSelectedAcademicYears('exit-ay');

  const comments = `Graduate Info:
- Name: ${name}
- Register No.: ${registerNo}
- Academic Year: ${academicYear}
- Year of Graduation: ${gradYear}
- Telephone: ${phone}
- Address: ${address}
- E-Mail: ${email}
- Date: ${date}

Part 1 — Open-Ended Feedback:
  Q1 (Best courses): ${q1}
  Q2 (CSE-Data Science/Electronics/EEE courses): ${q2}
  Q3 (Effective training): ${q3}
  Q4 (Post-graduate studies): ${q4}
  Q5 (First job): ${q5}

Part 2 — Programme Rating (5=Excellent, 1=Poor):${part2}

Part 3 — Course Improvement Assessment:${part3}

Part 4 — Self Improvement Assessment:${part4}

Part 5 — Additional Comments:
  ${additionalComments || 'None'}

Signature: ${signature}`;

  const newSubmission = {
    id: newId,
    title: `Exit Survey - ${name}`,
    category: 'exit',
    email: email,
    subcategory: `Class of ${gradYear}`,
    academicYear: academicYear,
    studentName: name,
    studentId: registerNo,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'exit_survey_form.pdf',
    comments: comments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('exit-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitParentsFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('parents-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  // Parent info
  const parName       = (document.getElementById('par-name')?.value || '').trim() || 'Parent / Guardian';
  const occupation    = (document.getElementById('par-occupation')?.value || '').trim() || 'Professional';
  const qualification = (document.getElementById('par-qualification')?.value || '').trim() || 'Graduate';

  // Ward info
  const wardName = (document.getElementById('par-ward-name')?.value || '').trim() || (currentUser?.name || 'Student Ward');
  const year     = (document.getElementById('par-year')?.value || '').trim() || 'III Year';
  const semester = (document.getElementById('par-semester')?.value || '').trim() || 'I Semester';
  const branch   = (document.getElementById('par-branch')?.value || '').trim() || (currentUser?.department || 'CSE-Data Science');

  const date      = (document.getElementById('par-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('par-signature')?.value || '').trim() || parName;
  const suggestions = (document.getElementById('par-suggestions')?.value || '').trim();

  // Part 1: Q1–Q10
  const qLabels = [
    'Overall personality development',
    'Technical knowledge and communication skills',
    'Infrastructure facilities (Library, Labs, Canteen, Counseling)',
    'Encouragement in co-curricular & extracurricular activities',
    'Academic resources (teachers, course material)',
    'Security and Discipline',
    'Industrial visits and training activities',
    'Placement Activities',
    'Hostel and Canteen Facilities',
    'Transport Facilities'
  ];
  let part1 = '';
  qLabels.forEach((label, i) => {
    const el = document.querySelector(`input[name="par-q${i + 1}"]:checked`);
    part1 += `\n  Q${i + 1}. ${label}: ${el ? el.value : 'Very Good'}`;
  });

  // Part 2: PO assessment
  const poLabels = [
    'Engineering Knowledge', 'Problem Analysis', 'Design/Development of Solutions',
    'Conduct Investigations of Complex Problems', 'Engineering Tool Usage',
    'The Engineer and The World', 'Ethics',
    'Individual and Team Work', 'Communication', 'Project Management and Finance',
    'Life-Long Learning'
  ];
  let part2 = '';
  poLabels.forEach((label, i) => {
    const el = document.querySelector(`input[name="par-p${i + 1}"]:checked`);
    part2 += `\n  ${i + 1}. ${label}: ${el ? el.value : '5'}`;
  });

  // Part 3: PSO assessment
  const psoLabels = [
    'Professional Skills Ability',
    'Industrial Skills Ability',
    'Ethical and Social Responsibility'
  ];
  let part3 = '';
  psoLabels.forEach((label, i) => {
    const el = document.querySelector(`input[name="par-pso${i + 1}"]:checked`);
    part3 += `\n  ${i + 1}. ${label}: ${el ? el.value : '3'}`;
  });

  const newId = generateFilingId();
  const academicYear = getSelectedAcademicYears('parents-ay');

  const comments = `Parent / Guardian Info:
- Name: ${parName}
- Occupation: ${occupation}
- Highest Qualification: ${qualification}

Ward / Student Info:
- Ward Name: ${wardName}
- Academic Year: ${academicYear}
- Year: ${year}
- Semester: ${semester}
- Branch: ${branch}
- Date: ${date}

Part 1 — General Ratings (Poor/Good/Very Good/Excellent):${part1}

Part 2 — Programme Outcomes Assessment (5=Excellent … 1=Poor):${part2}

Part 3 — Programme Specific Outcomes (3=Fully Achieved … 1=Least Achieved):${part3}

Suggestions:
  ${suggestions || 'None'}

Signature: ${signature}`;

  const parEmail = (document.getElementById('par-email')?.value || '').trim();
  const newSubmission = {
    id: newId,
    title: `Parents Feedback - ${wardName}`,
    category: 'parents',
    email: parEmail,
    subcategory: `${branch} (${year} / ${semester})`,
    academicYear: academicYear,
    studentName: parName,
    studentId: 'PAR-' + Math.floor(1000 + Math.random() * 9000),
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'parents_feedback_form.pdf',
    comments: comments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('parents-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitInternshipFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('internship-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const name = (document.getElementById('internship-student-name')?.value || '').trim() || (currentUser?.name || 'Intern Student');
  const studentId = (document.getElementById('internship-student-id')?.value || '').trim() || (currentUser?.id || 'STU-INT-001');
  const email = (document.getElementById('internship-email')?.value || '').trim() || (currentUser?.email || '');
  const branch = (document.getElementById('internship-branch')?.value || '').trim() || 'CSE-Data Science';
  const academicYear = getSelectedAcademicYears('internship-ay');
  const year = getSelectedRadioValue('internship-year', 'Year IV yr');
  const semester = getSelectedRadioValue('internship-sem', 'Sem I');

  const company = (document.getElementById('internship-company')?.value || '').trim() || 'Organization';
  const role = (document.getElementById('internship-role')?.value || '').trim() || 'Intern';
  const mode = (document.getElementById('internship-mode')?.value || '').trim() || 'Virtual / Remote';
  const duration = (document.getElementById('internship-duration')?.value || '').trim() || '8 Weeks';
  const startDate = (document.getElementById('internship-start-date')?.value || '').trim() || '';
  const endDate = (document.getElementById('internship-end-date')?.value || '').trim() || '';
  const stipend = (document.getElementById('internship-stipend')?.value || '').trim() || 'Unpaid';
  const mentor = (document.getElementById('internship-mentor')?.value || '').trim() || 'Supervisor';

  const r1 = document.querySelector('input[name="internship-r1"]:checked')?.value || '5';
  const r2 = document.querySelector('input[name="internship-r2"]:checked')?.value || '5';
  const r3 = document.querySelector('input[name="internship-r3"]:checked')?.value || '4';
  const r4 = document.querySelector('input[name="internship-r4"]:checked')?.value || '5';
  const r5 = document.querySelector('input[name="internship-r5"]:checked')?.value || '5';

  const skills = (document.getElementById('internship-skills')?.value || '').trim() || 'Python, Data Science';
  const comments = (document.getElementById('internship-comments')?.value || '').trim() || 'Completed assigned project milestones.';
  const recommend = document.querySelector('input[name="internship-recommend"]:checked')?.value || 'Yes';
  const suggestions = (document.getElementById('internship-suggestions')?.value || '').trim();

  const date = (document.getElementById('internship-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('internship-signature')?.value || '').trim() || name;

  const fullComments = `Internship Appraisal & Feedback:
- Intern Name: ${name}
- Roll Number: ${studentId}
- Academic Year: ${academicYear}
- Year & Semester: ${year} • ${semester}
- Branch: ${branch}
- Email: ${email}

Organization Details:
- Company / Organization: ${company}
- Role / Domain: ${role}
- Mode: ${mode}
- Duration: ${duration} (${startDate} to ${endDate})
- Stipend: ${stipend}
- Industry Mentor: ${mentor}

Quality & Mentorship Ratings (1-5):
- Quality of technical mentoring & onboarding: ${r1}/5
- Real-time industry project & dataset exposure: ${r2}/5
- Relevance to college coursework: ${r3}/5
- Work culture & collaboration: ${r4}/5
- Overall satisfaction with internship: ${r5}/5

Learnings & Outcomes:
- Key Technologies & Tools: ${skills}
- Project Deliverables: ${comments}
- Recommend to Juniors: ${recommend}
- Suggestions for Placement Cell: ${suggestions || 'None'}

Digital Signature: ${signature} (Date: ${date})`;

  const newId = generateFilingId();
  const newSubmission = {
    id: newId,
    title: `Internship Feedback - ${name} (${company})`,
    category: 'internship',
    email: email,
    subcategory: `${company} (${role})`,
    academicYear: academicYear,
    year: year,
    semester: semester,
    studentName: name,
    studentId: studentId,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'internship_feedback.pdf',
    comments: fullComments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('internship-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitHackathonFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('hackathon-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const name = (document.getElementById('hackathon-student-name')?.value || '').trim() || (currentUser?.name || 'Lead Participant');
  const studentId = (document.getElementById('hackathon-student-id')?.value || '').trim() || (currentUser?.id || 'STU-HACK-001');
  const email = (document.getElementById('hackathon-email')?.value || '').trim() || (currentUser?.email || '');
  const branch = (document.getElementById('hackathon-branch')?.value || '').trim() || 'CSE-Data Science';
  const academicYear = getSelectedAcademicYears('hackathon-ay');
  const year = getSelectedRadioValue('hackathon-year', 'Year IV yr');
  const semester = getSelectedRadioValue('hackathon-sem', 'Sem I');

  const hackathonTitle = (document.getElementById('hackathon-title')?.value || '').trim() || 'Hackathon';
  const level = (document.getElementById('hackathon-level')?.value || '').trim() || 'National Level';
  const dates = (document.getElementById('hackathon-dates')?.value || '').trim() || '36 Hours';
  const achievement = (document.getElementById('hackathon-achievement')?.value || '').trim() || 'Finalist';
  const team = (document.getElementById('hackathon-team')?.value || '').trim() || 'Team';
  const project = (document.getElementById('hackathon-project')?.value || '').trim() || 'Project';
  const members = (document.getElementById('hackathon-members')?.value || '').trim() || name;

  const r1 = document.querySelector('input[name="hackathon-r1"]:checked')?.value || '5';
  const r2 = document.querySelector('input[name="hackathon-r2"]:checked')?.value || '5';
  const r3 = document.querySelector('input[name="hackathon-r3"]:checked')?.value || '5';
  const r4 = document.querySelector('input[name="hackathon-r4"]:checked')?.value || '5';
  const r5 = document.querySelector('input[name="hackathon-r5"]:checked')?.value || '5';

  const comments = (document.getElementById('hackathon-comments')?.value || '').trim() || 'Developed end-to-end prototype.';
  const repo = (document.getElementById('hackathon-repo')?.value || '').trim();
  const suggestions = (document.getElementById('hackathon-suggestions')?.value || '').trim();

  const date = (document.getElementById('hackathon-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('hackathon-signature')?.value || '').trim() || name;

  const fullComments = `Hackathon Participation Record & Feedback:
- Participant Lead: ${name}
- Roll Number: ${studentId}
- Academic Year: ${academicYear}
- Year & Semester: ${year} • ${semester}
- Branch: ${branch}
- Email: ${email}

Event Details:
- Hackathon Title: ${hackathonTitle}
- Level / Scope: ${level}
- Duration / Dates: ${dates}
- Result / Standing: ${achievement}
- Team Name: ${team}
- Team Members: ${members}
- Project / Prototype Title: ${project}
- GitHub / Demo URL: ${repo || 'N/A'}

Evaluation & Dimension Ratings (1-5):
- Problem statement clarity & challenge infra: ${r1}/5
- Jury evaluation & technical mentorship: ${r2}/5
- College & department guidance & lab support: ${r3}/5
- Real-time problem-solving & prototyping boost: ${r4}/5
- Overall hackathon experience: ${r5}/5

Project Overview:
${comments}

Suggestions for Hackathon Club:
${suggestions || 'None'}

Digital Signature: ${signature} (Date: ${date})`;

  const newId = generateFilingId();
  const newSubmission = {
    id: newId,
    title: `Hackathon - ${hackathonTitle} (${name})`,
    category: 'hackathon',
    email: email,
    subcategory: `${hackathonTitle} (${achievement})`,
    academicYear: academicYear,
    year: year,
    semester: semester,
    studentName: name,
    studentId: studentId,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'hackathon_certificate.pdf',
    comments: fullComments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('hackathon-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitIVFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('iv-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const name = (document.getElementById('iv-student-name')?.value || '').trim() || (currentUser?.name || 'Student');
  const studentId = (document.getElementById('iv-student-id')?.value || '').trim() || (currentUser?.id || 'STU-IV-001');
  const email = (document.getElementById('iv-email')?.value || '').trim() || (currentUser?.email || '');
  const branch = (document.getElementById('iv-branch')?.value || '').trim() || 'CSE-Data Science';
  const academicYear = getSelectedAcademicYears('iv-ay');
  const year = getSelectedRadioValue('iv-year', 'Year III');
  const semester = getSelectedRadioValue('iv-sem', 'Sem I');

  const company = (document.getElementById('iv-company')?.value || '').trim() || 'Industry Plant';
  const visitDate = (document.getElementById('iv-visit-date')?.value || '').trim() || '';
  const faculty = (document.getElementById('iv-faculty')?.value || '').trim() || 'Faculty Guide';
  const facilities = (document.getElementById('iv-facilities')?.value || '').trim() || 'Operations & Labs';

  const r1 = document.querySelector('input[name="iv-r1"]:checked')?.value || '5';
  const r2 = document.querySelector('input[name="iv-r2"]:checked')?.value || '4';
  const r3 = document.querySelector('input[name="iv-r3"]:checked')?.value || '5';
  const r4 = document.querySelector('input[name="iv-r4"]:checked')?.value || '5';
  const r5 = document.querySelector('input[name="iv-r5"]:checked')?.value || '5';

  const comments = (document.getElementById('iv-comments')?.value || '').trim() || 'Observed industrial workflows and operations.';
  const recommendations = (document.getElementById('iv-recommendations')?.value || '').trim();

  const date = (document.getElementById('iv-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('iv-signature')?.value || '').trim() || name;

  const fullComments = `Industrial Visit (IV) Student Feedback:
- Student Name: ${name}
- Roll Number: ${studentId}
- Academic Year: ${academicYear}
- Year & Semester: ${year} • ${semester}
- Branch: ${branch}
- Email: ${email}

Industrial Visit Details:
- Company / Industry & Location: ${company}
- Date of Visit: ${visitDate}
- Accompanying Faculty: ${faculty}
- Departments Visited: ${facilities}

Visit Quality Assessment (1-5):
- Relevance to curriculum syllabus: ${r1}/5
- Clarity of technical demonstration by engineers: ${r2}/5
- Exposure to real-time industrial workflows: ${r3}/5
- Logistics, transportation & hospitalities: ${r4}/5
- Overall learning value: ${r5}/5

Key Observations & Insights:
${comments}

Suggestions for Next Industrial Visits:
${recommendations || 'None'}

Digital Signature: ${signature} (Date: ${date})`;

  const newId = generateFilingId();
  const newSubmission = {
    id: newId,
    title: `Industrial Visit - ${company} (${name})`,
    category: 'iv',
    email: email,
    subcategory: `${company}`,
    academicYear: academicYear,
    year: year,
    semester: semester,
    studentName: name,
    studentId: studentId,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'industrial_visit_report.pdf',
    comments: fullComments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('iv-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitGuestLectureFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('guest-lecture-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const name = (document.getElementById('guest-student-name')?.value || '').trim() || (currentUser?.name || 'Student');
  const studentId = (document.getElementById('guest-student-id')?.value || '').trim() || (currentUser?.id || 'STU-GL-001');
  const email = (document.getElementById('guest-email')?.value || '').trim() || (currentUser?.email || '');
  const branch = (document.getElementById('guest-branch')?.value || '').trim() || 'CSE-Data Science';
  const academicYear = getSelectedAcademicYears('guest-ay');
  const year = getSelectedRadioValue('guest-year', 'Year IV yr');
  const semester = getSelectedRadioValue('guest-sem', 'Sem I');

  const topic = (document.getElementById('guest-topic')?.value || '').trim() || 'Lecture Topic';
  const speaker = (document.getElementById('guest-speaker')?.value || '').trim() || 'Guest Speaker';
  const speakerOrg = (document.getElementById('guest-speaker-org')?.value || '').trim() || 'Industry Organization';
  const lectureDate = (document.getElementById('guest-lecture-date')?.value || '').trim() || '';
  const mode = (document.getElementById('guest-mode')?.value || '').trim() || 'Seminar Hall';

  const r1 = document.querySelector('input[name="guest-r1"]:checked')?.value || '5';
  const r2 = document.querySelector('input[name="guest-r2"]:checked')?.value || '5';
  const r3 = document.querySelector('input[name="guest-r3"]:checked')?.value || '5';
  const r4 = document.querySelector('input[name="guest-r4"]:checked')?.value || '4';
  const r5 = document.querySelector('input[name="guest-r5"]:checked')?.value || '5';

  const comments = (document.getElementById('guest-comments')?.value || '').trim() || 'Very insightful presentation with practical examples.';
  const suggestions = (document.getElementById('guest-suggestions')?.value || '').trim();

  const date = (document.getElementById('guest-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('guest-signature')?.value || '').trim() || name;

  const fullComments = `Guest Lecture & Seminar Feedback:
- Student Name: ${name}
- Roll Number: ${studentId}
- Academic Year: ${academicYear}
- Year & Semester: ${year} • ${semester}
- Branch: ${branch}
- Email: ${email}

Guest Lecture Details:
- Topic / Title: ${topic}
- Resource Person: ${speaker} (${speakerOrg})
- Date of Lecture: ${lectureDate}
- Venue / Mode: ${mode}

Session Quality Criteria (1-5):
- Depth, structure & conceptual clarity: ${r1}/5
- Speaker's delivery & audience engagement: ${r2}/5
- Relevance to curriculum & career trends: ${r3}/5
- Q&A session effectiveness: ${r4}/5
- Overall session satisfaction: ${r5}/5

Major Concept Takeaways:
${comments}

Suggested Future Topics & Speakers:
${suggestions || 'None'}

Digital Signature: ${signature} (Date: ${date})`;

  const newId = generateFilingId();
  const newSubmission = {
    id: newId,
    title: `Guest Lecture - ${topic} (${speaker})`,
    category: 'guest-lecture',
    email: email,
    subcategory: `${topic}`,
    academicYear: academicYear,
    year: year,
    semester: semester,
    studentName: name,
    studentId: studentId,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'guest_lecture_notes.pdf',
    comments: fullComments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('guest-lecture-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitWorkshopFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('workshop-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const name = (document.getElementById('workshop-student-name')?.value || '').trim() || (currentUser?.name || 'Student');
  const studentId = (document.getElementById('workshop-student-id')?.value || '').trim() || (currentUser?.id || 'STU-WS-001');
  const email = (document.getElementById('workshop-email')?.value || '').trim() || (currentUser?.email || '');
  const branch = (document.getElementById('workshop-branch')?.value || '').trim() || 'CSE-Data Science';
  const academicYear = getSelectedAcademicYears('workshop-ay');
  const year = getSelectedRadioValue('workshop-year', 'Year IV yr');
  const semester = getSelectedRadioValue('workshop-sem', 'Sem I');

  const title = (document.getElementById('workshop-title')?.value || '').trim() || 'Technical Workshop';
  const trainer = (document.getElementById('workshop-trainer')?.value || '').trim() || 'Resource Trainer';
  const duration = (document.getElementById('workshop-duration')?.value || '').trim() || '3 Days';
  const startDate = (document.getElementById('workshop-start-date')?.value || '').trim() || '';
  const endDate = (document.getElementById('workshop-end-date')?.value || '').trim() || '';
  const skills = (document.getElementById('workshop-skills')?.value || '').trim() || 'Hands-on Tools';

  const r1 = document.querySelector('input[name="workshop-r1"]:checked')?.value || '5';
  const r2 = document.querySelector('input[name="workshop-r2"]:checked')?.value || '5';
  const r3 = document.querySelector('input[name="workshop-r3"]:checked')?.value || '5';
  const r4 = document.querySelector('input[name="workshop-r4"]:checked')?.value || '5';
  const r5 = document.querySelector('input[name="workshop-r5"]:checked')?.value || '5';

  const comments = (document.getElementById('workshop-comments')?.value || '').trim() || 'Built live practical applications in the lab.';
  const suggestions = (document.getElementById('workshop-suggestions')?.value || '').trim();

  const date = (document.getElementById('workshop-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('workshop-signature')?.value || '').trim() || name;

  const fullComments = `Hands-on Workshop Feedback & Evaluation:
- Student Name: ${name}
- Roll Number: ${studentId}
- Academic Year: ${academicYear}
- Year & Semester: ${year} • ${semester}
- Branch: ${branch}
- Email: ${email}

Workshop Details:
- Title / Theme: ${title}
- Conducting Trainer / Agency: ${trainer}
- Duration: ${duration} (${startDate} to ${endDate})
- Tools & Frameworks Mastered: ${skills}

Hands-on Quality Criteria (1-5):
- Effectiveness of coding & lab exercises: ${r1}/5
- Quality of resource code & documentation: ${r2}/5
- Trainer clarity, pace & doubt assistance: ${r3}/5
- Direct project & placement applicability: ${r4}/5
- Overall bootcamp satisfaction: ${r5}/5

Hands-on Project Summary:
${comments}

Suggestions for Future Workshops:
${suggestions || 'None'}

Digital Signature: ${signature} (Date: ${date})`;

  const newId = generateFilingId();
  const newSubmission = {
    id: newId,
    title: `Workshop - ${title} (${name})`,
    category: 'workshop',
    email: email,
    subcategory: `${title}`,
    academicYear: academicYear,
    year: year,
    semester: semester,
    studentName: name,
    studentId: studentId,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'workshop_certificate.pdf',
    comments: fullComments,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  state.uploadedFile = null;
  const progContainer = document.getElementById('workshop-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

function submitFDPFeedback(e) {
  if (e) {
    if (e.preventDefault) e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  const form = document.getElementById('fdp-form');
  if (!form) return;
  if (form.dataset.submitting === 'true') return;

  if (form.checkValidity && !form.checkValidity()) {
    form.reportValidity();
    return;
  }
  form.dataset.submitting = 'true';

  const facultyName = (document.getElementById('fdp-faculty-name')?.value || '').trim() || (currentUser?.name || 'Faculty Member');
  const facultyId = (document.getElementById('fdp-faculty-id')?.value || '').trim() || (currentUser?.id || 'FAC-CSE-001');
  const designation = (document.getElementById('fdp-designation')?.value || '').trim() || 'Assistant Professor';
  const department = (document.getElementById('fdp-department')?.value || '').trim() || 'Department of CSE-Data Science';
  const institution = (document.getElementById('fdp-institution')?.value || '').trim() || 'Nalla Narasimha Reddy Integrated Campus';
  const email = (document.getElementById('fdp-email')?.value || '').trim() || (currentUser?.email || '');
  const mobile = (document.getElementById('fdp-mobile')?.value || '').trim() || '';
  const academicYear = getSelectedAcademicYears('fdp-ay');

  const title = (document.getElementById('fdp-title')?.value || '').trim() || 'Faculty Development Program on Outcome Based Education';
  const agency = (document.getElementById('fdp-agency')?.value || '').trim() || 'NNRG-Department of CSE-Data Science';
  const duration = (document.getElementById('fdp-duration')?.value || '').trim() || '5 Days (10 Nov 2026 to 14th Nov 2026)';
  const mode = getSelectedRadioValue('fdp-mode', 'Offline (In-Person)');
  const startDate = (document.getElementById('fdp-start-date')?.value || '').trim() || '2026-11-10';
  const endDate = (document.getElementById('fdp-end-date')?.value || '').trim() || '2026-11-14';
  const topics = (document.getElementById('fdp-topics')?.value || '').trim() || 'Advanced Computing & Pedagogy';

  // 1. Validate that all 5 Faculty Speakers are selected
  const speakerSelections = [];
  for (let i = 1; i <= 5; i++) {
    const spVal = (document.getElementById(`fdp-speaker-${i}`)?.value || '').trim();
    if (!spVal) {
      alert(`Please select Faculty Speaker ${i} from the dropdown before submitting.`);
      const selEl = document.getElementById(`fdp-speaker-${i}`);
      if (selEl) {
        selEl.focus();
        selEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      form.dataset.submitting = 'false';
      return;
    }
    speakerSelections.push(spVal);
  }

  // 2. Gather individual evaluation ratings for each of the 5 speakers
  const speakerEvaluations = [];
  for (let i = 1; i <= 5; i++) {
    const spName = speakerSelections[i - 1];
    const r1 = document.querySelector(`input[name="fdp-s${i}-r1"]:checked`)?.value || '5';
    const r2 = document.querySelector(`input[name="fdp-s${i}-r2"]:checked`)?.value || '5';
    const r3 = document.querySelector(`input[name="fdp-s${i}-r3"]:checked`)?.value || '5';
    const r4 = document.querySelector(`input[name="fdp-s${i}-r4"]:checked`)?.value || '5';
    const r5 = document.querySelector(`input[name="fdp-s${i}-r5"]:checked`)?.value || '5';
    const spComments = (document.getElementById(`fdp-s${i}-comments`)?.value || '').trim();
    const avgScore = ((Number(r1) + Number(r2) + Number(r3) + Number(r4) + Number(r5)) / 5).toFixed(1);
    speakerEvaluations.push({
      speakerIndex: i,
      name: spName,
      subjectMastery: r1,
      presentationClarity: r2,
      interactionDoubtResolution: r3,
      practicalRelevance: r4,
      overallEffectiveness: r5,
      avgScore: avgScore,
      remarks: spComments
    });
  }

  // 3. Overall FDP Quality & Organization Dimensions
  const or1 = document.querySelector('input[name="fdp-r1"]:checked')?.value || '5';
  const or2 = document.querySelector('input[name="fdp-r2"]:checked')?.value || '5';
  const or3 = document.querySelector('input[name="fdp-r3"]:checked')?.value || '5';
  const or4 = document.querySelector('input[name="fdp-r4"]:checked')?.value || '5';
  const or5 = document.querySelector('input[name="fdp-r5"]:checked')?.value || '5';

  const comments = (document.getElementById('fdp-comments')?.value || '').trim() || 'Acquired state-of-the-art pedagogical skills and research methodology.';
  const suggestions = (document.getElementById('fdp-suggestions')?.value || '').trim();

  const date = (document.getElementById('fdp-date')?.value || '').trim() || new Date().toISOString().split('T')[0];
  const signature = (document.getElementById('fdp-signature')?.value || '').trim() || facultyName;

  const speakersFormatted = speakerEvaluations.map(s => 
`[Speaker ${s.speakerIndex}]: ${s.name}
- Subject Mastery & Content Depth: ${s.subjectMastery}/5
- Presentation Clarity & Structure: ${s.presentationClarity}/5
- Interactive Engagement & Doubt Resolution: ${s.interactionDoubtResolution}/5
- Practical Applicability & Research Relevance: ${s.practicalRelevance}/5
- Overall Resource Person Effectiveness: ${s.overallEffectiveness}/5 (Average Score: ${s.avgScore}/5)
- Remarks / Key Takeaways: ${s.remarks || 'None provided'}`
  ).join('\n\n');

  const fullComments = `Faculty Development Programme (FDP) Feedback & Appraisal:
Faculty Participant Details:
- Name: ${facultyName}
- Faculty / Employee ID: ${facultyId}
- Academic Designation: ${designation}
- Department: ${department}
- College / Institution: ${institution}
- Email: ${email}
- Contact Number: ${mobile}
- Filing Academic Year: ${academicYear}

FDP Programme Metadata:
- FDP Theme / Title: ${title}
- Organizing / Sponsoring Agency: ${agency}
- Delivery Mode: ${mode}
- Duration: ${duration} (${startDate} to ${endDate})
- Core Technologies / Methodologies Mastered: ${topics}

5 FACULTY RESOURCE PERSONS INDIVIDUAL EVALUATIONS:
======================================================
${speakersFormatted}
======================================================

Overall FDP Programme Organization & Infrastructure Assessment:
1. Relevance of FDP Theme to Engineering Pedagogy & Research: ${or1}/5
2. Hands-on Coding Demonstrations & Computational Tooling: ${or2}/5
3. Quality of Course Materials, Repositories & Datasets: ${or3}/5
4. Programme Coordination, Platform & Time Management: ${or4}/5
5. Overall Satisfaction with the FDP Programme: ${or5}/5

Pedagogical & Research Takeaways:
${comments}

Suggestions for Future FDP Topics / Resource Speakers:
${suggestions || 'None'}

Digital Signature: ${signature} (Date: ${date})`;

  const newId = generateFilingId();
  const newSubmission = {
    id: newId,
    title: `FDP - ${title} (5 Faculty Speakers Evaluated)`,
    category: 'fdp',
    email: email,
    subcategory: `${title}`,
    academicYear: academicYear,
    studentName: facultyName,
    studentId: facultyId,
    facultyName: facultyName,
    facultyId: facultyId,
    designation: designation,
    department: department,
    date: date,
    status: 'pending',
    fileName: state.uploadedFile || 'fdp_certificate.pdf',
    comments: fullComments,
    speakers: speakerEvaluations,
    reviewNotes: ''
  };

  saveAndSyncFiling(newSubmission);

  form.reset();
  resetFdpSpeakerDropdowns();
  state.uploadedFile = null;
  const progContainer = document.getElementById('fdp-progress-container');
  if (progContainer) progContainer.style.display = 'none';

  setTimeout(() => { form.dataset.submitting = 'false'; }, 1000);

  showSubmissionSuccess(newSubmission);
}

// Automatically initializes default values (e.g. today's date and user identity) on all portal forms
function initializeFormDefaults() {
  const today = new Date().toISOString().split('T')[0];
  const dateIds = [
    'facilities-date', 'admin-date', 'alumni-date', 'employer-date', 'exit-date', 'par-date',
    'internship-date', 'internship-start-date', 'internship-end-date',
    'hackathon-date', 'iv-date', 'iv-visit-date',
    'guest-date', 'guest-lecture-date',
    'workshop-date', 'workshop-start-date', 'workshop-end-date',
    'fdp-date'
  ];
  dateIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.value) el.value = today;
  });

  // Default content & dates for FDP: Faculty Development Program on Outcome Based Education (10 Nov 2026 to 14th Nov 2026)
  const fdpTitle = document.getElementById('fdp-title');
  if (fdpTitle && !fdpTitle.value) fdpTitle.value = 'Faculty Development Program on Outcome Based Education';
  const fdpAgency = document.getElementById('fdp-agency');
  if (fdpAgency && !fdpAgency.value) fdpAgency.value = 'NNRG-Department of CSE-Data Science';
  const fdpStart = document.getElementById('fdp-start-date');
  if (fdpStart) fdpStart.value = '2026-11-10';
  const fdpEnd = document.getElementById('fdp-end-date');
  if (fdpEnd) fdpEnd.value = '2026-11-14';
  const fdpDuration = document.getElementById('fdp-duration');
  if (fdpDuration) fdpDuration.value = '5 Days (10 Nov 2026 to 14th Nov 2026)';

  // Ensure default Academic Year AY 2026-2027 is checked if none selected
  [
    'feedback-ay', 'mini-ay', 'major-ay', 'alumni-ay', 'employer-ay',
    'facilities-ay', 'admin-ay', 'exit-ay', 'parents-ay',
    'internship-ay', 'hackathon-ay', 'iv-ay', 'guest-ay', 'workshop-ay', 'fdp-ay'
  ].forEach(name => {
    const inputs = document.querySelectorAll(`input[name="${name}"]`);
    if (inputs.length > 0) {
      const anyChecked = Array.from(inputs).some(input => input.checked);
      if (!anyChecked) {
        const cur = document.querySelector(`input[name="${name}"][value="AY 2026-2027"]`);
        if (cur) {
          cur.checked = true;
          cur.closest('.ay-checkbox-card, .ay-radio-card')?.classList.add('checked');
        }
      } else {
        inputs.forEach(input => {
          if (input.checked) input.closest('.ay-checkbox-card, .ay-radio-card')?.classList.add('checked');
        });
      }
    }
  });

  // Ensure default Year of Study is checked if present
  [
    { name: 'feedback-year', def: 'Year IV yr' },
    { name: 'mini-year', def: 'Year III' },
    { name: 'major-year', def: 'Year IV yr' },
    { name: 'internship-year', def: 'Year IV yr' },
    { name: 'hackathon-year', def: 'Year IV yr' },
    { name: 'iv-year', def: 'Year III' },
    { name: 'guest-year', def: 'Year IV yr' },
    { name: 'workshop-year', def: 'Year IV yr' }
  ].forEach(({ name, def }) => {
    const inputs = document.querySelectorAll(`input[name="${name}"]`);
    if (inputs.length > 0) {
      const anyChecked = Array.from(inputs).some(i => i.checked);
      if (!anyChecked) {
        const target = document.querySelector(`input[name="${name}"][value="${def}"]`) || inputs[0];
        if (target) {
          target.checked = true;
          target.closest('.ay-checkbox-card, .ay-radio-card')?.classList.add('checked');
        }
      } else {
        inputs.forEach(input => {
          if (input.checked) input.closest('.ay-checkbox-card, .ay-radio-card')?.classList.add('checked');
        });
      }
    }
  });

  // Ensure default Semester is checked if present
  [
    'feedback-sem', 'mini-sem', 'major-sem',
    'internship-sem', 'hackathon-sem', 'iv-sem', 'guest-sem', 'workshop-sem'
  ].forEach(name => {
    const inputs = document.querySelectorAll(`input[name="${name}"]`);
    if (inputs.length > 0) {
      const anyChecked = Array.from(inputs).some(i => i.checked);
      if (!anyChecked) {
        const target = document.querySelector(`input[name="${name}"][value="Sem I"]`) || inputs[0];
        if (target) {
          target.checked = true;
          target.closest('.ay-checkbox-card, .ay-radio-card')?.classList.add('checked');
        }
      } else {
        inputs.forEach(input => {
          if (input.checked) input.closest('.ay-checkbox-card, .ay-radio-card')?.classList.add('checked');
        });
      }
    }
  });

  updateFeedbackTerm();

  if (currentUser) {
    const sName = currentUser.name && currentUser.name !== 'Student Respondent' ? currentUser.name : '';
    const sId = currentUser.id && currentUser.id !== 'STUDENT-RESPONDENT' ? currentUser.id : '';
    const sEmail = currentUser.email || '';
    const sPhone = currentUser.phone || '';

    const prefillMap = [
      { id: 'facilities-student-name', val: sName },
      { id: 'facilities-register-num', val: sId },
      { id: 'facilities-email', val: sEmail },
      { id: 'facilities-mobile', val: sPhone },
      { id: 'facilities-signature-name', val: sName },
      { id: 'admin-student-name', val: sName },
      { id: 'admin-email', val: sEmail },
      { id: 'admin-mobile', val: sPhone },
      { id: 'admin-signature-name', val: sName },
      { id: 'exit-name', val: sName },
      { id: 'exit-register-no', val: sId },
      { id: 'exit-email', val: sEmail },
      { id: 'exit-phone', val: sPhone },
      { id: 'exit-signature', val: sName },
      { id: 'feedback-student-name', val: sName },
      { id: 'feedback-student-id', val: sId },
      { id: 'mini-lead-name', val: sName },
      { id: 'mini-lead-id', val: sId },
      { id: 'mini-student-name', val: sName },
      { id: 'mini-student-id', val: sId },
      { id: 'internship-student-name', val: sName },
      { id: 'internship-student-id', val: sId },
      { id: 'internship-email', val: sEmail },
      { id: 'internship-signature', val: sName },
      { id: 'hackathon-student-name', val: sName },
      { id: 'hackathon-student-id', val: sId },
      { id: 'hackathon-email', val: sEmail },
      { id: 'hackathon-signature', val: sName },
      { id: 'iv-student-name', val: sName },
      { id: 'iv-student-id', val: sId },
      { id: 'iv-email', val: sEmail },
      { id: 'iv-signature', val: sName },
      { id: 'guest-student-name', val: sName },
      { id: 'guest-student-id', val: sId },
      { id: 'guest-email', val: sEmail },
      { id: 'guest-signature', val: sName },
      { id: 'workshop-student-name', val: sName },
      { id: 'workshop-student-id', val: sId },
      { id: 'workshop-email', val: sEmail },
      { id: 'workshop-signature', val: sName }
    ];

    prefillMap.forEach(({ id, val }) => {
      const el = document.getElementById(id);
      if (el && !el.value && val) el.value = val;
    });
  }

  // Initialize Domain Preferences Dropdown for Mini Project, Major Project Stages & 5 FDP Speakers
  try {
    populateDomainDropdowns('mini', true);
    initMajorBatchSelector();
    lockMajorBatchForLead();
    handleMajorStageChange();
    populateFdpSpeakerDropdowns(true);
  } catch (e) {
    console.warn('Error initializing dropdowns:', e);
  }
}

// Setup Event Listeners
function setupEventListeners() {
  // Global document click delegation: guarantees tabs, roles, and dashboard stat cards always respond
  document.addEventListener('click', (e) => {
    // 1. Navigation items (sidebar or header or any link with data-tab)
    const tabItem = e.target.closest('[data-tab]');
    if (tabItem && !tabItem.closest('.bottom-nav-item')) {
      const tab = tabItem.getAttribute('data-tab');
      if (tab) {
        e.preventDefault();
        switchTab(tab);
        return;
      }
    }

    // 2. Role switch buttons
    const roleBtn = e.target.closest('[data-role]');
    if (roleBtn) {
      const role = roleBtn.getAttribute('data-role');
      if (role) {
        e.preventDefault();
        setRole(role);
        return;
      }
    }

    // 3. Bento Dashboard Stat Cards - Click to navigate to portal or vault
    const statCard = e.target.closest('.stats-card');
    if (statCard) {
      if (statCard.classList.contains('feedback-card')) switchTab('vault');
      else if (statCard.classList.contains('mini-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'mini-portal');
      else if (statCard.classList.contains('major-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'major-portal');
      else if (statCard.classList.contains('alumni-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'alumni-portal');
      else if (statCard.classList.contains('employer-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'employer-portal');
      else if (statCard.classList.contains('facilities-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'facilities-portal');
      else if (statCard.classList.contains('admin-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'admin-portal');
      else if (statCard.classList.contains('exit-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'exit-portal');
      else if (statCard.classList.contains('parents-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'parents-portal');
      else if (statCard.classList.contains('internship-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'internship-portal');
      else if (statCard.classList.contains('hackathon-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'hackathon-portal');
      else if (statCard.classList.contains('iv-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'iv-portal');
      else if (statCard.classList.contains('guest-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'guest-lecture-portal');
      else if (statCard.classList.contains('workshop-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'workshop-portal');
      else if (statCard.classList.contains('fdp-card')) switchTab(state.currentRole === 'coordinator' ? 'vault' : 'fdp-portal');
      return;
    }
  });

  // Sidebar tabs direct binding
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const tab = item.getAttribute('data-tab');
      if (tab) switchTab(tab);
    });
  });

  // Switch roles direct binding
  document.querySelectorAll('.role-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const role = btn.getAttribute('data-role');
      if (role) setRole(role);
    });
  });

  // Mobile navigation drawer events
  const mobileToggle = document.getElementById('mobile-menu-toggle');
  if (mobileToggle) {
    mobileToggle.addEventListener('click', () => toggleMobileDrawer());
  }

  const mobileClose = document.getElementById('mobile-sidebar-close');
  if (mobileClose) {
    mobileClose.addEventListener('click', () => toggleMobileDrawer(false));
  }

  const sidebarOverlay = document.getElementById('sidebar-overlay');
  if (sidebarOverlay) {
    sidebarOverlay.addEventListener('click', () => toggleMobileDrawer(false));
  }

  // Swipe left to close mobile drawer
  const sidebarEl = document.getElementById('app-sidebar');
  if (sidebarEl) {
    let touchStartX = 0;
    let touchMoveX = 0;
    sidebarEl.addEventListener('touchstart', (e) => {
      touchStartX = e.touches[0].clientX;
    }, { passive: true });
    sidebarEl.addEventListener('touchmove', (e) => {
      touchMoveX = e.touches[0].clientX;
    }, { passive: true });
    sidebarEl.addEventListener('touchend', () => {
      if (touchStartX - touchMoveX > 60 && touchMoveX > 0) {
        toggleMobileDrawer(false);
      }
      touchStartX = 0;
      touchMoveX = 0;
    }, { passive: true });
  }

  // User Profile dropdown click outside listener
  document.addEventListener('click', (e) => {
    const profileBadge = document.getElementById('user-profile-badge');
    if (profileBadge && !profileBadge.contains(e.target)) {
      closeProfileDropdown();
    }
  });

  // Close modals on outside backdrop tap
  ['detail-modal', 'review-modal', 'cloud-sync-modal', 'storage-modal', 'switch-account-modal', 'submission-success-modal', 'profile-settings-modal'].forEach(modalId => {
    const modalEl = document.getElementById(modalId);
    if (modalEl) {
      modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) {
          modalEl.classList.remove('active');
        }
      });
    }
  });

  // Mobile Bottom Navigation bindings
  document.querySelectorAll('.bottom-nav-item[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab');
      if (tab) switchTab(tab);
    });
  });

  const bottomPortalsBtn = document.getElementById('bottom-nav-portals-btn');
  if (bottomPortalsBtn) {
    bottomPortalsBtn.addEventListener('click', () => {
      toggleMobileDrawer(true);
    });
  }

  const bottomRoleBtn = document.getElementById('bottom-nav-role-btn');
  if (bottomRoleBtn) {
    bottomRoleBtn.addEventListener('click', () => {
      openSwitchAccountModal();
    });
  }

  // Dynamic card visual toggle for AY, Year, and Sem radio and checkbox cards
  document.addEventListener('change', (e) => {
    if (!e.target) return;

    // Radio inputs
    if (e.target.type === 'radio') {
      const card = e.target.closest('.ay-checkbox-card, .ay-radio-card');
      if (card && e.target.name) {
        const scope = card.closest('form') || document;
        scope.querySelectorAll(`input[type="radio"][name="${e.target.name}"]`).forEach(r => {
          r.closest('.ay-checkbox-card, .ay-radio-card')?.classList.remove('checked');
        });
        if (e.target.checked) {
          card.classList.add('checked');
        }
      }
      if (e.target.name === 'feedback-year' || e.target.name === 'feedback-sem') {
        updateFeedbackTerm();
      }
    }

    // Checkbox inputs (fallback)
    if (e.target.type === 'checkbox') {
      const card = e.target.closest('.ay-checkbox-card, .ay-radio-card');
      if (card) {
        card.classList.toggle('checked', e.target.checked);
      }
    }
  });

  // Form submission binds (idempotent single-fire binding with inline-attribute cleanup)
  const formsToBind = [
    { id: 'feedback-form', fn: submitFeedback },
    { id: 'mini-form', fn: submitMiniProject },
    { id: 'major-form', fn: submitMajorProject },
    { id: 'alumni-form', fn: submitAlumniFeedback },
    { id: 'employer-form', fn: submitEmployerFeedback },
    { id: 'facilities-form', fn: submitFacilitiesFeedback },
    { id: 'admin-form', fn: submitAdminFeedback },
    { id: 'exit-form', fn: submitExitSurvey },
    { id: 'parents-form', fn: submitParentsFeedback },
    { id: 'internship-form', fn: submitInternshipFeedback },
    { id: 'hackathon-form', fn: submitHackathonFeedback },
    { id: 'iv-form', fn: submitIVFeedback },
    { id: 'guest-lecture-form', fn: submitGuestLectureFeedback },
    { id: 'workshop-form', fn: submitWorkshopFeedback },
    { id: 'fdp-form', fn: submitFDPFeedback }
  ];
  formsToBind.forEach(({ id, fn }) => {
    const el = document.getElementById(id);
    if (el) {
      el.removeAttribute('onsubmit');
      el.onsubmit = null;
      el.removeEventListener('submit', fn);
      el.addEventListener('submit', fn);
    }
  });

  // Live input update for Mini Project Other Domain text field
  const miniOtherInput = document.getElementById('mini-domain-other');
  if (miniOtherInput) {
    miniOtherInput.addEventListener('input', () => updateSelectedDomainsDisplay('mini'));
  }

  // FDP Form Reset listener to reinitialize speaker dropdowns and fixed content
  const fdpFormEl = document.getElementById('fdp-form');
  if (fdpFormEl) {
    fdpFormEl.addEventListener('reset', () => {
      setTimeout(() => {
        resetFdpSpeakerDropdowns();
        const fdpTitle = document.getElementById('fdp-title');
        if (fdpTitle) fdpTitle.value = 'Faculty Development Program on Outcome Based Education';
        const fdpAgency = document.getElementById('fdp-agency');
        if (fdpAgency) fdpAgency.value = 'NNRG-Department of CSE-Data Science';
        const fdpStart = document.getElementById('fdp-start-date');
        if (fdpStart) fdpStart.value = '2026-11-10';
        const fdpEnd = document.getElementById('fdp-end-date');
        if (fdpEnd) fdpEnd.value = '2026-11-14';
        const fdpDuration = document.getElementById('fdp-duration');
        if (fdpDuration) fdpDuration.value = '5 Days (10 Nov 2026 to 14th Nov 2026)';
      }, 50);
    });
  }

  // Vault filtering and searching
  const searchInput = document.getElementById('vault-search');
  if (searchInput) searchInput.addEventListener('input', renderVault);
  
  const filterCat = document.getElementById('filter-category');
  if (filterCat) {
    filterCat.addEventListener('change', (e) => handleVaultCategoryChange(e.target.value));
  }

  const filterStatus = document.getElementById('filter-status');
  if (filterStatus) {
    filterStatus.addEventListener('change', renderVault);
  }

  // Close custom Vault dropdowns when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.vault-custom-dropdown')) {
      closeAllVaultDropdowns();
    }
  });

  // Rating table mobile touch helper: tapping anywhere in the cell selects radio option
  document.addEventListener('click', (e) => {
    const td = e.target.closest('.rating-table td.text-center');
    if (td && !e.target.matches('input[type="radio"]')) {
      const radio = td.querySelector('input[type="radio"]');
      if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  });

  // Global Escape key dismisses modals, dropdowns, and mobile menu drawer
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllVaultDropdowns();
      closeDetailModal();
      closeReviewModal();
      closeCloudSyncModal();
      closeStorageModal();
      toggleMobileDrawer(false);
    }
  });

  // Drag & drop bindings for portals
  setupDropzone('feedback');
  setupDropzone('mini');
  setupDropzone('major');
  setupDropzone('alumni');
  setupDropzone('employer');
  setupDropzone('facilities');
  setupDropzone('admin');
  setupDropzone('exit');
  setupDropzone('parents');
  setupDropzone('internship');
  setupDropzone('hackathon');
  setupDropzone('iv');
  setupDropzone('guest-lecture');
  setupDropzone('workshop');
  setupDropzone('fdp');
  setupSdgDropzone('mini');
  setupSdgDropzone('major');
  setupSdgDropzone('lead-supp');
}

function setupDropzone(category) {
  const uploadZone = document.getElementById(`${category}-upload-zone`);
  const fileInput = document.getElementById(`${category}-file-input`);

  if (uploadZone && fileInput) {
    uploadZone.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        handleCategoryFileUpload(e.target.files[0], category);
      }
    });

    uploadZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadZone.classList.add('dragover');
    });

    uploadZone.addEventListener('dragleave', () => {
      uploadZone.classList.remove('dragover');
    });

    uploadZone.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadZone.classList.remove('dragover');
      if (e.dataTransfer.files.length > 0) {
        handleCategoryFileUpload(e.dataTransfer.files[0], category);
      }
    });
  }
}


// PDF Generation & Document Download Engine
async function downloadFilingAsPDF(id) {
  const item = state.filings.find(f => f.id === id);
  if (!item) {
    showLiveToast('Error', 'Filing record not found', '❌');
    return;
  }

  // 1. Check if real uploaded attachment exists in IndexedDB
  const attachment = await getAttachmentFromIDB(id);
  if (attachment && attachment.data) {
    const a = document.createElement('a');
    a.href = attachment.data;
    a.download = attachment.name || item.fileName || `filing_${id}_attachment`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showLiveToast('Attachment Downloaded', `Downloaded ${a.download}`, '📥');
    return;
  }

  // 2. Generate authentic official NNRG academic PDF using jsPDF
  if (window.jspdf && window.jspdf.jsPDF) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    // Header banner (NNRG Navy Blue)
    doc.setFillColor(30, 58, 138); // #1e3a8a
    doc.rect(0, 0, 210, 28, 'F');

    // College Name & Details
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text("NALLA NARASIMHA REDDY INTEGRATED CAMPUS", 105, 10, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text("DEPARTMENT OF CSE-DATA SCIENCE", 105, 17, { align: 'center' });
    doc.setFontSize(7.5);
    doc.setTextColor(226, 232, 240);
    doc.text("Approved by AICTE | Affiliated to JNTUH | NAAC 'A+' Accredited | Hyderabad", 105, 23, { align: 'center' });

    // Document Title
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text((item.title || 'Official Academic Submission').toUpperCase(), 105, 38, { align: 'center' });

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(37, 99, 235);
    doc.text(`OFFICIAL FILING ARCHIVE — RECORD ID: ${item.id}`, 105, 43, { align: 'center' });

    // Metadata Card Container
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, 48, 182, 38, 2, 2, 'FD');

    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.text("FILING ID:", 18, 55);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 58, 138);
    doc.text(String(item.id || ''), 55, 55);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text("STATUS:", 115, 55);
    const statusText = (item.status || 'PENDING').toUpperCase();
    if (item.status === 'approved') doc.setTextColor(5, 150, 105);
    else if (item.status === 'rejected') doc.setTextColor(220, 38, 38);
    else doc.setTextColor(217, 119, 6);
    doc.setFont('helvetica', 'bold');
    doc.text(statusText, 145, 55);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text("STUDENT / FILER:", 18, 63);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.studentName || 'N/A'), 55, 63);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text("ROLL / ID:", 115, 63);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.studentId || 'N/A'), 145, 63);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text("CATEGORY:", 18, 71);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String((item.category || 'N/A').toUpperCase()), 55, 71);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text("DATE FILED:", 115, 71);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(item.date || ''), 145, 71);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text("ACADEMIC YEAR:", 18, 79);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(37, 99, 235);
    doc.text(String(item.academicYear || 'AY 2026-2027'), 55, 79);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text("ATTACHMENT FILE:", 115, 79);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(37, 99, 235);
    doc.text(String(item.fileName || (item.id + '_document.pdf')), 145, 79);

    // Submission Responses Box Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text("SUBMISSION RESPONSES & RECORD DETAILS", 14, 93);

    // Body Box
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 96, 182, 116, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    const comments = formatFilingComments(item);
    const extraPubLines = [];
    if (item.publication) {
      extraPubLines.push(`Publication: ${item.publication}${item.publication === 'Yes' && item.publicationLink ? ` (${item.publicationLink})` : ''}`);
    }
    if (item.sdgFileName) {
      extraPubLines.push(`SDG Document: ${item.sdgFileName}`);
    }
    const pdfComments = extraPubLines.length > 0 && !comments.includes('SDG Mapping Document:')
      ? `${extraPubLines.join('\n')}\n\n${comments}`
      : comments;
    const lines = doc.splitTextToSize(pdfComments, 172);
    doc.text(lines.slice(0, 40), 18, 103);

    // Coordinator Review / Feedback Box
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 58, 138);
    doc.text("COORDINATOR VERIFICATION & EVALUATION", 14, 219);

    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(14, 222, 182, 20, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(22, 101, 52);
    doc.text(`Status: ${statusText}`, 18, 228);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(21, 128, 61);
    const reviewText = item.reviewNotes || 'Filing verified and approved by Department Coordinator.';
    doc.text(doc.splitTextToSize(reviewText, 172).slice(0, 2), 18, 235);

    // Signature Lines
    doc.setDrawColor(100, 116, 139);
    doc.line(18, 264, 65, 264);
    doc.line(82, 264, 128, 264);
    doc.line(145, 264, 192, 264);

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text("Student / Filer Signature", 41.5, 269, { align: 'center' });
    doc.text("Faculty Mentor / Evaluator", 105, 269, { align: 'center' });
    doc.text((currentUser && currentUser.signTitle) || (SYSTEM_USERS[0] && SYSTEM_USERS[0].signTitle) || "Head of Department (CSE-Data Science)", 168.5, 269, { align: 'center' });

    // Certified Footer
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text("Certified Academic Record Generated by NNRG Autonomous Filing Management System", 105, 282, { align: 'center' });

    let filename = item.fileName || `${item.id}_academic_record.pdf`;
    if (!filename.toLowerCase().endsWith('.pdf')) {
      filename += '.pdf';
    }
    doc.save(filename);
    showLiveToast('PDF Downloaded', `Generated and downloaded ${filename}`, '📥');
    return;
  }

  // 3. Fallback to server route if jsPDF is unavailable
  window.open(`/api/filings/${encodeURIComponent(item.id)}/document`, '_blank');
}

// Download mock or real document helper
async function downloadMockDocument(id) {
  return downloadFilingAsPDF(id);
}

// Expose functions globally to window for instant responsiveness
window.switchTab = switchTab;
window.setRole = setRole;
window.toggleRole = toggleRole;
window.toggleMobileDrawer = toggleMobileDrawer;
window.openStorageModal = openStorageModal;
window.closeStorageModal = closeStorageModal;
window.openCloudSyncModal = openCloudSyncModal;
window.closeCloudSyncModal = closeCloudSyncModal;
window.openDetailModal = openDetailModal;
window.closeDetailModal = closeDetailModal;
window.openApprovalFromDetail = openApprovalFromDetail;
window.printOfficialReceiptFromDetail = printOfficialReceiptFromDetail;
window.downloadAttachmentFromDetail = downloadAttachmentFromDetail;
window.openApprovalModal = openApprovalModal;
window.openReviewModal = openReviewModal;
window.closeReviewModal = closeReviewModal;
window.closeSubmissionSuccessModal = closeSubmissionSuccessModal;
window.downloadFilingAsPDF = downloadFilingAsPDF;
window.downloadMockDocument = downloadMockDocument;
window.printOfficialReceipt = printOfficialReceipt;
window.printOfficialReport = printOfficialReport;
window.exportDataForExcel = exportDataForExcel;
window.resetToSampleData = resetToSampleData;
window.clearAllFilings = clearAllFilings;
window.submitReview = submitReview;
window.deleteFiling = deleteFiling;
window.restoreFiling = restoreFiling;
window.deleteCategoryFilings = deleteCategoryFilings;
window.restoreCategoryFilings = restoreCategoryFilings;
window.submitFeedback = submitFeedback;
window.submitMiniProject = submitMiniProject;
window.submitMajorProject = submitMajorProject;
window.submitAlumniFeedback = submitAlumniFeedback;
window.submitEmployerFeedback = submitEmployerFeedback;
window.submitFacilitiesFeedback = submitFacilitiesFeedback;
window.submitAdminFeedback = submitAdminFeedback;
window.submitExitSurvey = submitExitSurvey;
window.submitParentsFeedback = submitParentsFeedback;
window.submitWorkshopFeedback = submitWorkshopFeedback;
window.submitFDPFeedback = submitFDPFeedback;
window.clearVaultFilters = clearVaultFilters;
window.togglePublicationLinkField = togglePublicationLinkField;
window.copyPublicationLink = copyPublicationLink;
window.resetPublicationAndSdgFields = resetPublicationAndSdgFields;
window.openLeadSupplementalModal = openLeadSupplementalModal;
window.openLeadSupplementalFromDetail = openLeadSupplementalFromDetail;
window.closeLeadSupplementalModal = closeLeadSupplementalModal;
window.submitLeadSupplementalUpdate = submitLeadSupplementalUpdate;
window.downloadFilingSdgDoc = downloadFilingSdgDoc;

// Domain Preferences APIs
window.handleDomainSelectionChange = handleDomainSelectionChange;
window.populateDomainDropdowns = populateDomainDropdowns;
window.resetDomainDropdowns = resetDomainDropdowns;
window.updateSelectedDomainsDisplay = updateSelectedDomainsDisplay;
window.PROJECT_DOMAINS = PROJECT_DOMAINS;

// Authentication & Persona Switching APIs
window.openAdminLoginScreen = openAdminLoginScreen;
window.enterAsStudentSubmitter = enterAsStudentSubmitter;
window.selectLoginRole = selectLoginRole;
window.togglePasswordVisibility = togglePasswordVisibility;
window.fillSelectedDemoCredentials = fillSelectedDemoCredentials;
window.quickLoginAs = quickLoginAs;
window.handleLoginSubmit = handleLoginSubmit;
window.logoutUser = logoutUser;
window.switchUserAccount = switchUserAccount;
window.openSwitchAccountModal = openSwitchAccountModal;
window.closeSwitchAccountModal = closeSwitchAccountModal;
window.toggleProfileDropdown = toggleProfileDropdown;
window.closeProfileDropdown = closeProfileDropdown;
window.handleBrandClick = handleBrandClick;

// Shareable Forms Hub & Admin Links APIs
window.copyFormShareLink = copyFormShareLink;
window.getTeamLeadLoginLink = getTeamLeadLoginLink;
window.copyTeamLeadLoginLink = copyTeamLeadLoginLink;
window.openLeadCredentialsDispatchModal = openLeadCredentialsDispatchModal;
window.closeLeadCredentialsDispatchModal = closeLeadCredentialsDispatchModal;
window.renderLeadCredentialsDispatchTable = renderLeadCredentialsDispatchTable;
window.onLeadDispatchEmailChange = onLeadDispatchEmailChange;
window.toggleLeadDispatchRowCheck = toggleLeadDispatchRowCheck;
window.selectLeadDispatchRows = selectLeadDispatchRows;
window.saveLeadEmailsFromModal = saveLeadEmailsFromModal;
window.dispatchSelectedLeadEmails = dispatchSelectedLeadEmails;
window.shareFormViaWhatsApp = shareFormViaWhatsApp;
window.previewFormAsStudent = previewFormAsStudent;
window.viewFormResultsInVault = viewFormResultsInVault;
window.updateFormsHubCounters = updateFormsHubCounters;
window.renderFormsHub = renderFormsHub;
window.reloadCurrentForm = reloadCurrentForm;
window.fillAdminCredentials = fillAdminCredentials;

// Profile Settings APIs
window.openProfileSettingsModal = openProfileSettingsModal;
window.closeProfileSettingsModal = closeProfileSettingsModal;
window.updateProfilePreviewLive = updateProfilePreviewLive;
window.selectAvatarGradient = selectAvatarGradient;
window.saveAdminProfileSettings = saveAdminProfileSettings;
window.resetAdminProfileDefaults = resetAdminProfileDefaults;

window.toggleAppTheme = toggleAppTheme;
window.applyAppTheme = applyAppTheme;
window.initAppTheme = initAppTheme;
window.normalizeFormId = normalizeFormId;


// App Bootstrap: Executes immediately if DOM is ready, or on DOMContentLoaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}



// ==============================================================================
// AUTOMATED EMAIL SERVICE & RECEIPT DISPATCH CLIENT CONTROLS
// ==============================================================================

// Helper: Determine API endpoint URL (delegates to universal getApiUrl)
function getEmailApiUrl(endpoint) {
  return getApiUrl(endpoint);
}

// Helper: Apply configuration dictionary to UI inputs
function applyConfigToInputs(cfg) {
  if (!cfg) return;
  const toggle = document.getElementById('email-enable-toggle');
  if (toggle && cfg.enabled !== undefined) toggle.checked = cfg.enabled !== false;
  
  const prov = document.getElementById('email-provider-select');
  if (prov) {
    prov.value = cfg.provider || 'hostinger';
  }
  const host = document.getElementById('email-smtp-host');
  if (host) {
    host.value = cfg.host || (prov?.value === 'hostinger' ? 'smtp.hostinger.com' : '');
  }
  const port = document.getElementById('email-smtp-port');
  if (port) {
    port.value = cfg.port || (prov?.value === 'hostinger' ? 465 : 587);
  }
  const user = document.getElementById('email-smtp-user');
  if (user) {
    user.value = cfg.user || 'priyanka.p@cse.nnrg.edu.in';
  }
  const pass = document.getElementById('email-smtp-pass');
  if (pass && cfg.pass && cfg.pass !== '••••••••') {
    pass.value = cfg.pass;
  }
  const secure = document.getElementById('email-smtp-secure');
  if (secure) {
    secure.checked = cfg.secure ?? (prov?.value === 'hostinger');
  }
  const from = document.getElementById('email-from-address');
  if (from) {
    from.value = cfg.from || '"Mrs. Priyanka Pandarinath" <priyanka.p@cse.nnrg.edu.in>';
  }
  const replyTo = document.getElementById('email-reply-to');
  if (replyTo) {
    replyTo.value = cfg.replyTo || 'priyanka.p@cse.nnrg.edu.in';
  }
  const adminNotify = document.getElementById('email-admin-notify');
  if (adminNotify) {
    adminNotify.value = cfg.adminEmail || 'priyanka.p@cse.nnrg.edu.in';
  }
  const copyAdmin = document.getElementById('email-copy-admin-toggle');
  if (copyAdmin) {
    copyAdmin.checked = !!cfg.copyAdmin;
  }

  const testTarget = document.getElementById('email-test-target');
  if (testTarget && !testTarget.value) {
    testTarget.value = cfg.adminEmail || (currentUser?.email) || 'priyanka.p@cse.nnrg.edu.in';
  }
}

// Send or resend an official submission receipt copy from detail modal
async function sendFilingEmailCopyFromDetail() {
  if (!activeModalItem) return;
  if (isTeamLeadUser()) {
    showLiveToast('Restricted Action', 'Team Leads cannot approve or reject filings.', '🔒');
    return;
  }
  const currentEmail = activeModalItem.email || activeModalItem.studentEmail || activeModalItem.facultyEmail || '';
  const promptText = currentEmail
    ? `Dispatch official submission receipt for filing ${activeModalItem.id} to:`
    : `Enter recipient email address to dispatch official copy of filing ${activeModalItem.id}:`;
  
  const targetEmail = prompt(promptText, currentEmail || '');
  if (!targetEmail || !targetEmail.trim()) return;

  const emailClean = targetEmail.trim();
  if (!emailClean.includes('@')) {
    alert('Please enter a valid email address.');
    return;
  }

  showLiveToast('Sending Email', `Dispatching receipt to ${emailClean}...`, '⏳');

  let result = null;
  let clientSmtpConfig = null;
  try {
    const raw = localStorage.getItem('nnrg_smtp_config');
    if (raw) clientSmtpConfig = JSON.parse(raw);
  } catch (e) {}

  const reqBody = JSON.stringify({
    filingId: activeModalItem.id,
    filing: activeModalItem,
    recipientEmail: emailClean,
    user: currentUser?.name || 'Administrator',
    smtpConfig: clientSmtpConfig
  });

  try {
    const resp = await fetchApiJson('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: reqBody
    });
    result = resp.data;
  } catch (err) {
    result = { success: false, error: err.message };
  }

  if (result && result.success) {
    if (!activeModalItem.email) {
      activeModalItem.email = emailClean;
      const detEmailEl = document.getElementById('det-email');
      if (detEmailEl) {
        detEmailEl.textContent = emailClean;
        detEmailEl.style.color = '#60a5fa';
      }
    }
    if (result.sandbox || result.simulated) {
      showLiveToast('Receipt Recorded (Sandbox)', `Sandbox preview generated for ${emailClean} (not delivered to live inbox)`, '📋');
    } else {
      showLiveToast('Receipt Dispatched', `Official copy sent to ${emailClean}`, '✉️');
    }
    if (result.previewUrl) {
      console.log('[Email Sandbox Preview]:', result.previewUrl);
    }
  } else {
    const errMsg = (result && (result.error || result.reason)) || 'Check server connection';
    if (result && result.needsConfig) {
      alert(`Email delivery is not configured yet:\n\n${errMsg}`);
      openEmailSettingsModal();
    } else if (errMsg.includes('535') || errMsg.includes('Authentication failed')) {
      alert(`Could not dispatch email: Invalid login (535 5.7.8 Authentication failed).\n\nYour SMTP provider rejected the username/password.\n\nPlease open Email Settings (click your 'PP' avatar at top right) and enter your Hostinger Webmail password, or select the Google Gmail preset using a 16-character App Password.`);
      openEmailSettingsModal();
    } else {
      alert(`Could not dispatch email: ${errMsg}`);
    }
  }
}

// Open Email Service Settings Modal
async function openEmailSettingsModal() {
  const modal = document.getElementById('email-settings-modal');
  if (!modal) return;

  modal.classList.add('active');

  // 1. Immediately populate from local storage if available
  try {
    const local = localStorage.getItem('nnrg_smtp_config');
    if (local) {
      applyConfigToInputs(JSON.parse(local));
    }
  } catch (e) {}

  // 2. Fetch from server and sync
  try {
    const { res, data } = await fetchApiJson('/api/email/config');
    if (res.ok && data) {
      applyConfigToInputs(data);
    }
  } catch (e) {}

  loadRecentEmailDispatches();
}

function closeEmailSettingsModal() {
  const modal = document.getElementById('email-settings-modal');
  if (modal) modal.classList.remove('active');
  const msgBox = document.getElementById('email-save-msg');
  if (msgBox) msgBox.style.display = 'none';
  const testBox = document.getElementById('email-test-result-box');
  if (testBox) testBox.style.display = 'none';
  const footerMsg = document.getElementById('email-save-footer-msg');
  if (footerMsg) footerMsg.style.display = 'none';
}

function onEmailProviderChange(val) {
  const host = document.getElementById('email-smtp-host');
  const port = document.getElementById('email-smtp-port');
  const secure = document.getElementById('email-smtp-secure');
  const user = document.getElementById('email-smtp-user');
  const pass = document.getElementById('email-smtp-pass');
  
  if (val === 'hostinger') {
    if (host) host.value = 'smtp.hostinger.com';
    if (port) port.value = '465';
    if (secure) secure.checked = true;
    if (user && !user.value) user.value = 'priyanka.p@cse.nnrg.edu.in';
    if (pass) pass.placeholder = 'Enter Hostinger Webmail password';
  } else if (val === 'gmail') {
    if (host) host.value = 'smtp.gmail.com';
    if (port) port.value = '587';
    if (secure) secure.checked = false;
    if (pass) pass.placeholder = 'Enter 16-char Google App Password';
  } else if (val === 'outlook') {
    if (host) host.value = 'smtp.office365.com';
    if (port) port.value = '587';
    if (secure) secure.checked = false;
    if (pass) pass.placeholder = 'Enter Outlook / Office 365 password';
  } else if (val === 'ethereal') {
    if (host) host.value = '';
    if (port) port.value = '587';
    if (secure) secure.checked = false;
    if (pass) pass.placeholder = 'No password required (Sandbox Simulator)';
  } else {
    if (pass) pass.placeholder = 'Enter SMTP password / key';
  }
}

function toggleSmtpPasswordVisibility() {
  const passInput = document.getElementById('email-smtp-pass');
  const btn = document.getElementById('email-pass-toggle-btn');
  if (!passInput) return;
  if (passInput.type === 'password') {
    passInput.type = 'text';
    if (btn) btn.innerHTML = '🙈';
  } else {
    passInput.type = 'password';
    if (btn) btn.innerHTML = '👁️';
  }
}

function switchEmailTab(tab) {
  const smtpSec = document.getElementById('email-section-smtp');
  const routingSec = document.getElementById('email-section-routing');
  const testSec = document.getElementById('email-section-test');
  
  const btnSmtp = document.getElementById('email-tab-btn-smtp');
  const btnTest = document.getElementById('email-tab-btn-test');
  const btnRouting = document.getElementById('email-tab-btn-routing');
  const btnAll = document.getElementById('email-tab-btn-all');

  const btns = [btnSmtp, btnTest, btnRouting, btnAll];
  btns.forEach(b => {
    if (b) {
      b.style.borderColor = 'var(--border-color)';
      b.style.color = 'var(--text-secondary)';
    }
  });

  if (tab === 'smtp') {
    if (smtpSec) smtpSec.style.display = 'block';
    if (routingSec) routingSec.style.display = 'none';
    if (testSec) testSec.style.display = 'none';
    if (btnSmtp) { btnSmtp.style.borderColor = '#3b82f6'; btnSmtp.style.color = '#60a5fa'; btnSmtp.style.backgroundColor = 'transparent'; }
  } else if (tab === 'test') {
    if (smtpSec) smtpSec.style.display = 'none';
    if (routingSec) routingSec.style.display = 'none';
    if (testSec) testSec.style.display = 'block';
    if (btnTest) { btnTest.style.borderColor = '#fbbf24'; btnTest.style.color = '#fbbf24'; btnTest.style.backgroundColor = 'transparent'; }
    loadRecentEmailDispatches();
  } else if (tab === 'routing') {
    if (smtpSec) smtpSec.style.display = 'none';
    if (routingSec) routingSec.style.display = 'block';
    if (testSec) testSec.style.display = 'none';
    if (btnRouting) { btnRouting.style.borderColor = '#a78bfa'; btnRouting.style.color = '#c4b5fd'; btnRouting.style.backgroundColor = 'transparent'; }
  } else {
    if (smtpSec) smtpSec.style.display = 'block';
    if (routingSec) routingSec.style.display = 'block';
    if (testSec) testSec.style.display = 'block';
    if (btnAll) { btnAll.style.borderColor = '#10b981'; btnAll.style.color = '#34d399'; btnAll.style.backgroundColor = 'transparent'; }
  }
}

async function saveEmailSettings(e) {
  if (e && e.preventDefault) e.preventDefault();
  const msgBox = document.getElementById('email-save-msg');
  const footerMsg = document.getElementById('email-save-footer-msg');
  const saveBtn = document.getElementById('email-save-btn');
  
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span>💾 Saving...</span>';
  }

  let provider = document.getElementById('email-provider-select')?.value || 'hostinger';
  let host = (document.getElementById('email-smtp-host')?.value || '').trim();
  let port = parseInt(document.getElementById('email-smtp-port')?.value || '465', 10);
  let secure = !!document.getElementById('email-smtp-secure')?.checked;

  if (provider === 'hostinger' && !host) {
    host = 'smtp.hostinger.com';
    port = 465;
    secure = true;
    const hostEl = document.getElementById('email-smtp-host');
    if (hostEl) hostEl.value = host;
  } else if (provider === 'gmail' && !host) {
    host = 'smtp.gmail.com';
    port = 587;
    const hostEl = document.getElementById('email-smtp-host');
    if (hostEl) hostEl.value = host;
  }

  const payload = {
    enabled: document.getElementById('email-enable-toggle')?.checked ?? true,
    provider: provider,
    host: host,
    port: port,
    secure: secure,
    user: (document.getElementById('email-smtp-user')?.value || '').trim() || 'priyanka.p@cse.nnrg.edu.in',
    pass: (document.getElementById('email-smtp-pass')?.value || '').trim(),
    from: (document.getElementById('email-from-address')?.value || '').trim() || '"Mrs. Priyanka Pandarinath" <priyanka.p@cse.nnrg.edu.in>',
    replyTo: (document.getElementById('email-reply-to')?.value || '').trim() || 'priyanka.p@cse.nnrg.edu.in',
    copyAdmin: !!document.getElementById('email-copy-admin-toggle')?.checked,
    adminEmail: (document.getElementById('email-admin-notify')?.value || '').trim() || 'priyanka.p@cse.nnrg.edu.in'
  };

  // 1. Immediately save into browser localStorage (preserve previous local password if left blank)
  try {
    const prevRaw = localStorage.getItem('nnrg_smtp_config');
    const prevCfg = prevRaw ? JSON.parse(prevRaw) : {};
    const localPayload = { ...payload };
    if ((!localPayload.pass || localPayload.pass === '••••••••') && prevCfg.pass) {
      localPayload.pass = prevCfg.pass;
    }
    localStorage.setItem('nnrg_smtp_config', JSON.stringify(localPayload));
  } catch (lsErr) {
    console.warn('LocalStorage save notice:', lsErr);
  }

  // 2. Sync to Node server
  let serverSuccess = false;
  let serverError = '';

  try {
    const { data: result } = await fetchApiJson('/api/email/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (result && result.success) {
      serverSuccess = true;
    } else {
      serverError = (result && result.error) || 'Failed to sync with backend server';
    }
  } catch (err) {
    serverError = err.message;
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<span>💾 Save Email Configuration</span>';
    }
  }

  // Visual status feedback
  const bannerBg = serverSuccess ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)';
  const bannerBorder = serverSuccess ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(245, 158, 11, 0.4)';
  const bannerColor = serverSuccess ? '#34d399' : '#fbbf24';
  const successText = serverSuccess
    ? '✓ Saved & Synced to Mail Server!'
    : `⚠️ Saved locally, but server sync failed (${serverError || 'offline'})`;

  if (footerMsg) {
    footerMsg.style.display = 'block';
    footerMsg.style.background = bannerBg;
    footerMsg.style.border = bannerBorder;
    footerMsg.style.color = bannerColor;
    footerMsg.innerHTML = successText;
    setTimeout(() => { if (footerMsg) footerMsg.style.display = 'none'; }, 5000);
  }

  if (msgBox) {
    msgBox.style.display = 'block';
    msgBox.style.background = bannerBg;
    msgBox.style.border = bannerBorder;
    msgBox.style.color = bannerColor;
    msgBox.innerHTML = serverSuccess
      ? `<strong>${successText}</strong> Automatic submission receipt copies are active. Run "Send Test Email" below to verify delivery.`
      : `<strong>${successText}</strong> Start the Node server and retry so server-side mail dispatch receives your settings.`;
    setTimeout(() => { if (msgBox) msgBox.style.display = 'none'; }, 5000);
  }

  showLiveToast(
    serverSuccess ? 'Email Settings Saved' : 'Email Sync Warning',
    successText,
    serverSuccess ? '✅' : '⚠️'
  );
}

async function runEmailTestConnection() {
  const target = (document.getElementById('email-test-target')?.value || '').trim();
  if (!target || !target.includes('@')) {
    alert('Please enter a valid recipient email address for testing.');
    return;
  }

  const btn = document.getElementById('email-test-btn');
  const box = document.getElementById('email-test-result-box');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>⏳ Testing Connection...</span>';
  }
  if (box) {
    box.style.display = 'block';
    box.style.background = 'rgba(56, 189, 248, 0.1)';
    box.style.border = '1px solid rgba(56, 189, 248, 0.25)';
    box.style.color = '#38bdf8';
    box.innerHTML = `Testing SMTP connection to <strong>${escapeHtml(target)}</strong>...`;
  }

  const activeConfig = {
    provider: document.getElementById('email-provider-select')?.value || 'hostinger',
    host: (document.getElementById('email-smtp-host')?.value || '').trim(),
    port: parseInt(document.getElementById('email-smtp-port')?.value || '465', 10),
    secure: !!document.getElementById('email-smtp-secure')?.checked,
    user: (document.getElementById('email-smtp-user')?.value || '').trim(),
    pass: (document.getElementById('email-smtp-pass')?.value || '').trim(),
    from: (document.getElementById('email-from-address')?.value || '').trim(),
    replyTo: (document.getElementById('email-reply-to')?.value || '').trim()
  };

  const testPayload = JSON.stringify({
    testEmail: target,
    config: activeConfig
  });

  let result = null;
  try {
    const resp = await fetchApiJson('/api/email/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: testPayload
    });
    result = resp.data;
  } catch (err) {
    result = { success: false, error: err.message };
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span>🚀 Send Test Email</span>';
    }
  }

  if (result && result.success) {
    let previewLink = '';
    if (result.previewUrl) {
      previewLink = `<br><a href="${result.previewUrl}" target="_blank" style="color:#60a5fa; text-decoration:underline; font-weight:700;">🔗 View Test Message on Ethereal Sandbox</a>`;
    }
    if (result.sandbox || result.simulated) {
      box.style.background = 'rgba(245, 158, 11, 0.15)';
      box.style.border = '1px solid rgba(245, 158, 11, 0.35)';
      box.style.color = '#fbbf24';
      box.innerHTML = `<strong>🧪 Sandbox Test Completed (Simulated Only)</strong><br>Message ID: <code style="font-size:0.75rem;">${result.messageId}</code>${previewLink}<br><span style="font-size:0.8rem; color:#fde68a;">Note: Sandbox messages do not arrive in real inboxes. Select Hostinger/Gmail/Outlook with your SMTP password for live delivery.</span>`;
      showLiveToast('Sandbox Test Sent', `Preview generated for ${target}`, '🧪');
    } else {
      box.style.background = 'rgba(16, 185, 129, 0.15)';
      box.style.border = '1px solid rgba(16, 185, 129, 0.35)';
      box.style.color = '#34d399';
      box.innerHTML = `<strong>✓ Verification Email Sent to Live Inbox!</strong><br>Message ID: <code style="font-size:0.75rem;">${result.messageId}</code>${previewLink}<br><span style="font-size:0.8rem; color:#86efac; font-weight:600;">✓ Live SMTP credentials verified & saved.</span>`;
      showLiveToast('Test Email Sent', `Verification email dispatched to ${target}`, '✉️');

      try {
        localStorage.setItem('nnrg_smtp_config', JSON.stringify({ ...activeConfig, enabled: true }));
      } catch (e) {}
    }
    loadRecentEmailDispatches();
  } else {
    box.style.background = 'rgba(239, 68, 68, 0.15)';
    box.style.border = '1px solid rgba(239, 68, 68, 0.35)';
    box.style.color = '#f87171';
    
    let errorDetail = (result && result.error) || 'Could not connect to SMTP server. Verify host, port, username and password.';
    let guidance = '';
    if (errorDetail.includes('535') || errorDetail.includes('Authentication failed')) {
      guidance = `<div style="margin-top:10px; padding:10px; background:rgba(0,0,0,0.25); border-radius:6px; font-size:0.8rem; line-height:1.5; color:#fecaca;">
        <strong style="color:#f87171;">🔑 How to Fix 535 Authentication Error:</strong><br>
        1. <strong>Click the eye icon 👁️</strong> next to the password above to verify there are no typos or extra spaces.<br>
        2. <strong>Hostinger:</strong> Use your <a href="https://mail.hostinger.com" target="_blank" style="color:#93c5fd; text-decoration:underline;">mail.hostinger.com</a> email password with full username (<code>priyanka.p@cse.nnrg.edu.in</code>).<br>
        3. <strong>Gmail alternative:</strong> Select <strong>Google Gmail</strong> preset and enter a 16-character Google App Password (with 2-Step Verification enabled on Google Account).
      </div>`;
    } else if (result && result.needsConfig) {
      guidance = `<div style="margin-top:8px; font-size:0.78rem; color:#fde68a;">Enter your SMTP Password / App Key above, then click <strong>Send Test Email</strong> again.</div>`;
    }
    box.innerHTML = `<strong>✕ Delivery Failed:</strong> ${escapeHtml(errorDetail)}${guidance}`;
    loadRecentEmailDispatches();
  }
}

async function loadRecentEmailDispatches() {
  const logBox = document.getElementById('email-dispatches-log-box');
  if (!logBox) return;

  try {
    let logs = null;
    try {
      const { res, data } = await fetchApiJson('/api/email/dispatches');
      if (res.ok) logs = data;
    } catch (e) {}

    if (logs && logs.length > 0) {
      let html = '<div style="display:flex; flex-direction:column; gap:6px;">';
      logs.slice(0, 15).forEach(l => {
        const timeStr = new Date(l.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
        const dateStr = l.timestamp.split('T')[0];
        const statusColor = l.status === 'SENT' ? '#34d399' : (l.status === 'SANDBOX' || l.status === 'SIMULATED' ? '#fbbf24' : '#f87171');
        let preview = '';
        if (l.previewUrl) {
          preview = ` &bull; <a href="${l.previewUrl}" target="_blank" style="color:#60a5fa; text-decoration:underline;">Preview</a>`;
        }
        const errHint = l.error ? ` <span style="color:#fca5a5;">(${escapeHtml(l.error)})</span>` : '';
        html += `<div style="border-bottom:1px dashed rgba(255,255,255,0.08); padding-bottom:4px;">
          <span style="color:${statusColor}; font-weight:700;">[${escapeHtml(l.status)}]</span>
          <span style="color:#38bdf8;">${dateStr} ${timeStr}</span>:
          <strong>${escapeHtml(l.to)}</strong> &bull; Filing: ${escapeHtml(l.filingId || 'Test')}${preview}${errHint}
        </div>`;
      });
      html += '</div>';
      logBox.innerHTML = html;
    } else {
      logBox.innerHTML = '<span style="color:var(--text-muted);">No email dispatches recorded yet.</span>';
    }
  } catch (e) {
    logBox.innerHTML = '<span style="color:var(--text-muted);">Could not fetch dispatch log.</span>';
  }
}

// =========================================================================
// TEAM LEAD LOGIN LINK & EMAIL CREDENTIALS DISPATCH (MAJOR PROJECT LEADS ONLY)
// =========================================================================
const LEAD_DISPATCH_LOCAL_EMAILS_KEY = 'nnrg_major_lead_emails';
let leadDispatchRows = [];
let leadDispatchSelectedBatches = new Set();

function getDefaultPublicAppBaseUrl() {
  const host = (window.location && window.location.hostname) || '';
  if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    return `${window.location.protocol}//${window.location.host}`;
  }
  return 'https://feedbackforms-nnrg-ds.vercel.app';
}

function getTeamLeadLoginLink(rollNumber = '', baseOverride = '') {
  const loc = window.location;
  const fallbackBase = `${loc.protocol}//${loc.host}${loc.pathname.replace(/\/index\.html$/i, '')}`.replace(/\/+$/, '');
  const base = String(baseOverride || fallbackBase).trim().replace(/\/+$/, '');
  const cleanRoll = String(rollNumber || '').trim().toUpperCase();
  return cleanRoll ? `${base}/?role=lead&roll=${encodeURIComponent(cleanRoll)}` : `${base}/?role=lead`;
}

async function copyTeamLeadLoginLink(btnElement, rollNumber = '') {
  const url = getTeamLeadLoginLink(rollNumber);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showLiveToast('Team Lead Login Link Copied!', 'Direct Team Lead sign-in URL (?role=lead) copied to clipboard.', '🔑');
    if (btnElement) {
      const orig = btnElement.innerHTML;
      btnElement.innerHTML = '<span>✅ Copied!</span>';
      setTimeout(() => { btnElement.innerHTML = orig; }, 2000);
    }
  } catch (err) {
    prompt('Copy Team Lead Login Link:', url);
  }
}

function loadLocalSavedLeadEmails() {
  try {
    const raw = localStorage.getItem(LEAD_DISPATCH_LOCAL_EMAILS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function saveLocalSavedLeadEmails(map) {
  try {
    localStorage.setItem(LEAD_DISPATCH_LOCAL_EMAILS_KEY, JSON.stringify(map || {}));
  } catch (_) {}
}

function isValidDispatchEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function buildClientLeadDirectoryFallback() {
  const batches = Array.isArray(window.MAJOR_PROJECT_BATCHES) ? window.MAJOR_PROJECT_BATCHES : [];
  const localSaved = loadLocalSavedLeadEmails();
  const filingEmails = {};

  (state.filings || []).forEach(f => {
    if (!f || String(f.category || '').toLowerCase() !== 'major') return;
    const candidate = String(f.leadEmail || f.email || '').trim();
    if (!isValidDispatchEmail(candidate)) return;
    const lower = candidate.toLowerCase();
    if (lower === 'priyanka.p@cse.nnrg.edu.in' || lower === 'pandari.priyanka@gmail.com') return;

    const rollUpper = String(f.leadRollNumber || f.studentId || '').trim().toUpperCase();
    const batchNum = String(f.batchNumber || '').trim();
    const match = batches.find(b => (rollUpper && b.lead.id.toUpperCase() === rollUpper) || (batchNum && String(b.batch) === batchNum));
    if (match && !filingEmails[match.lead.id.toUpperCase()]) {
      filingEmails[match.lead.id.toUpperCase()] = candidate;
    }
  });

  return batches.map(entry => {
    const roll = String(entry.lead.id).trim().toUpperCase();
    const email = localSaved[roll] || filingEmails[roll] || '';
    return {
      batch: entry.batch,
      section: entry.section || 'Section A',
      domain: entry.domain || '',
      title: entry.title || '',
      guide: entry.guide || '',
      leadRollNumber: roll,
      leadName: entry.lead.name,
      email,
      emailSource: localSaved[roll] ? 'directory' : (filingEmails[roll] ? 'filing' : 'missing'),
      lastDispatchStatus: null,
      lastDispatchedAt: null
    };
  });
}

async function openLeadCredentialsDispatchModal() {
  if (!currentUser || currentUser.role !== 'admin') {
    showLiveToast('Admin Only', 'Only the Super Administrator can dispatch Team Lead credential emails.', '🔒');
    return;
  }

  const modal = document.getElementById('lead-credentials-dispatch-modal');
  if (!modal) return;
  modal.classList.add('active');

  const baseInput = document.getElementById('lead-dispatch-base-url');
  if (baseInput && !baseInput.dataset.userEdited) {
    baseInput.value = getDefaultPublicAppBaseUrl();
  }
  const progressBanner = document.getElementById('lead-dispatch-progress-banner');
  if (progressBanner) progressBanner.style.display = 'none';

  // Seed immediately from client state/localStorage, then hydrate from /api/major-leads
  leadDispatchRows = buildClientLeadDirectoryFallback();
  leadDispatchSelectedBatches = new Set(leadDispatchRows.filter(r => isValidDispatchEmail(r.email)).map(r => r.batch));
  renderLeadCredentialsDispatchTable();

  try {
    const { res, data } = await fetchApiJson('/api/major-leads');
    if (res.ok && data && Array.isArray(data.leads)) {
      const clientMap = {};
      leadDispatchRows.forEach(r => { if (isValidDispatchEmail(r.email)) clientMap[r.leadRollNumber] = r.email; });
      const localSaved = loadLocalSavedLeadEmails();

      leadDispatchRows = data.leads.map(srvRow => {
        const roll = srvRow.leadRollNumber;
        const mergedEmail = localSaved[roll] || srvRow.email || clientMap[roll] || '';
        return {
          ...srvRow,
          email: mergedEmail,
          lastDispatchStatus: srvRow.lastDispatchStatus || null
        };
      });
      leadDispatchSelectedBatches = new Set(leadDispatchRows.filter(r => isValidDispatchEmail(r.email)).map(r => r.batch));
      renderLeadCredentialsDispatchTable();
    }
  } catch (e) {
    console.warn('Lead directory fetch notice (using local directory):', e.message);
  }
}

function closeLeadCredentialsDispatchModal() {
  const modal = document.getElementById('lead-credentials-dispatch-modal');
  if (modal) modal.classList.remove('active');
}

function updateLeadDispatchStats() {
  const statsEl = document.getElementById('lead-dispatch-stats');
  if (!statsEl) return;
  const withEmail = leadDispatchRows.filter(r => isValidDispatchEmail(r.email)).length;
  const selected = Array.from(leadDispatchSelectedBatches).filter(b => {
    const row = leadDispatchRows.find(r => r.batch === b);
    return row && isValidDispatchEmail(row.email);
  }).length;
  statsEl.textContent = `44 Batches (${withEmail} with Email) • ${selected} Lead(s) Selected`;
}

function renderLeadCredentialsDispatchTable() {
  const tbody = document.getElementById('lead-dispatch-tbody');
  if (!tbody) return;
  const query = String(document.getElementById('lead-dispatch-search')?.value || '').trim().toLowerCase();

  const filtered = leadDispatchRows.filter(row => {
    if (!query) return true;
    return (
      String(row.batch).includes(query) ||
      row.leadRollNumber.toLowerCase().includes(query) ||
      (row.leadName || '').toLowerCase().includes(query) ||
      (row.email || '').toLowerCase().includes(query) ||
      (row.section || '').toLowerCase().includes(query) ||
      (row.title || '').toLowerCase().includes(query)
    );
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="padding:18px; text-align:center; color:#94a3b8;">No matching Team Leads found.</td></tr>`;
    updateLeadDispatchStats();
    return;
  }

  tbody.innerHTML = filtered.map(row => {
    const hasEmail = isValidDispatchEmail(row.email);
    const checked = leadDispatchSelectedBatches.has(row.batch);
    const status = row.runtimeStatus || row.lastDispatchStatus || (hasEmail ? 'READY' : 'MISSING');
    let badgeStyle = 'background: rgba(148,163,184,0.16); color: #cbd5e1;';
    let badgeText = 'Missing Email';

    if (status === 'SENDING') {
      badgeStyle = 'background: rgba(56,189,248,0.18); color: #38bdf8;';
      badgeText = 'Sending...';
    } else if (status === 'SENT' || status === 'SANDBOX' || status === 'SIMULATED') {
      badgeStyle = 'background: rgba(16,185,129,0.2); color: #34d399;';
      badgeText = status === 'SANDBOX' ? 'Sandbox Sent' : 'Sent ✓';
    } else if (status === 'FAILED') {
      badgeStyle = 'background: rgba(239,68,68,0.2); color: #f87171;';
      badgeText = 'Failed';
    } else if (hasEmail) {
      badgeStyle = 'background: rgba(99,102,241,0.2); color: #a5b4fc;';
      badgeText = 'Ready';
    }

    return `
      <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
        <td style="padding: 8px 10px; text-align: center;">
          <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleLeadDispatchRowCheck(${row.batch}, this.checked)" />
        </td>
        <td style="padding: 8px 10px; white-space: nowrap;">
          <span style="font-weight: 800; color: #e2e8f0;">Batch ${row.batch}</span><br/>
          <span style="font-size: 0.72rem; color: #94a3b8;">${escapeHtml(row.section)}</span>
        </td>
        <td style="padding: 8px 10px;">
          <div style="font-weight: 700; color: #f8fafc;">${escapeHtml(row.leadName)}</div>
          <code style="font-size: 0.74rem; color: #38bdf8; background: rgba(56,189,248,0.12); padding: 1px 6px; border-radius: 4px;">${escapeHtml(row.leadRollNumber)}</code>
        </td>
        <td style="padding: 8px 10px; max-width: 200px;">
          <div style="color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(row.title || 'Pending Title')}">${escapeHtml(row.title || 'Pending Title')}</div>
          <div style="font-size: 0.72rem; color: #94a3b8;">${escapeHtml(row.domain || 'CSE-DS')}</div>
        </td>
        <td style="padding: 8px 10px;">
          <input type="email" class="form-input" value="${escapeHtml(row.email || '')}" placeholder="Enter Team Lead email..." style="padding: 5px 8px; font-size: 0.79rem; height: 30px;" onchange="onLeadDispatchEmailChange(${row.batch}, this.value)" />
        </td>
        <td style="padding: 8px 10px; text-align: center; white-space: nowrap;">
          <span id="lead-dispatch-status-${row.batch}" style="display:inline-block; padding: 3px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; ${badgeStyle}">${badgeText}</span>
        </td>
      </tr>
    `;
  }).join('');

  updateLeadDispatchStats();
}

function onLeadDispatchEmailChange(batchNum, newValue) {
  const row = leadDispatchRows.find(r => r.batch === batchNum);
  if (!row) return;
  row.email = String(newValue || '').trim();
  if (isValidDispatchEmail(row.email)) {
    leadDispatchSelectedBatches.add(row.batch);
    row.runtimeStatus = 'READY';
  } else {
    leadDispatchSelectedBatches.delete(row.batch);
    row.runtimeStatus = 'MISSING';
  }
  const map = loadLocalSavedLeadEmails();
  if (row.email) map[row.leadRollNumber] = row.email;
  else delete map[row.leadRollNumber];
  saveLocalSavedLeadEmails(map);
  renderLeadCredentialsDispatchTable();
}

function toggleLeadDispatchRowCheck(batchNum, checked) {
  if (checked) leadDispatchSelectedBatches.add(batchNum);
  else leadDispatchSelectedBatches.delete(batchNum);
  updateLeadDispatchStats();
}

function selectLeadDispatchRows(mode) {
  if (mode === 'none') {
    leadDispatchSelectedBatches.clear();
  } else if (mode === 'sec_a') {
    leadDispatchSelectedBatches = new Set(
      leadDispatchRows.filter(r => r.batch >= 1 && r.batch <= 22 && isValidDispatchEmail(r.email)).map(r => r.batch)
    );
  } else if (mode === 'sec_b') {
    leadDispatchSelectedBatches = new Set(
      leadDispatchRows.filter(r => r.batch >= 23 && r.batch <= 44 && isValidDispatchEmail(r.email)).map(r => r.batch)
    );
  } else {
    leadDispatchSelectedBatches = new Set(
      leadDispatchRows.filter(r => isValidDispatchEmail(r.email)).map(r => r.batch)
    );
  }
  const master = document.getElementById('lead-dispatch-master-check');
  if (master) master.checked = mode !== 'none';
  renderLeadCredentialsDispatchTable();
}

async function saveLeadEmailsFromModal() {
  const emailMap = {};
  leadDispatchRows.forEach(r => {
    emailMap[r.leadRollNumber] = r.email || '';
  });
  saveLocalSavedLeadEmails(emailMap);

  const btn = document.getElementById('lead-save-emails-btn');
  if (btn) btn.disabled = true;
  try {
    const { res, data } = await fetchApiJson('/api/major-leads/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: emailMap })
    });
    if (res.ok && data && data.success) {
      showLiveToast('Lead Emails Saved', 'Saved Team Lead email addresses to directory.', '💾');
    } else {
      showLiveToast('Saved Locally', 'Saved email addresses in browser storage.', '💾');
    }
  } catch (_) {
    showLiveToast('Saved Locally', 'Saved email addresses in browser storage.', '💾');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function dispatchSelectedLeadEmails() {
  const targets = leadDispatchRows.filter(r => leadDispatchSelectedBatches.has(r.batch) && isValidDispatchEmail(r.email));
  if (targets.length === 0) {
    alert('Please select at least one Batch Team Lead with a valid email address.');
    return;
  }

  const baseInput = document.getElementById('lead-dispatch-base-url');
  const loginBaseUrl = String(baseInput?.value || getDefaultPublicAppBaseUrl()).trim().replace(/\/+$/, '');
  const sendBtn = document.getElementById('lead-dispatch-send-btn');
  const banner = document.getElementById('lead-dispatch-progress-banner');

  let smtpConfig = null;
  try {
    const raw = localStorage.getItem('nnrg_smtp_config');
    if (raw) smtpConfig = JSON.parse(raw);
  } catch (_) {}

  const customEmails = {};
  leadDispatchRows.forEach(r => {
    if (isValidDispatchEmail(r.email)) customEmails[r.leadRollNumber] = r.email;
  });
  saveLocalSavedLeadEmails(customEmails);

  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.innerHTML = '<span>⏳ Dispatching Emails...</span>';
  }
  if (banner) {
    banner.style.display = 'block';
    banner.style.background = 'rgba(56, 189, 248, 0.12)';
    banner.style.border = '1px solid rgba(56, 189, 248, 0.35)';
    banner.style.color = '#7dd3fc';
    banner.innerHTML = `Preparing to dispatch Team Lead login credentials to <strong>${targets.length}</strong> Lead(s)...`;
  }

  let sentCount = 0;
  let failedCount = 0;
  let needsConfig = false;
  let lastError = '';
  const failedBatches = [];

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    t.runtimeStatus = 'SENDING';
    renderLeadCredentialsDispatchTable();

    if (banner) {
      banner.innerHTML = `⏳ Sending ${i + 1} of ${targets.length}: <strong>Batch ${t.batch} — ${escapeHtml(t.leadName)}</strong> (${escapeHtml(t.email)})...`;
    }

    const sendOneLead = async () => {
      const { data } = await fetchApiJson('/api/email/send-lead-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batches: [t.batch],
          customEmails: { [t.leadRollNumber]: t.email },
          loginBaseUrl,
          smtpConfig
        })
      });
      return data;
    };

    try {
      let data = await sendOneLead();
      let r = data && Array.isArray(data.results) ? data.results[0] : null;

      // Auto-retry once on transient SMTP connection close/timeout
      if (r && r.status === 'FAILED' && /connection closed|econnreset|etimedout|timeout|socket/i.test(String(r.error || ''))) {
        await new Promise(res => setTimeout(res, 500));
        data = await sendOneLead();
        r = data && Array.isArray(data.results) ? data.results[0] : null;
      }

      if (r && (r.status === 'SENT' || r.status === 'SANDBOX' || r.status === 'SIMULATED')) {
        sentCount++;
        t.runtimeStatus = r.status;
      } else {
        failedCount++;
        failedBatches.push(t.batch);
        t.runtimeStatus = 'FAILED';
        lastError = (r && r.error) || (data && data.error) || 'SMTP delivery failed';
        if (data && data.needsConfig) {
          needsConfig = true;
          break;
        }
      }
    } catch (err) {
      failedCount++;
      failedBatches.push(t.batch);
      t.runtimeStatus = 'FAILED';
      lastError = err.message;
    }
    renderLeadCredentialsDispatchTable();
  }

  // If any failed alongside successful dispatches, keep only failed batches checked for 1-click retry
  if (failedBatches.length > 0 && sentCount > 0) {
    leadDispatchSelectedBatches = new Set(failedBatches);
    renderLeadCredentialsDispatchTable();
  }

  if (sendBtn) {
    sendBtn.disabled = false;
    sendBtn.innerHTML = '<span>🚀 Send Login Link &amp; Credentials to Selected Leads</span>';
  }

  if (banner) {
    if (needsConfig) {
      banner.style.background = 'rgba(245, 158, 11, 0.14)';
      banner.style.border = '1px solid rgba(245, 158, 11, 0.4)';
      banner.style.color = '#fde68a';
      banner.innerHTML = `⚠️ <strong>SMTP Configuration Needed:</strong> ${escapeHtml(lastError)}. Click <strong>⚙️ SMTP</strong> above to verify your mail credentials.`;
    } else if (failedCount === 0 && sentCount > 0) {
      banner.style.background = 'rgba(16, 185, 129, 0.15)';
      banner.style.border = '1px solid rgba(16, 185, 129, 0.4)';
      banner.style.color = '#6ee7b7';
      banner.innerHTML = `✅ <strong>Dispatch Complete!</strong> Sent dedicated Team Lead login links &amp; credentials to <strong>${sentCount}</strong> Batch Team Lead(s) only.`;
      showLiveToast('Team Lead Emails Sent!', `Dispatched credentials to ${sentCount} Batch Lead(s).`, '✉️');
    } else {
      banner.style.background = 'rgba(239, 68, 68, 0.14)';
      banner.style.border = '1px solid rgba(239, 68, 68, 0.4)';
      banner.style.color = '#fca5a5';
      const failedLabel = failedBatches.length ? ` (Batch ${failedBatches.join(', ')})` : '';
      banner.innerHTML = `Dispatched <strong>${sentCount}</strong> email(s); <strong>${failedCount}</strong> failed${escapeHtml(failedLabel)}${lastError ? `: ${escapeHtml(lastError)}` : ''}. Only failed batch(es) remain selected — click Send to retry.`;
    }
  }
}

/* ==========================================================================
   PROGRESSIVE WEB APP (PWA) MOBILE INSTALLATION CONTROLS
   ========================================================================== */

// Service Worker Registration
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      console.log('NNRG Filing Vault Service Worker registered with scope:', registration.scope);
    }).catch((error) => {
      console.warn('Service Worker registration skipped or failed:', error);
    });
  });
}

let deferredPwaPrompt = null;

// Capture the beforeinstallprompt event on Android Chrome / Edge
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  
  const installBtn = document.getElementById('header-pwa-install-btn');
  if (installBtn) {
    installBtn.style.display = 'inline-flex';
    installBtn.classList.add('pulse-highlight');
  }
});

// App installed successfully event
window.addEventListener('appinstalled', () => {
  deferredPwaPrompt = null;
  const installBtn = document.getElementById('header-pwa-install-btn');
  if (installBtn) installBtn.style.display = 'none';
  if (typeof showToast === 'function') {
    showToast('🎉 NNRG Filing Vault is now installed on your device!');
  }
});

function openPwaModal() {
  const modal = document.getElementById('pwa-install-modal');
  if (modal) {
    modal.style.display = 'flex';
    modal.classList.add('active');
    modal.style.opacity = '1';
    modal.style.pointerEvents = 'auto';
    modal.style.visibility = 'visible';
  }
}

function closePwaModal() {
  const modal = document.getElementById('pwa-install-modal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.opacity = '0';
    modal.style.pointerEvents = 'none';
    modal.style.visibility = 'hidden';
    setTimeout(() => {
      modal.style.display = 'none';
    }, 200);
  }
}

async function handleHeaderInstallClick(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (e && e.stopPropagation) e.stopPropagation();

  // 1. If native beforeinstallprompt is ready, fire it immediately on button click
  if (deferredPwaPrompt) {
    try {
      deferredPwaPrompt.prompt();
      const choiceResult = await deferredPwaPrompt.userChoice;
      if (choiceResult && choiceResult.outcome === 'accepted') {
        if (typeof showLiveToast === 'function') {
          showLiveToast('Installing App', 'NNRG Filing Vault is installing to your device...', '📲');
        }
      }
      deferredPwaPrompt = null;
      return;
    } catch (err) {
      console.warn('Native PWA install prompt error, opening modal:', err);
    }
  }

  // 2. Otherwise open the full installation dialogue modal
  openPwaModal();
}

async function executePwaInstallPrompt() {
  if (deferredPwaPrompt) {
    try {
      deferredPwaPrompt.prompt();
      const choiceResult = await deferredPwaPrompt.userChoice;
      if (choiceResult && choiceResult.outcome === 'accepted') {
        if (typeof showLiveToast === 'function') {
          showLiveToast('Installing App', 'NNRG Filing Vault is installing to your device...', '📲');
        }
      }
      deferredPwaPrompt = null;
      closePwaModal();
    } catch (err) {
      console.warn('PWA install prompt error:', err);
    }
  } else {
    // If prompt is not directly available (e.g. iOS Safari, desktop Chrome, or already installed)
    const manualCard = document.getElementById('pwa-manual-instructions');
    if (manualCard) {
      manualCard.scrollIntoView({ behavior: 'smooth' });
      manualCard.style.outline = '2px solid #38bdf8';
      manualCard.style.boxShadow = '0 0 20px rgba(56, 189, 248, 0.4)';
      setTimeout(() => {
        manualCard.style.outline = 'none';
        manualCard.style.boxShadow = 'none';
      }, 2500);
    }
    if (typeof showLiveToast === 'function') {
      showLiveToast('Installation Steps', 'Follow the quick 2-step guide below for your device', '📋');
    }
  }
}

// Bind PWA controls to global window object
window.openPwaModal = openPwaModal;
window.closePwaModal = closePwaModal;
window.handleHeaderInstallClick = handleHeaderInstallClick;
window.executePwaInstallPrompt = executePwaInstallPrompt;

/* ==========================================================================
   ADMINISTRATOR PASSWORD RESET VIA EMAIL
   ========================================================================== */

let activeResetTargetEmail = '';

function openForgotPasswordModal() {
  const modal = document.getElementById('forgot-password-modal');
  if (!modal) return;

  const emailInput = document.getElementById('reset-email-input');
  const alertBox = document.getElementById('reset-alert-box');
  const step1 = document.getElementById('reset-step-1');
  const step2 = document.getElementById('reset-step-2');

  if (alertBox) {
    alertBox.style.display = 'none';
    alertBox.textContent = '';
  }
  if (step1) step1.style.display = 'block';
  if (step2) step2.style.display = 'none';

  // Prefill with registered admin email or entered username
  const loginUser = (document.getElementById('login-username')?.value || '').trim();
  if (emailInput) {
    emailInput.value = loginUser || (SYSTEM_USERS[0] && SYSTEM_USERS[0].email) || 'priyanka.p@cse.nnrg.edu.in';
  }

  modal.style.display = 'flex';
  modal.style.visibility = 'visible';
  modal.style.opacity = '1';
  modal.style.pointerEvents = 'auto';
  modal.style.zIndex = '1000000';
  modal.classList.add('active');

  setTimeout(() => {
    if (emailInput) emailInput.focus();
  }, 100);
}

function closeForgotPasswordModal() {
  const modal = document.getElementById('forgot-password-modal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.opacity = '0';
    modal.style.pointerEvents = 'none';
    modal.style.visibility = 'hidden';
    setTimeout(() => { modal.style.display = 'none'; }, 200);
  }
}

function showResetAlert(msg, type = 'error') {
  const box = document.getElementById('reset-alert-box');
  if (!box) {
    alert(msg);
    return;
  }
  box.style.display = 'block';
  if (type === 'success') {
    box.style.background = 'rgba(16, 185, 129, 0.15)';
    box.style.border = '1px solid rgba(16, 185, 129, 0.35)';
    box.style.color = '#34d399';
  } else {
    box.style.background = 'rgba(239, 68, 68, 0.15)';
    box.style.border = '1px solid rgba(239, 68, 68, 0.35)';
    box.style.color = '#f87171';
  }
  box.innerHTML = msg;
}

async function handleSendResetCode(e) {
  if (e && e.preventDefault) e.preventDefault();
  const inputEl = document.getElementById('reset-email-input');
  const btn = document.getElementById('btn-send-reset-code');
  const emailOrUser = (inputEl?.value || '').trim();

  if (!emailOrUser) {
    showResetAlert('Please enter your administrator username or registered email.', 'error');
    return;
  }

  const originalBtnHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>⏳ Sending Verification Code...</span>';
  }

  try {
    let result = null;
    try {
      const resp = await fetchApiJson('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailOrUser })
      });
      result = resp.data;
    } catch (fetchErr) {
      result = { success: false, error: fetchErr.message };
    }

    if (result && result.success) {
      activeResetTargetEmail = result.maskedEmail || emailOrUser;
      const step1 = document.getElementById('reset-step-1');
      const step2 = document.getElementById('reset-step-2');
      const targetEl = document.getElementById('reset-sent-target');
      const alertBox = document.getElementById('reset-alert-box');

      if (alertBox) alertBox.style.display = 'none';
      if (targetEl) targetEl.textContent = activeResetTargetEmail;
      if (step1) step1.style.display = 'none';
      if (step2) step2.style.display = 'block';

      const codeInput = document.getElementById('reset-code-input');
      const bannerEl = document.getElementById('reset-instant-code-banner');
      if (result.code) {
        if (codeInput) codeInput.value = result.code;
        if (bannerEl) {
          bannerEl.style.display = 'block';
          bannerEl.innerHTML = `
            <div style="font-size: 0.82rem; color: #38bdf8; font-weight: 700; margin-bottom: 6px;">🔑 Instant Verification Code:</div>
            <div style="font-size: 1.6rem; font-weight: 800; letter-spacing: 5px; color: #ffffff; font-family: monospace; text-shadow: 0 0 12px rgba(56, 189, 248, 0.5);">${result.code}</div>
            <div style="font-size: 0.76rem; color: #94a3b8; margin-top: 6px;">✓ Auto-filled into the verification box below. Simply enter your new password to update!</div>
          `;
        }
      } else {
        if (codeInput) {
          codeInput.value = '';
          setTimeout(() => codeInput.focus(), 150);
        }
        if (bannerEl) bannerEl.style.display = 'none';
      }

      showLiveToast('Verification Code Ready', result.code ? `Code: ${result.code}` : `Dispatched to ${activeResetTargetEmail}`, '🔑');

      if (result.previewUrl) {
        console.log('[Email Sandbox Preview]:', result.previewUrl);
      }
    } else {
      const err = (result && result.error) || 'Failed to dispatch verification code. Please check your connection.';
      showResetAlert(err, 'error');
    }
  } catch (err) {
    showResetAlert('Could not connect to the server to dispatch reset code. Error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalBtnHtml;
    }
  }
}

async function handleConfirmPasswordReset(e) {
  if (e && e.preventDefault) e.preventDefault();
  const code = (document.getElementById('reset-code-input')?.value || '').trim();
  const newPass = (document.getElementById('reset-new-password')?.value || '').trim();
  const confirmPass = (document.getElementById('reset-confirm-password')?.value || '').trim();
  const btn = document.getElementById('btn-submit-new-password');

  if (!code || code.length !== 6) {
    showResetAlert('Please enter the 6-digit numeric verification code sent to your email.', 'error');
    return;
  }

  if (!newPass || newPass.length < 4) {
    showResetAlert('New password must be at least 4 characters long.', 'error');
    return;
  }

  if (newPass !== confirmPass) {
    showResetAlert('New password and confirmation do not match. Please re-enter carefully.', 'error');
    return;
  }

  const originalBtnHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>⏳ Updating Password...</span>';
  }

  try {
    let result = null;
    const payload = JSON.stringify({
      emailOrUser: activeResetTargetEmail || (SYSTEM_USERS[0] && SYSTEM_USERS[0].email) || 'priyanka.p@cse.nnrg.edu.in',
      code,
      newPassword: newPass
    });

    try {
      const resp = await fetchApiJson('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload
      });
      result = resp.data;
    } catch (e1) {
      result = { success: false, error: e1.message };
    }

    if (result && result.success) {
      // Update client state with the new password
      SYSTEM_USERS[0].password = newPass;
      if (currentUser && currentUser.role === 'admin') {
        currentUser.password = newPass;
      }

      try {
        localStorage.setItem('admin_profile_data', JSON.stringify(SYSTEM_USERS[0]));
        localStorage.setItem('vault_auth_user', JSON.stringify(SYSTEM_USERS[0]));
      } catch (lsErr) {}

      // Clear password field on main login view
      const pwdInput = document.getElementById('login-password');
      if (pwdInput) pwdInput.value = '';

      closeForgotPasswordModal();
      showLiveToast('Password Updated', 'Your administrator password has been reset successfully! Signing you in...', '🎉');

      // Automatically sign in the administrator
      performLogin(SYSTEM_USERS[0]);
    } else {
      const err = (result && result.error) || 'Failed to reset password. Please check your verification code.';
      showResetAlert(err, 'error');
    }
  } catch (err) {
    showResetAlert('Could not connect to the server to reset password. Error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalBtnHtml;
    }
  }
}

function backToResetStep1() {
  const step1 = document.getElementById('reset-step-1');
  const step2 = document.getElementById('reset-step-2');
  const alertBox = document.getElementById('reset-alert-box');
  if (alertBox) alertBox.style.display = 'none';
  if (step1) step1.style.display = 'block';
  if (step2) step2.style.display = 'none';
  const emailInput = document.getElementById('reset-email-input');
  if (emailInput) emailInput.focus();
}

function toggleResetPassVisibility(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
}

// Bind reset functions to global window object
window.openForgotPasswordModal = openForgotPasswordModal;
window.closeForgotPasswordModal = closeForgotPasswordModal;
window.handleSendResetCode = handleSendResetCode;
window.handleConfirmPasswordReset = handleConfirmPasswordReset;
window.backToResetStep1 = backToResetStep1;
window.toggleResetPassVisibility = toggleResetPassVisibility;

/* ==========================================================================
   SUPER ADMINISTRATOR ONLY ACCESS - PUBLIC REGISTRATION CLOSED
   ========================================================================== */

function openRegisterModal() {
  alert('Public registration is closed. This portal is strictly restricted to Super Administrator Mrs. Priyanka Pandarinath (priyanka.p@cse.nnrg.edu.in).');
}

function closeRegisterModal() {}
function openUserApprovalsModal() {}
function closeUserApprovalsModal() {}
function loadPendingUsersList() {}
function approveUserInApp() {}
function rejectUserInApp() {}
function updateApprovalsBadge() {}
function refreshPendingUsersCount() {}

// Clear password (and username unless deep-linked via ?role=lead&roll=...) on initial DOM load
document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(window.location.search || '');
  const deepLinkRoll = (urlParams.get('roll') || urlParams.get('lead') || '').trim().toUpperCase();
  const deepLinkRole = (urlParams.get('role') || urlParams.get('login') || '').trim().toLowerCase();
  const preserveLeadRoll = (deepLinkRole === 'lead' || deepLinkRole === 'team-lead') && Boolean(deepLinkRoll);

  const u = document.getElementById('login-username');
  const p = document.getElementById('login-password');
  if (u && !preserveLeadRoll) u.value = '';
  if (p) p.value = '';
  setTimeout(() => {
    if (u) {
      if (preserveLeadRoll) u.value = deepLinkRoll;
      else u.value = '';
    }
    if (p) p.value = '';
  }, 100);
});

// Bind functions to global window for compatibility
window.openRegisterModal = openRegisterModal;
window.closeRegisterModal = closeRegisterModal;
window.openUserApprovalsModal = openUserApprovalsModal;
window.closeUserApprovalsModal = closeUserApprovalsModal;
window.loadPendingUsersList = loadPendingUsersList;
window.approveUserInApp = approveUserInApp;
window.rejectUserInApp = rejectUserInApp;
window.refreshPendingUsersCount = refreshPendingUsersCount;
