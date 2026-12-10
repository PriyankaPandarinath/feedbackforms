
const fs = require('fs');
const path = require('path');

const PROFILE_FILE = path.join(__dirname, '..', 'admin_profile.json');

const DEFAULT_PROFILE = {
  id: 'ADM-001',
  username: 'admin',
  name: 'Mrs. Priyanka Pandarinath',
  role: 'admin',
  roleTitle: 'Super Administrator & Assistant Professor',
  department: 'Department of CSE-Data Science',
  email: 'priyanka.p@cse.nnrg.edu.in',
  phone: '7569908726',
  office: '3rd floor CSE block cabin -1',
  signTitle: 'Assistant Professor, Department of CSE-Data Science',
  avatar: 'PP',
  avatarBg: 'linear-gradient(135deg, #ec4899, #6366f1)',
  badgeText: 'Super Administrator',
  roleBadgeClass: 'role-admin',
  allowedTabs: ['dashboard', 'forms-hub', 'mini-portal', 'major-portal', 'feedback-portal', 'facilities-portal', 'admin-portal', 'exit-portal', 'alumni-portal', 'employer-portal', 'parents-portal', 'internship-portal', 'hackathon-portal', 'iv-portal', 'guest-lecture-portal', 'workshop-portal', 'fdp-portal', 'vault'],
  defaultTab: 'dashboard',
  description: 'Department of CSE-Data Science Academic Incharge',
  welcomeSub: 'Administrator Portal: Copy and forward form links to students, then review submitted records below.'
};

let memoryProfile = { ...DEFAULT_PROFILE };

try {
  if (fs.existsSync(PROFILE_FILE)) {
    const raw = fs.readFileSync(PROFILE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      memoryProfile = { ...DEFAULT_PROFILE, ...parsed };
    }
  }
} catch (e) { }

const secureStorage = require('../secure-storage');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    const { password: _p, passwordHash: _h, ...safeProfile } = memoryProfile;
    return res.status(200).json(safeProfile);
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    memoryProfile = { ...memoryProfile, ...body };
    try {
      secureStorage.atomicWriteJson(PROFILE_FILE, memoryProfile);
    } catch (e) { }
    const { password: _p, passwordHash: _h, ...safeProfile } = memoryProfile;
    return res.status(200).json(safeProfile);
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
