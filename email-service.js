// ==============================================================================
// NNRG CSE-DATA SCIENCE FILING SYSTEM — AUTOMATED EMAIL DISPATCH SERVICE
// ==============================================================================
// Sends official submission confirmation receipts to students and faculty
// upon form completion. Supports direct SMTP (Gmail, Outlook, College Server)
// and sandbox testing with automated dispatch logging.

const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

function resolveEmailFile(rel) {
  const local = path.join(__dirname, rel);
  if (fs.existsSync(local)) return local;
  const cwdPath = path.join(process.cwd(), rel);
  if (fs.existsSync(cwdPath)) return cwdPath;
  return local;
}
const CONFIG_FILE = resolveEmailFile(path.join('data', 'smtp_config.json'));
const DISPATCHES_FILE = resolveEmailFile(path.join('data', 'email_dispatches.json'));

// Default initial configuration
const DEFAULT_CONFIG = {
  enabled: true,
  provider: 'custom', // 'gmail', 'outlook', 'custom', 'ethereal'
  host: process.env.SMTP_HOST || '',
  port: parseInt(process.env.SMTP_PORT || '587', 10),
  secure: process.env.SMTP_SECURE === 'true',
  user: process.env.SMTP_USER || 'priyanka.p@cse.nnrg.edu.in',
  pass: process.env.SMTP_PASS || '',
  from: process.env.SMTP_FROM || '"Mrs. Priyanka Pandarinath" <priyanka.p@cse.nnrg.edu.in>',
  replyTo: process.env.SMTP_REPLY_TO || 'priyanka.p@cse.nnrg.edu.in',
  copyAdmin: false,
  adminEmail: 'priyanka.p@cse.nnrg.edu.in'
};

let inMemoryConfig = null;

function mergeConfigs(base, override) {
  const merged = { ...base };
  if (!override || typeof override !== 'object') return merged;
  for (const [key, val] of Object.entries(override)) {
    if (val === undefined || val === null) continue;
    // Preserve configured env/default values when stored config has an empty string
    if (val === '' && merged[key]) continue;
    merged[key] = val;
  }
  return merged;
}

// Load or initialize SMTP configuration
function loadConfig() {
  if (inMemoryConfig) {
    return mergeConfigs(DEFAULT_CONFIG, inMemoryConfig);
  }
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return mergeConfigs(DEFAULT_CONFIG, parsed);
    }
  } catch (e) {
    console.warn('[EMAIL SERVICE] Warning reading smtp_config.json:', e.message);
  }
  return { ...DEFAULT_CONFIG };
}

// Save updated SMTP configuration
function saveConfig(newConfig) {
  const current = loadConfig();
  const cleanIncoming = { ...(newConfig || {}) };
  if (cleanIncoming.pass === '••••••••' || cleanIncoming.pass === '') {
    cleanIncoming.pass = current.pass;
  }
  const updated = { ...current, ...cleanIncoming };
  inMemoryConfig = updated;
  cachedTransporter = null;
  cachedTransporterKey = '';
  try {
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(updated, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[EMAIL SERVICE] Storage write warning (persisting in memory):', e.message);
  }
  return updated;
}

// Merge per-request override config with persisted config without clobbering saved credentials
function mergeOverrideConfig(baseConfig, overrideConfig) {
  if (!overrideConfig || typeof overrideConfig !== 'object') return baseConfig;
  const clean = { ...overrideConfig };
  if (!clean.pass || clean.pass === '••••••••') {
    clean.pass = baseConfig.pass;
  }
  if (!clean.host && baseConfig.host && clean.provider === baseConfig.provider) {
    clean.host = baseConfig.host;
  }
  return mergeConfigs(baseConfig, clean);
}

// Resolve normalized provider/host/port/TLS settings
function resolveSmtpSettings(config) {
  const provider = String(config.provider || 'custom').toLowerCase();
  const defaultsByProvider = {
    hostinger: { host: 'smtp.hostinger.com', port: 465 },
    gmail: { host: 'smtp.gmail.com', port: 587 },
    outlook: { host: 'smtp.office365.com', port: 587 }
  };
  const preset = defaultsByProvider[provider] || {};
  const host = String(config.host || preset.host || '').trim();
  const port = parseInt(config.port || preset.port || '587', 10) || 587;
  // Port 465 requires implicit TLS (secure: true); ports 587/25 use STARTTLS (secure: false)
  const secure = port === 465 ? true : (port === 587 || port === 25 ? false : Boolean(config.secure));
  return { provider, host, port, secure };
}

// Helper: Extract valid email address from filing object or comments block
function extractEmailFromFiling(filing) {
  if (!filing) return null;
  if (filing.email && typeof filing.email === 'string' && filing.email.includes('@')) {
    return filing.email.trim();
  }
  if (filing.studentEmail && typeof filing.studentEmail === 'string' && filing.studentEmail.includes('@')) {
    return filing.studentEmail.trim();
  }
  if (filing.facultyEmail && typeof filing.facultyEmail === 'string' && filing.facultyEmail.includes('@')) {
    return filing.facultyEmail.trim();
  }
  if (filing.comments && typeof filing.comments === 'string') {
    const match = filing.comments.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (match) return match[0].trim();
  }
  return null;
}

// Helper: Check if configuration has a real user-supplied SMTP password
function hasValidSmtpPassword(cfg) {
  if (!cfg || !cfg.pass) return false;
  const p = String(cfg.pass).trim();
  return p !== '' && p !== 'secret123' && p !== '••••••••' && p !== 'password';
}

let cachedTransporter = null;
let cachedTransporterKey = '';

async function createSandboxTransporter() {
  try {
    const testPromise = nodemailer.createTestAccount();
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Ethereal test account creation timeout')), 5000));
    const testAccount = await Promise.race([testPromise, timeoutPromise]);

    return {
      transporter: nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass
        }
      }),
      isSandbox: true
    };
  } catch (e) {
    return {
      transporter: {
        sendMail: async () => ({
          messageId: `SIM-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          response: '250 Message simulated and recorded in local dispatch log',
          simulated: true
        })
      },
      isSandbox: true
    };
  }
}

// Build or reuse Nodemailer transporter for a given config
async function buildTransporter(config, { allowSandboxFallback = false, forceFresh = false } = {}) {
  const { provider, host, port, secure } = resolveSmtpSettings(config);
  const hasRealPass = hasValidSmtpPassword(config);

  if (provider === 'ethereal') {
    return await createSandboxTransporter();
  }

  if (host && config.user && hasRealPass) {
    const currentKey = `${provider}:${host}:${port}:${config.user}:${config.pass}:${secure}`;
    if (!forceFresh && cachedTransporter && cachedTransporterKey === currentKey) {
      return { transporter: cachedTransporter, isSandbox: false, resolved: { provider, host, port, secure } };
    }
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: {
        user: config.user,
        pass: config.pass
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      tls: {
        rejectUnauthorized: false
      }
    });
    cachedTransporter = transporter;
    cachedTransporterKey = currentKey;
    return { transporter, isSandbox: false, resolved: { provider, host, port, secure } };
  }

  if (allowSandboxFallback) {
    return await createSandboxTransporter();
  }

  const reason = !host
    ? 'SMTP host server is not configured.'
    : !config.user
      ? 'SMTP username/email is not configured.'
      : 'SMTP password is not configured. Open Email Settings and enter your Hostinger Webmail password or Gmail 16-character App Password (or choose Sandbox Simulator for zero-config testing).';

  return { transporter: null, isSandbox: false, needsConfig: true, error: reason, resolved: { provider, host, port, secure } };
}

// Get or build Nodemailer transporter (used by auth/admin mail flows)
async function getTransporter() {
  const config = loadConfig();
  const res = await buildTransporter(config, { allowSandboxFallback: true });
  return res.transporter;
}

// Log dispatched email to data/email_dispatches.json
function logDispatch(entry) {
  try {
    const dir = path.dirname(DISPATCHES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    let logs = [];
    if (fs.existsSync(DISPATCHES_FILE)) {
      const raw = fs.readFileSync(DISPATCHES_FILE, 'utf-8');
      logs = JSON.parse(raw);
    }
    logs.unshift({
      id: `DISP-${Date.now().toString(36).toUpperCase()}`,
      timestamp: new Date().toISOString(),
      ...entry
    });
    // Keep last 100 dispatches
    if (logs.length > 100) logs = logs.slice(0, 100);
    fs.writeFileSync(DISPATCHES_FILE, JSON.stringify(logs, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[EMAIL SERVICE] Could not write dispatch log:', e.message);
  }
}

// Human-friendly category names
function getCategoryDisplayName(cat) {
  const map = {
    'fdp': 'Faculty Development Programme (FDP) Feedback',
    'workshop': 'Technical Workshop Feedback',
    'guest-lecture': 'Guest Lecture & Seminar Feedback',
    'iv': 'Industrial Visit Feedback',
    'hackathon': 'Hackathon Participation & Feedback',
    'internship': 'Student Internship Feedback',
    'feedback': 'Faculty & Course Feedback',
    'mini': 'Mini Project Academic Filing',
    'major': 'Major Project Academic Filing',
    'alumni': 'Alumni Feedback',
    'employer': 'Employer Feedback',
    'facilities': 'Facilities Feedback',
    'admin': 'Administration Feedback',
    'exit': "Graduate's Exit Survey",
    'parents': 'Parents Feedback'
  };
  return map[cat] || (cat ? cat.toUpperCase() : 'Academic Submission');
}

// Generate responsive HTML email receipt
function generateReceiptHtml(filing, recipientEmail) {
  const catName = getCategoryDisplayName(filing.category);
  const submitterName = filing.facultyName || filing.studentName || 'Valued Submitter';
  const submitterId = filing.facultyId || filing.studentId || 'N/A';
  const roleLabel = filing.category === 'fdp' ? 'Faculty Member' : 'Student / Submitter';
  const idLabel = filing.category === 'fdp' ? 'Faculty / Employee ID' : 'Roll Number (HT No.)';
  const ay = filing.academicYear || 'AY 2026-2027';
  const dateStr = filing.date || new Date().toISOString().split('T')[0];
  const hash = filing.integrityHash || 'SHA-256 Verified';
  const safeComments = (filing.comments || 'No additional comments recorded.')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Official Filing Receipt - ${filing.id}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 20px 10px; color: #0f172a; }
    .container { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.06); }
    .header { background: linear-gradient(135deg, #1e3a8a, #2563eb); padding: 26px 28px; color: #ffffff; text-align: left; }
    .inst-tag { font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #93c5fd; font-weight: 800; }
    .dept-title { font-size: 17px; font-weight: 800; color: #ffffff; margin: 4px 0 0 0; }
    .content { padding: 28px; }
    .greeting { font-size: 16px; font-weight: 700; color: #1e293b; margin: 0 0 8px 0; }
    .intro { font-size: 13.5px; line-height: 1.6; color: #475569; margin: 0 0 20px 0; }
    .status-badge { display: inline-block; background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; padding: 4px 12px; border-radius: 20px; font-size: 11.5px; font-weight: 700; text-transform: uppercase; margin-bottom: 16px; }
    .receipt-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin-bottom: 22px; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 13px; }
    .row:last-child { border-bottom: none; }
    .label { color: #64748b; font-weight: 600; text-transform: uppercase; font-size: 11px; }
    .val { color: #0f172a; font-weight: 700; text-align: right; }
    .filing-id { color: #2563eb; font-family: monospace; font-size: 15px; font-weight: 800; }
    .section-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #2563eb; margin: 20px 0 8px 0; }
    .summary-box { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px; font-size: 12.5px; line-height: 1.6; color: #334155; white-space: pre-wrap; font-family: inherit; margin-bottom: 20px; max-height: 280px; overflow-y: auto; }
    .security-stamp { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 12px 16px; font-size: 12px; color: #166534; margin-bottom: 20px; line-height: 1.5; }
    .footer { background: #f8fafc; padding: 18px 24px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; text-align: center; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="inst-tag">Nalla Narasimha Reddy Integrated Campus</div>
      <div class="dept-title">Department of CSE-Data Science &bull; Academic Filing Vault</div>
    </div>

    <div class="content">
      <div class="greeting">Dear ${submitterName},</div>
      <p class="intro">
        Thank you for submitting your filing. A permanent copy has been cryptographically sealed with a SHA-256 fingerprint and recorded in the departmental repository. Below is your official submission receipt for your records.
      </p>

      <div class="status-badge">&check; Submission Recorded &bull; Pending Evaluation</div>

      <div class="receipt-card">
        <div class="row">
          <span class="label">Official Filing ID</span>
          <span class="val filing-id">${filing.id}</span>
        </div>
        <div class="row">
          <span class="label">Filing Category</span>
          <span class="val" style="color: #2563eb;">${catName}</span>
        </div>
        <div class="row">
          <span class="label">${roleLabel}</span>
          <span class="val">${submitterName}</span>
        </div>
        <div class="row">
          <span class="label">${idLabel}</span>
          <span class="val">${submitterId}</span>
        </div>
        <div class="row">
          <span class="label">Filing Date</span>
          <span class="val">${dateStr}</span>
        </div>
        <div class="row">
          <span class="label">Academic Year (AY)</span>
          <span class="val">${ay}</span>
        </div>
        <div class="row">
          <span class="label">Filing Title / Theme</span>
          <span class="val" style="max-width: 320px; word-break: break-word;">${filing.title || 'Academic Submission'}</span>
        </div>
        ${filing.fileName ? `
        <div class="row">
          <span class="label">Attached File</span>
          <span class="val" style="color: #0284c7;">&paperclip; ${filing.fileName}</span>
        </div>` : ''}
      </div>

      <div class="section-title">Submission Details &amp; Summary</div>
      <div class="summary-box">${safeComments}</div>

      <div class="security-stamp">
        <strong>&check; Cryptographically Sealed:</strong> This document was processed by the NNRG Secure Vault Engine. Integrity seal: <code style="font-family: monospace; font-size: 11px; background: rgba(0,0,0,0.05); padding: 2px 4px; border-radius: 3px;">${hash.substring(0, 24)}...</code>
      </div>
    </div>

    <div class="footer">
      <div><strong>Department of CSE-Data Science &bull; Academic Incharge Office</strong></div>
      <div>Nalla Narasimha Reddy Integrated Campus &bull; Hyderabad, Telangana</div>
      <div style="margin-top: 6px; font-size: 10px; color: #94a3b8;">This is an automated official filing receipt sent to ${recipientEmail}. Direct administrative inquiries to priyanka.p@cse.nnrg.edu.in.</div>
    </div>
  </div>
</body>
</html>
  `.trim();
}

// Generate clean plain-text fallback email
function generateReceiptPlainText(filing, recipientEmail) {
  const catName = getCategoryDisplayName(filing.category);
  const submitterName = filing.facultyName || filing.studentName || 'Valued Submitter';
  const submitterId = filing.facultyId || filing.studentId || 'N/A';
  const ay = filing.academicYear || 'AY 2026-2027';
  const dateStr = filing.date || new Date().toISOString().split('T')[0];

  return `
OFFICIAL ACADEMIC FILING RECEIPT
Nalla Narasimha Reddy Integrated Campus — Department of CSE-Data Science
----------------------------------------------------------------------

Dear ${submitterName},

Your filing has been successfully received and recorded in the CSE-Data Science Department Records Vault.

FILING DETAILS:
- Official Filing ID: ${filing.id}
- Category: ${catName}
- Submitter Name: ${submitterName}
- Submitter ID: ${submitterId}
- Filing Date: ${dateStr}
- Academic Year: ${ay}
- Title / Theme: ${filing.title || 'Academic Submission'}
- Attached File: ${filing.fileName || 'None'}
- Status: Recorded (Pending Evaluation)
- Integrity Seal: SHA-256 Authenticated (${(filing.integrityHash || 'VERIFIED').substring(0, 16)}...)

SUBMISSION SUMMARY:
${filing.comments || 'No additional comments recorded.'}

----------------------------------------------------------------------
This is an automated official confirmation sent to ${recipientEmail}.
Department of CSE-Data Science • NNRG Integrated Campus
  `.trim();
}

// Main API: Send filing confirmation email copy to submitter
async function sendFilingReceiptEmail(filing, overrideEmail, overrideConfig) {
  const config = mergeOverrideConfig(loadConfig(), overrideConfig);

  if (config.enabled === false) {
    console.log('[EMAIL SERVICE] Email dispatch is currently disabled in configuration.');
    return { success: false, reason: 'disabled' };
  }

  const recipientEmail = overrideEmail || extractEmailFromFiling(filing);
  if (!recipientEmail) {
    console.log(`[EMAIL SERVICE] No email address associated with filing ${filing.id}, skipping dispatch.`);
    return { success: false, reason: 'no_email' };
  }

  const catName = getCategoryDisplayName(filing.category);
  const subject = `Official Filing Copy: [${filing.id}] ${filing.title || catName} — NNRG CSE-DS`;
  const htmlContent = generateReceiptHtml(filing, recipientEmail);
  const textContent = generateReceiptPlainText(filing, recipientEmail);

  const transportRes = await buildTransporter(config, { allowSandboxFallback: false });
  if (!transportRes.transporter) {
    console.warn(`[EMAIL SERVICE] Cannot send email for ${filing.id} to ${recipientEmail}: ${transportRes.error}`);
    logDispatch({
      filingId: filing.id,
      to: recipientEmail,
      subject: subject,
      category: filing.category,
      status: 'FAILED (Not Configured)',
      error: transportRes.error
    });
    return {
      success: false,
      needsConfig: true,
      error: transportRes.error,
      recipient: recipientEmail
    };
  }

  try {
    const mailOptions = {
      from: config.from,
      to: recipientEmail,
      replyTo: config.replyTo,
      subject: subject,
      text: textContent,
      html: htmlContent
    };

    if (config.copyAdmin && config.adminEmail) {
      mailOptions.bcc = config.adminEmail;
    }

    const info = await transportRes.transporter.sendMail(mailOptions);
    const previewUrl = nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) : null;
    const isSandbox = Boolean(transportRes.isSandbox || info.simulated);

    console.log(`[EMAIL SERVICE] Successfully dispatched receipt for ${filing.id} to ${recipientEmail}`);
    if (previewUrl) {
      console.log(`[EMAIL SERVICE] Sandbox Preview URL: ${previewUrl}`);
    }

    logDispatch({
      filingId: filing.id,
      to: recipientEmail,
      subject: subject,
      category: filing.category,
      messageId: info.messageId,
      previewUrl: previewUrl || null,
      status: info.simulated ? 'SIMULATED' : (isSandbox ? 'SANDBOX' : 'SENT')
    });

    return {
      success: true,
      messageId: info.messageId,
      previewUrl: previewUrl || null,
      simulated: Boolean(info.simulated),
      sandbox: isSandbox,
      recipient: recipientEmail
    };
  } catch (error) {
    console.error(`[EMAIL SERVICE] Failed to send email for ${filing.id} to ${recipientEmail}:`, error.message);
    const isAuthErr = error.message && (error.message.includes('535') || error.message.includes('Authentication failed'));

    logDispatch({
      filingId: filing.id,
      to: recipientEmail,
      subject: subject,
      category: filing.category,
      status: isAuthErr ? 'FAILED (535 Auth)' : 'FAILED',
      error: error.message
    });

    return {
      success: false,
      authError: Boolean(isAuthErr),
      error: error.message,
      recipient: recipientEmail
    };
  }
}

// Send test email to verify SMTP credentials
async function sendTestEmail(testRecipient, overrideConfig) {
  const config = mergeOverrideConfig(loadConfig(), overrideConfig);
  const target = testRecipient || config.adminEmail || 'test@example.com';

  const transportRes = await buildTransporter(config, { allowSandboxFallback: false });
  if (!transportRes.transporter) {
    logDispatch({
      filingId: 'SMTP-TEST',
      to: target,
      subject: '[TEST] NNRG Filing Vault Email Service Verification',
      category: 'SMTP_TEST',
      status: 'FAILED (Not Configured)',
      error: transportRes.error
    });
    return {
      success: false,
      needsConfig: true,
      error: transportRes.error,
      to: target
    };
  }

  const hostDisplay = transportRes.isSandbox
    ? 'Ethereal Sandbox Simulator'
    : (transportRes.resolved?.host || config.host || 'Custom SMTP');

  const mailOptions = {
    from: config.from,
    to: target,
    subject: `[TEST] NNRG Filing Vault Email Service Verification`,
    text: `This is a test email sent from the NNRG CSE-Data Science Filing Vault System.\nTimestamp: ${new Date().toISOString()}`,
    html: `
      <div style="font-family: sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; max-width: 500px;">
        <h3 style="color: #2563eb; margin-top: 0;">&check; Email Service Connected Successfully!</h3>
        <p style="color: #475569; font-size: 14px;">The NNRG CSE-Data Science Filing Vault email service is operational and ready to send official submission receipts to students and faculty members.</p>
        <div style="background: #f8fafc; padding: 10px 14px; border-radius: 6px; font-size: 12px; color: #64748b;">
          Timestamp: <strong>${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</strong><br>
          SMTP Host: <strong>${hostDisplay}</strong>
        </div>
      </div>
    `
  };

  try {
    let activeRes = transportRes;
    let info;
    try {
      info = await activeRes.transporter.sendMail(mailOptions);
    } catch (firstErr) {
      const msg = String(firstErr && firstErr.message || '');
      if (/connection closed|econnreset|etimedout|epipe|socket|greeting never received/i.test(msg)) {
        cachedTransporter = null;
        cachedTransporterKey = '';
        await new Promise(r => setTimeout(r, 350));
        activeRes = await buildTransporter(config, { allowSandboxFallback: false, forceFresh: true });
        if (!activeRes.transporter) throw firstErr;
        info = await activeRes.transporter.sendMail(mailOptions);
      } else {
        throw firstErr;
      }
    }
    const previewUrl = nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) : null;
    const isSandbox = Boolean(activeRes.isSandbox || info.simulated);

    logDispatch({
      filingId: 'SMTP-TEST',
      to: target,
      subject: mailOptions.subject,
      category: 'SMTP_TEST',
      messageId: info.messageId,
      previewUrl: previewUrl || null,
      status: info.simulated ? 'SIMULATED' : (isSandbox ? 'SANDBOX' : 'SENT')
    });

    // Auto-persist verified configuration when test succeeds
    if (isSandbox || (config.pass && config.pass !== '••••••••')) {
      saveConfig(config);
    }

    return {
      success: true,
      messageId: info.messageId,
      previewUrl: previewUrl || null,
      sandbox: isSandbox,
      simulated: Boolean(info.simulated),
      to: target
    };
  } catch (error) {
    console.warn('[EMAIL SERVICE] Test email dispatch failed:', error.message);
    logDispatch({
      filingId: 'SMTP-TEST',
      to: target,
      subject: mailOptions.subject,
      category: 'SMTP_TEST',
      status: 'FAILED',
      error: error.message
    });
    return { success: false, error: error.message, to: target };
  }
}

// Send Password Reset Verification Code Email
async function sendPasswordResetEmail(recipientEmail, resetCode, recipientName = 'Mrs. Priyanka Pandarinath', customSmtp = null) {
  const config = customSmtp || loadConfig();
  const transporter = await getTransporter();

  const fromAddress = config.from || '"Mrs. Priyanka Pandarinath" <priyanka.p@cse.nnrg.edu.in>';
  const safeName = (recipientName || 'Administrator').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const expMinutes = 15;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>NNRG Filing Vault - Password Reset Verification Code</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b0f19; margin: 0; padding: 24px 12px; color: #f8fafc; }
    .container { max-width: 560px; margin: 0 auto; background: #0f172a; border-radius: 12px; border: 1px solid #1e293b; overflow: hidden; box-shadow: 0 8px 32px rgba(0,0,0,0.4); }
    .header { background: linear-gradient(135deg, #1e3a8a, #3b82f6); padding: 24px 28px; color: #ffffff; text-align: left; }
    .inst-tag { font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #93c5fd; font-weight: 800; }
    .dept-title { font-size: 17px; font-weight: 800; color: #ffffff; margin: 4px 0 0 0; }
    .content { padding: 28px 28px 24px 28px; }
    .greeting { font-size: 16px; font-weight: 700; color: #f8fafc; margin: 0 0 10px 0; }
    .intro { font-size: 13.5px; line-height: 1.6; color: #94a3b8; margin: 0 0 20px 0; }
    .code-card { background: #1e293b; border: 1.5px solid #38bdf8; border-radius: 10px; padding: 22px; text-align: center; margin: 20px 0; }
    .code-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #38bdf8; margin-bottom: 8px; }
    .code-val { font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #ffffff; font-family: 'Courier New', Courier, monospace; }
    .code-exp { font-size: 12px; color: #94a3b8; margin-top: 8px; }
    .security-notice { background: rgba(56, 189, 248, 0.08); border-left: 3px solid #38bdf8; padding: 12px 14px; font-size: 12px; line-height: 1.5; color: #cbd5e1; margin-top: 20px; border-radius: 0 6px 6px 0; }
    .footer { background: #0b0f19; padding: 16px 24px; border-top: 1px solid #1e293b; font-size: 11px; color: #64748b; text-align: center; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="inst-tag">Nalla Narasimha Reddy Integrated Campus</div>
      <div class="dept-title">Department of CSE-Data Science &bull; Academic Filing Vault</div>
    </div>
    <div class="content">
      <div class="greeting">Hello, ${safeName}</div>
      <div class="intro">
        A request was received to reset your administrator password for the <strong>NNRG Academic Filing Vault</strong>.
        Use the 6-digit verification code below to authorize the password reset:
      </div>
      <div class="code-card">
        <div class="code-label">One-Time Verification Code</div>
        <div class="code-val">${resetCode}</div>
        <div class="code-exp">Expires in ${expMinutes} minutes &bull; Single-use only</div>
      </div>
      <div class="security-notice">
        <strong>🔒 Security Notice:</strong> If you did not request this password reset, please ignore this email. Your current password remains unchanged and your account remains secure.
      </div>
    </div>
    <div class="footer">
      <div>This is an automated security dispatch from NNRG Department of CSE-Data Science.</div>
      <div>&copy; Department of CSE-Data Science, Nalla Narasimha Reddy Integrated Campus.</div>
    </div>
  </div>
</body>
</html>
  `;

  const mailOptions = {
    from: fromAddress,
    to: recipientEmail,
    subject: `NNRG Filing Vault - Password Reset Verification Code: ${resetCode}`,
    html: html
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    const previewUrl = nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) : null;
    logDispatch({
      to: recipientEmail,
      subject: `Password Reset Verification Code: ${resetCode}`,
      category: 'AUTH_PASSWORD_RESET',
      status: 'SENT',
      messageId: info.messageId,
      previewUrl: previewUrl || null
    });
    return { success: true, messageId: info.messageId, previewUrl: previewUrl || null, simulated: Boolean(info.simulated) };
  } catch (err) {
    console.warn('[EMAIL SERVICE] Password reset email failed:', err.message);
    logDispatch({
      to: recipientEmail,
      subject: `Password Reset Verification Code: ${resetCode}`,
      category: 'AUTH_PASSWORD_RESET',
      status: 'FAILED',
      error: err.message
    });
    return { success: false, error: err.message };
  }
}

// Send Account Registration Request for Approval Email to Administrator (Mrs. Priyanka Pandarinath)
async function sendRegistrationApprovalEmail(adminEmail, newUser, host = 'feedbackforms-nnrg-ds.vercel.app', protocol = 'https') {
  const config = loadConfig();
  const transporter = await getTransporter();

  const baseUrl = host.startsWith('http') ? host : `${protocol}://${host}`;
  const approveUrl = `${baseUrl}/api/auth/approve-user?token=${encodeURIComponent(newUser.approvalToken)}&id=${encodeURIComponent(newUser.id)}`;
  const rejectUrl = `${baseUrl}/api/auth/reject-user?token=${encodeURIComponent(newUser.approvalToken)}&id=${encodeURIComponent(newUser.id)}`;
  const fromAddress = config.from || '"NNRG Filing System" <priyanka.p@cse.nnrg.edu.in>';

  const escapeField = (str) => String(str || 'N/A').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Account Registration Request - NNRG Filing Vault</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b0f19; margin: 0; padding: 24px 12px; color: #f8fafc; }
    .container { max-width: 620px; margin: 0 auto; background: #0f172a; border-radius: 12px; border: 1px solid #1e293b; overflow: hidden; box-shadow: 0 8px 32px rgba(0,0,0,0.4); }
    .header { background: linear-gradient(135deg, #0284c7, #4f46e5); padding: 24px 28px; color: #ffffff; text-align: left; }
    .inst-tag { font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #93c5fd; font-weight: 800; }
    .dept-title { font-size: 17px; font-weight: 800; color: #ffffff; margin: 4px 0 0 0; }
    .content { padding: 28px 28px 24px 28px; }
    .greeting { font-size: 16px; font-weight: 700; color: #f8fafc; margin: 0 0 10px 0; }
    .intro { font-size: 13.5px; line-height: 1.6; color: #94a3b8; margin: 0 0 20px 0; }
    .details-card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 18px 20px; margin-bottom: 24px; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed rgba(255,255,255,0.08); font-size: 13px; }
    .row:last-child { border-bottom: none; }
    .label { color: #94a3b8; font-weight: 600; text-transform: uppercase; font-size: 11px; }
    .val { color: #f8fafc; font-weight: 700; text-align: right; }
    .btn-row { display: flex; gap: 14px; margin: 26px 0 16px 0; flex-wrap: wrap; }
    .btn-approve { background: #10b981; color: #ffffff !important; padding: 13px 26px; border-radius: 8px; text-decoration: none; font-weight: 800; font-size: 14px; display: inline-block; box-shadow: 0 4px 14px rgba(16, 185, 129, 0.4); }
    .btn-reject { background: #ef4444; color: #ffffff !important; padding: 13px 26px; border-radius: 8px; text-decoration: none; font-weight: 800; font-size: 14px; display: inline-block; box-shadow: 0 4px 14px rgba(239, 68, 68, 0.4); }
    .footer { background: #0b0f19; padding: 16px 24px; border-top: 1px solid #1e293b; font-size: 11px; color: #64748b; text-align: center; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="inst-tag">Nalla Narasimha Reddy Integrated Campus</div>
      <div class="dept-title">Department of CSE-Data Science &bull; Academic Filing Vault</div>
    </div>
    <div class="content">
      <div class="greeting">Hello Mrs. Priyanka Pandarinath,</div>
      <div class="intro">
        A new user has submitted a registration request for the <strong>NNRG Academic Filing Vault</strong>. 
        Please review their profile and approve or reject access below:
      </div>

      <div class="details-card">
        <div class="row">
          <span class="label">Applicant Name</span>
          <span class="val" style="color: #38bdf8;">${escapeField(newUser.name)}</span>
        </div>
        <div class="row">
          <span class="label">Email Address</span>
          <span class="val">${escapeField(newUser.email)}</span>
        </div>
        <div class="row">
          <span class="label">Requested Role</span>
          <span class="val" style="text-transform: uppercase; color: #a78bfa;">${escapeField(newUser.role)}</span>
        </div>
        <div class="row">
          <span class="label">ID / Roll Number</span>
          <span class="val">${escapeField(newUser.userIdentifier)}</span>
        </div>
        <div class="row">
          <span class="label">Department</span>
          <span class="val">${escapeField(newUser.department)}</span>
        </div>
        <div class="row">
          <span class="label">Access Purpose</span>
          <span class="val">${escapeField(newUser.purpose)}</span>
        </div>
        <div class="row">
          <span class="label">Submission Date</span>
          <span class="val">${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
        </div>
      </div>

      <div style="font-size: 12.5px; color: #cbd5e1; margin-bottom: 12px; font-weight: 600;">
        Authorize this request with 1 click:
      </div>

      <div class="btn-row">
        <a href="${approveUrl}" class="btn-approve">✓ APPROVE ACCESS</a>
        <a href="${rejectUrl}" class="btn-reject">✕ REJECT REQUEST</a>
      </div>

      <div style="font-size: 11.5px; color: #64748b; margin-top: 18px; line-height: 1.5;">
        <em>Note:</em> You can also view and approve pending users directly inside your <strong>Filing Vault Administrator Portal</strong>.
      </div>
    </div>
    <div class="footer">
      <div>Official Department Communication &bull; Nalla Narasimha Reddy Integrated Campus</div>
      <div>&copy; Department of CSE-Data Science. Administrator Executive Vault.</div>
    </div>
  </div>
</body>
</html>
  `;

  const mailOptions = {
    from: fromAddress,
    to: adminEmail,
    subject: `🔔 Action Required: Account Registration Request - ${newUser.name} (${newUser.role.toUpperCase()})`,
    html: html
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    const previewUrl = nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) : null;
    logDispatch({
      to: adminEmail,
      subject: `Registration Request for ${newUser.name}`,
      category: 'AUTH_USER_REGISTRATION_REQUEST',
      status: 'SENT',
      messageId: info.messageId,
      previewUrl: previewUrl || null
    });
    return { success: true, messageId: info.messageId, previewUrl: previewUrl || null, simulated: Boolean(info.simulated) };
  } catch (err) {
    console.warn('[EMAIL SERVICE] Registration approval dispatch failed:', err.message);
    logDispatch({
      to: adminEmail,
      subject: `Registration Request for ${newUser.name}`,
      category: 'AUTH_USER_REGISTRATION_REQUEST',
      status: 'FAILED',
      error: err.message
    });
    return { success: false, error: err.message };
  }
}

// Send Account Approved Confirmation Email to Registrant
async function sendRegistrationConfirmationEmail(userEmail, userName, approvedBy = 'Mrs. Priyanka Pandarinath') {
  const config = loadConfig();
  const transporter = await getTransporter();

  const fromAddress = config.from || '"Mrs. Priyanka Pandarinath" <priyanka.p@cse.nnrg.edu.in>';
  const safeName = String(userName || 'User').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const loginUrl = 'https://feedbackforms-nnrg-ds.vercel.app';

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Account Approved - NNRG Filing Vault</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b0f19; margin: 0; padding: 24px 12px; color: #f8fafc; }
    .container { max-width: 580px; margin: 0 auto; background: #0f172a; border-radius: 12px; border: 1px solid #1e293b; overflow: hidden; box-shadow: 0 8px 32px rgba(0,0,0,0.4); }
    .header { background: linear-gradient(135deg, #059669, #10b981); padding: 24px 28px; color: #ffffff; text-align: left; }
    .inst-tag { font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #d1fae5; font-weight: 800; }
    .dept-title { font-size: 17px; font-weight: 800; color: #ffffff; margin: 4px 0 0 0; }
    .content { padding: 28px 28px 24px 28px; }
    .greeting { font-size: 16px; font-weight: 700; color: #f8fafc; margin: 0 0 10px 0; }
    .intro { font-size: 13.5px; line-height: 1.6; color: #94a3b8; margin: 0 0 20px 0; }
    .btn-login { background: linear-gradient(135deg, #10b981, #0284c7); color: #ffffff !important; padding: 13px 26px; border-radius: 8px; text-decoration: none; font-weight: 800; font-size: 14px; display: inline-block; box-shadow: 0 4px 14px rgba(16, 185, 129, 0.4); }
    .footer { background: #0b0f19; padding: 16px 24px; border-top: 1px solid #1e293b; font-size: 11px; color: #64748b; text-align: center; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="inst-tag">Nalla Narasimha Reddy Integrated Campus</div>
      <div class="dept-title">Department of CSE-Data Science &bull; Academic Filing Vault</div>
    </div>
    <div class="content">
      <div class="greeting">Dear ${safeName},</div>
      <div class="intro">
        Your registration request for the <strong>NNRG Academic Filing Vault</strong> has been officially approved by <strong>${approvedBy}</strong>!
      </div>

      <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 8px; padding: 14px 18px; font-size: 13px; color: #34d399; margin-bottom: 22px; line-height: 1.5;">
        ✓ <strong>Your account is now active.</strong> You can now sign in with your email (<code>${userEmail}</code>) and chosen password to file feedback, review project submissions, and access department records.
      </div>

      <div style="margin: 24px 0 16px 0;">
        <a href="${loginUrl}" class="btn-login">Sign In to Filing Vault →</a>
      </div>
    </div>
    <div class="footer">
      <div>Department of CSE-Data Science &bull; Nalla Narasimha Reddy Integrated Campus</div>
      <div>&copy; All rights reserved.</div>
    </div>
  </div>
</body>
</html>
  `;

  const mailOptions = {
    from: fromAddress,
    to: userEmail,
    subject: `🎉 Account Approved - NNRG Filing Vault Access Activated`,
    html: html
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    const previewUrl = nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) : null;
    logDispatch({
      to: userEmail,
      subject: `Registration Approved for ${userName}`,
      category: 'AUTH_USER_CONFIRMATION',
      status: 'SENT',
      messageId: info.messageId,
      previewUrl: previewUrl || null
    });
    return { success: true, messageId: info.messageId, previewUrl: previewUrl || null, simulated: Boolean(info.simulated) };
  } catch (err) {
    console.warn('[EMAIL SERVICE] Confirmation email dispatch failed:', err.message);
    return { success: false, error: err.message };
  }
}

function escapeEmailHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Send Dedicated Team Lead Login Page Link & Credentials (Strictly for Batch Team Leads Only)
async function sendTeamLeadLoginCredentialsEmail(batchEntry, recipientEmail, options = {}) {
  if (!batchEntry || !batchEntry.lead || !batchEntry.lead.id) {
    return { success: false, error: 'Valid Major Project Batch Team Lead entry is required.' };
  }

  const cleanRecipient = String(recipientEmail || '').trim();
  if (!cleanRecipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanRecipient)) {
    return { success: false, error: 'A valid Team Lead email address is required.', skipped: true };
  }

  const config = mergeOverrideConfig(loadConfig(), options.smtpConfig);
  const allowSandbox = Boolean(options.allowSandboxFallback);
  const transportRes = await buildTransporter(config, { allowSandboxFallback: allowSandbox });

  if (!transportRes.transporter) {
    logDispatch({
      filingId: `BATCH-${batchEntry.batch}`,
      to: cleanRecipient,
      subject: `Major Project Team Lead Login Credentials — Batch ${batchEntry.batch}`,
      category: 'TEAM_LEAD_CREDENTIALS',
      status: 'FAILED (Not Configured)',
      error: transportRes.error
    });
    return {
      success: false,
      needsConfig: true,
      error: transportRes.error,
      to: cleanRecipient
    };
  }

  const leadRoll = String(batchEntry.lead.id).trim().toUpperCase();
  const leadName = escapeEmailHtml(batchEntry.lead.name || 'Team Lead');
  const batchNum = escapeEmailHtml(batchEntry.batch);
  const section = escapeEmailHtml(batchEntry.section || 'Section A');
  const projectTitle = escapeEmailHtml(batchEntry.title || 'Pending Title Selection');
  const domain = escapeEmailHtml(batchEntry.domain || 'CSE-Data Science');
  const guide = escapeEmailHtml(batchEntry.guide || 'Assigned Guide');
  const memberCount = Array.isArray(batchEntry.members) ? batchEntry.members.length : 0;

  const rawBase = String(options.loginBaseUrl || process.env.APP_PUBLIC_URL || 'https://feedbackforms-nnrg-ds.vercel.app').trim().replace(/\/+$/, '');
  const loginUrl = `${rawBase}/?role=lead&roll=${encodeURIComponent(leadRoll)}`;
  const genericLeadLoginUrl = `${rawBase}/?role=lead`;
  const fromAddress = config.from || '"Mrs. Priyanka Pandarinath" <priyanka.p@cse.nnrg.edu.in>';
  const subject = `🔐 Major Project Team Lead Portal Login — Batch ${batchEntry.batch} (${leadRoll})`;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Major Project Team Lead Portal Login</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b0f19; margin: 0; padding: 24px 12px; color: #f8fafc; }
    .container { max-width: 600px; margin: 0 auto; background: #0f172a; border-radius: 14px; border: 1px solid #312e81; overflow: hidden; box-shadow: 0 10px 36px rgba(0,0,0,0.45); }
    .header { background: linear-gradient(135deg, #4f46e5, #7c3aed); padding: 24px 28px; color: #ffffff; }
    .inst-tag { font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #ddd6fe; font-weight: 800; }
    .dept-title { font-size: 18px; font-weight: 800; color: #ffffff; margin: 4px 0 0 0; }
    .badge-only { display: inline-block; margin-top: 10px; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.3); color: #ffffff; font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 999px; letter-spacing: 0.4px; }
    .content { padding: 26px 28px 24px 28px; }
    .greeting { font-size: 16px; font-weight: 700; color: #f8fafc; margin: 0 0 10px 0; }
    .intro { font-size: 13.5px; line-height: 1.6; color: #cbd5e1; margin: 0 0 18px 0; }
    .info-box { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; font-size: 13px; color: #e2e8f0; }
    .cred-box { background: linear-gradient(135deg, rgba(79, 70, 229, 0.18), rgba(124, 58, 237, 0.14)); border: 1.5px solid #818cf8; border-radius: 12px; padding: 18px 20px; margin-bottom: 20px; }
    .cred-title { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: #a5b4fc; margin-bottom: 10px; }
    .cred-row { margin: 6px 0; font-size: 14px; color: #f8fafc; }
    .cred-code { display: inline-block; background: #0b0f19; border: 1px solid #4f46e5; padding: 3px 10px; border-radius: 6px; font-family: 'Courier New', Courier, monospace; font-weight: 800; color: #38bdf8; letter-spacing: 0.6px; }
    .btn-wrap { text-align: center; margin: 22px 0; }
    .btn-login { background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #ffffff !important; padding: 14px 28px; border-radius: 10px; text-decoration: none; font-weight: 800; font-size: 14.5px; display: inline-block; box-shadow: 0 6px 18px rgba(99, 102, 241, 0.45); }
    .warn-box { background: rgba(245, 158, 11, 0.12); border-left: 3.5px solid #f59e0b; padding: 12px 14px; border-radius: 0 8px 8px 0; font-size: 12.5px; line-height: 1.55; color: #fde68a; margin-bottom: 18px; }
    .steps-list { font-size: 12.8px; color: #cbd5e1; line-height: 1.6; padding-left: 18px; margin: 8px 0 0 0; }
    .footer { background: #0b0f19; padding: 16px 24px; border-top: 1px solid #1e293b; font-size: 11px; color: #64748b; text-align: center; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="inst-tag">Nalla Narasimha Reddy Integrated Campus &bull; Dept. of CSE-Data Science</div>
      <div class="dept-title">Major Project Filing Portal — Team Lead Access</div>
      <div class="badge-only">TEAM LEAD CREDENTIALS ONLY</div>
    </div>
    <div class="content">
      <div class="greeting">Dear ${leadName},</div>
      <div class="intro">
        You are the registered <strong>Batch ${batchNum} (${section}) Team Lead</strong> for your Final Year Major Project. Use your dedicated <strong>Team Lead Login Page Link</strong> and credentials below to sign in, submit Major Project stage filings, or update your team's <strong>Publication Link &amp; mandatory SDG Mapping Document</strong>.
      </div>

      <div class="info-box">
        <div><strong>Batch &amp; Section:</strong> Batch ${batchNum} (${section}) &bull; ${memberCount + 1} Team Students</div>
        <div style="margin-top:4px;"><strong>Project Title:</strong> ${projectTitle}</div>
        <div style="margin-top:4px;"><strong>Domain:</strong> ${domain} &bull; <strong>Guide:</strong> ${guide}</div>
      </div>

      <div class="cred-box">
        <div class="cred-title">🔑 Your Exclusive Team Lead Login Credentials</div>
        <div class="cred-row"><strong>Portal Role:</strong> Major Project Team Lead</div>
        <div class="cred-row"><strong>Username (Roll No):</strong> <span class="cred-code">${leadRoll}</span></div>
        <div class="cred-row"><strong>Default Password:</strong> <span class="cred-code">${leadRoll}</span></div>
        <div class="cred-row" style="margin-top:10px; font-size:12.5px; color:#cbd5e1;">
          <strong>Team Lead Login Link:</strong><br>
          <a href="${loginUrl}" style="color:#38bdf8; word-break:break-all;">${loginUrl}</a>
        </div>
      </div>

      <div class="btn-wrap">
        <a href="${loginUrl}" class="btn-login">Sign In as Batch ${batchNum} Team Lead →</a>
      </div>

      <div class="warn-box">
        <strong>⚠️ Confidential — Team Leads Only:</strong> This login page link and credentials are issued <strong>exclusively to the Batch Team Lead (${leadRoll})</strong>. Non-lead team members are blocked from signing in and should not use these credentials.
      </div>

      <div style="font-size:13px; font-weight:700; color:#e2e8f0;">Once signed in, you can:</div>
      <ul class="steps-list">
        <li>Submit Major Project stage filings (your Batch ${batchNum} team roster, guide, and title are pre-filled and locked).</li>
        <li>Open <strong>Filing Vault</strong> to review your Batch's existing Major Project filings and attach missing <strong>Publication (Yes/No + URL)</strong> and mandatory <strong>SDG Document (.doc/.docx/.pdf)</strong> without changing previously submitted answers.</li>
      </ul>

      <div style="margin-top:14px; font-size:11.5px; color:#94a3b8;">
        Alternate general Team Lead portal URL: <a href="${genericLeadLoginUrl}" style="color:#818cf8;">${genericLeadLoginUrl}</a>
      </div>
    </div>
    <div class="footer">
      <div>Dispatched by Department of CSE-Data Science &bull; NNRG Academic Filing Vault</div>
      <div>&copy; Nalla Narasimha Reddy Integrated Campus. All rights reserved.</div>
    </div>
  </div>
</body>
</html>
  `;

  const text = [
    `NNRG Dept. of CSE-Data Science — Major Project Filing Portal (TEAM LEAD ACCESS ONLY)`,
    ``,
    `Dear ${batchEntry.lead.name} (Batch ${batchEntry.batch} • ${batchEntry.section}),`,
    ``,
    `Exclusive Team Lead Login Credentials:`,
    `  Portal Role: Major Project Team Lead`,
    `  Username (Roll No): ${leadRoll}`,
    `  Default Password:   ${leadRoll}`,
    `  Team Lead Login URL: ${loginUrl}`,
    ``,
    `Project: ${batchEntry.title || 'Pending'} | Domain: ${batchEntry.domain || 'N/A'} | Guide: ${batchEntry.guide || 'N/A'}`,
    ``,
    `NOTE: Strictly for Batch Team Leads ONLY. Non-lead team members do not have login access.`
  ].join('\n');

  const mailOptions = {
    from: fromAddress,
    replyTo: config.replyTo || config.user || 'priyanka.p@cse.nnrg.edu.in',
    to: cleanRecipient,
    subject,
    text,
    html
  };

  try {
    let activeRes = transportRes;
    let info;
    try {
      info = await activeRes.transporter.sendMail(mailOptions);
    } catch (firstErr) {
      const msg = String(firstErr && firstErr.message || '');
      if (/connection closed|econnreset|etimedout|epipe|socket|greeting never received/i.test(msg)) {
        cachedTransporter = null;
        cachedTransporterKey = '';
        await new Promise(r => setTimeout(r, 350));
        activeRes = await buildTransporter(config, { allowSandboxFallback: allowSandbox, forceFresh: true });
        if (!activeRes.transporter) throw firstErr;
        info = await activeRes.transporter.sendMail(mailOptions);
      } else {
        throw firstErr;
      }
    }
    const previewUrl = nodemailer.getTestMessageUrl ? nodemailer.getTestMessageUrl(info) : null;
    const isSandbox = Boolean(activeRes.isSandbox || info.simulated);

    logDispatch({
      filingId: `BATCH-${batchEntry.batch}`,
      batchNumber: String(batchEntry.batch),
      rollNumber: leadRoll,
      to: cleanRecipient,
      subject,
      category: 'TEAM_LEAD_CREDENTIALS',
      messageId: info.messageId,
      previewUrl: previewUrl || null,
      status: info.simulated ? 'SIMULATED' : (isSandbox ? 'SANDBOX' : 'SENT')
    });

    return {
      success: true,
      batch: batchEntry.batch,
      roll: leadRoll,
      name: batchEntry.lead.name,
      to: cleanRecipient,
      loginUrl,
      messageId: info.messageId,
      previewUrl: previewUrl || null,
      sandbox: isSandbox,
      simulated: Boolean(info.simulated)
    };
  } catch (err) {
    console.warn(`[EMAIL SERVICE] Team Lead credentials dispatch failed for Batch ${batchEntry.batch} (${cleanRecipient}):`, err.message);
    logDispatch({
      filingId: `BATCH-${batchEntry.batch}`,
      batchNumber: String(batchEntry.batch),
      rollNumber: leadRoll,
      to: cleanRecipient,
      subject,
      category: 'TEAM_LEAD_CREDENTIALS',
      status: 'FAILED',
      error: err.message
    });
    return {
      success: false,
      batch: batchEntry.batch,
      roll: leadRoll,
      name: batchEntry.lead.name,
      to: cleanRecipient,
      error: err.message
    };
  }
}

// Get recent email dispatch log entries
function getDispatches() {
  try {
    if (fs.existsSync(DISPATCHES_FILE)) {
      const raw = fs.readFileSync(DISPATCHES_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[EMAIL SERVICE] Could not read dispatch log:', e.message);
  }
  return [];
}

module.exports = {
  loadConfig,
  saveConfig,
  extractEmailFromFiling,
  sendFilingReceiptEmail,
  sendPasswordResetEmail,
  sendRegistrationApprovalEmail,
  sendRegistrationConfirmationEmail,
  sendTeamLeadLoginCredentialsEmail,
  sendTestEmail,
  getDispatches,
  getCategoryDisplayName
};
