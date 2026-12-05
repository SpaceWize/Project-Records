/* ==========================================================
 * PROJECT RECORDS
 * Copyright (c) 2026 Space Wize Enterprise, By TheSpaceWize
 * All rights reserved.
 * ========================================================== */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

// Everything the app stores lives in this one plain folder.
const DATA_DIR = process.env.PR_DATA_DIR || path.join(os.homedir(), 'ProjectRecords');
const USER_RE = /^[A-Za-z0-9_-]{2,24}$/;
const CODE_RE = /^\d{4}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_RESET_TRIES = 5;
const RESET_LOCK_MS = 5 * 60 * 1000;

let win = null;
let currentUser = null;
let watcher = null;
let watchTimer = null;
let lastWritten = '';

// ---------- small file helpers ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeJson(file, data) {
  const text = JSON.stringify(data, null, 2);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file); // swap in one step so a reader never sees half a file
  return text;
}
const accountsFile = () => path.join(DATA_DIR, 'accounts.json');
const sessionFile = () => path.join(DATA_DIR, 'session.json');
const userDir = (u) => path.join(DATA_DIR, 'users', u);
const projectsFile = (u) => path.join(userDir(u), 'projects.json');
const settingsFile = (u) => path.join(userDir(u), 'settings.json');

function loadAccounts() {
  const a = readJson(accountsFile(), null);
  return a && a.users && typeof a.users === 'object' ? a : { version: 1, users: {} };
}
function findUser(accounts, name) {
  const low = String(name || '').toLowerCase();
  return Object.keys(accounts.users).find((k) => k.toLowerCase() === low) || null;
}
function hashSecret(secret, salt) {
  return crypto.scryptSync(String(secret), salt, 32).toString('hex');
}
function matches(secret, salt, expectedHex) {
  const a = Buffer.from(hashSecret(secret, salt), 'hex');
  const b = Buffer.from(String(expectedHex || ''), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const newSalt = () => crypto.randomBytes(16).toString('hex');

// ---------- session ----------
function sessionInfo() {
  if (!currentUser) return null;
  return {
    user: currentUser,
    settings: readJson(settingsFile(currentUser), null),
    filesBase: pathToFileURL(path.join(userDir(currentUser), 'files')).href + '/',
    dataDir: DATA_DIR
  };
}
function startSession(user) {
  currentUser = user;
  fs.mkdirSync(path.join(userDir(user), 'files'), { recursive: true });
  if (!fs.existsSync(projectsFile(user))) {
    lastWritten = writeJson(projectsFile(user), { version: 2, projects: [] });
  }
  writeJson(sessionFile(), { user });
  startWatching();
}
function endSession() {
  stopWatching();
  currentUser = null;
  try { fs.unlinkSync(sessionFile()); } catch (e) { /* already gone */ }
}

// Reload the board when something else (for example an AI agent) edits projects.json.
function startWatching() {
  stopWatching();
  const user = currentUser;
  try {
    watcher = fs.watch(userDir(user), (_event, filename) => {
      if (filename !== 'projects.json') return;
      clearTimeout(watchTimer);
      watchTimer = setTimeout(() => {
        let text;
        try { text = fs.readFileSync(projectsFile(user), 'utf8'); } catch (e) { return; }
        if (text === lastWritten) return; // our own save
        let data;
        try { data = JSON.parse(text); } catch (e) { return; } // mid-write, wait for the next event
        const list = Array.isArray(data) ? data : data && data.projects;
        if (!Array.isArray(list)) return;
        lastWritten = text;
        if (win && !win.isDestroyed() && currentUser === user) win.webContents.send('projects:changed', list);
      }, 250);
    });
  } catch (e) { watcher = null; }
}
function stopWatching() {
  clearTimeout(watchTimer);
  if (watcher) { try { watcher.close(); } catch (e) { /* ignore */ } }
  watcher = null;
}

function validateNewCredentials(username, password) {
  if (!USER_RE.test(username || '')) return 'Usernames are 2 to 24 letters, numbers, dashes or underscores.';
  if (typeof password !== 'string' || password.length < 4) return 'Passwords need at least 4 characters.';
  return null;
}

// ---------- accounts ----------
ipcMain.handle('accounts:list', () => Object.keys(loadAccounts().users));

ipcMain.handle('accounts:create', (_e, d) => {
  d = d || {};
  const problem = validateNewCredentials(d.username, d.password);
  if (problem) return { ok: false, error: problem };
  if (!CODE_RE.test(d.code || '')) return { ok: false, error: 'The reset code must be exactly 4 digits.' };
  const accounts = loadAccounts();
  if (findUser(accounts, d.username)) return { ok: false, error: 'That username is already taken on this computer.' };
  const salt = newSalt();
  const codeSalt = newSalt();
  accounts.users[d.username] = {
    salt, hash: hashSecret(d.password, salt),
    codeSalt, codeHash: hashSecret(d.code, codeSalt),
    createdAt: new Date().toISOString()
  };
  writeJson(accountsFile(), accounts);
  if (d.settings && typeof d.settings === 'object') writeJson(settingsFile(d.username), d.settings);
  startSession(d.username);
  return { ok: true, session: sessionInfo() };
});

ipcMain.handle('accounts:login', (_e, username, password) => {
  const accounts = loadAccounts();
  const key = findUser(accounts, username);
  if (!key || !matches(password, accounts.users[key].salt, accounts.users[key].hash)) {
    return { ok: false, error: 'That username and password do not match.' };
  }
  startSession(key);
  return { ok: true, session: sessionInfo() };
});

ipcMain.handle('accounts:logout', () => { endSession(); return { ok: true }; });

ipcMain.handle('accounts:reset', (_e, d) => {
  d = d || {};
  const accounts = loadAccounts();
  const key = findUser(accounts, d.username);
  if (!key) return { ok: false, error: 'No account with that username.' };
  const acct = accounts.users[key];
  const now = Date.now();
  if (acct.resetLockedUntil && now < acct.resetLockedUntil) {
    const mins = Math.ceil((acct.resetLockedUntil - now) / 60000);
    return { ok: false, error: `Too many wrong codes. Try again in ${mins} minute${mins === 1 ? '' : 's'}.` };
  }
  if (!matches(d.code, acct.codeSalt, acct.codeHash)) {
    acct.resetFails = (acct.resetFails || 0) + 1;
    if (acct.resetFails >= MAX_RESET_TRIES) { acct.resetFails = 0; acct.resetLockedUntil = now + RESET_LOCK_MS; }
    writeJson(accountsFile(), accounts);
    return { ok: false, error: 'That reset code is not right.' };
  }
  const newName = (d.newUsername || key).trim();
  const problem = validateNewCredentials(newName, d.newPassword);
  if (problem) return { ok: false, error: problem };
  const clash = findUser(accounts, newName);
  if (clash && clash !== key) return { ok: false, error: 'That username is already taken on this computer.' };

  if (newName !== key) {
    if (currentUser === key) endSession();
    try {
      if (fs.existsSync(userDir(key))) fs.renameSync(userDir(key), userDir(newName));
    } catch (e) {
      return { ok: false, error: 'Could not rename the account folder. Close any files open from it and try again.' };
    }
    delete accounts.users[key];
    accounts.users[newName] = acct;
  }
  acct.salt = newSalt();
  acct.hash = hashSecret(d.newPassword, acct.salt);
  acct.resetFails = 0;
  delete acct.resetLockedUntil;
  writeJson(accountsFile(), accounts);
  return { ok: true, username: newName };
});

ipcMain.handle('session:get', () => sessionInfo());

// ---------- projects and settings ----------
ipcMain.handle('projects:load', () => {
  if (!currentUser) return [];
  const data = readJson(projectsFile(currentUser), null);
  const list = Array.isArray(data) ? data : data && data.projects;
  return Array.isArray(list) ? list : [];
});

ipcMain.handle('projects:save', (_e, projects) => {
  if (!currentUser || !Array.isArray(projects)) return { ok: false };
  lastWritten = writeJson(projectsFile(currentUser), {
    version: 2, updatedAt: new Date().toISOString(), projects
  });
  return { ok: true };
});

ipcMain.handle('settings:save', (_e, settings) => {
  if (!currentUser || !settings || typeof settings !== 'object') return { ok: false };
  writeJson(settingsFile(currentUser), settings);
  return { ok: true };
});

// ---------- attachments ----------
function projectFilesDir(projectId) {
  if (!currentUser || !ID_RE.test(String(projectId || ''))) return null;
  return path.join(userDir(currentUser), 'files', String(projectId));
}

ipcMain.handle('files:add', async (_e, projectId) => {
  const dir = projectFilesDir(projectId);
  if (!dir) return [];
  const picked = await dialog.showOpenDialog(win, {
    title: 'Attach pictures or files',
    properties: ['openFile', 'multiSelections']
  });
  if (picked.canceled) return [];
  await fsp.mkdir(dir, { recursive: true });
  const added = [];
  for (const src of picked.filePaths) {
    const original = path.basename(src);
    const ext = path.extname(original);
    let name = original;
    for (let i = 1; fs.existsSync(path.join(dir, name)); i++) {
      name = `${path.basename(original, ext)} (${i})${ext}`;
    }
    await fsp.copyFile(src, path.join(dir, name));
    const stat = await fsp.stat(path.join(dir, name));
    added.push({ id: crypto.randomUUID(), name: original, file: name, size: stat.size, addedAt: new Date().toISOString() });
  }
  return added;
});

ipcMain.handle('files:open', async (_e, projectId, file) => {
  const dir = projectFilesDir(projectId);
  if (!dir) return { ok: false };
  const target = path.join(dir, path.basename(String(file || '')));
  if (!fs.existsSync(target)) return { ok: false, error: 'That file is missing from the data folder.' };
  const failure = await shell.openPath(target);
  return failure ? { ok: false, error: failure } : { ok: true };
});

ipcMain.handle('files:remove', async (_e, projectId, file) => {
  const dir = projectFilesDir(projectId);
  if (!dir) return { ok: false };
  try { await fsp.unlink(path.join(dir, path.basename(String(file || '')))); } catch (e) { /* already gone */ }
  return { ok: true };
});

ipcMain.handle('files:removeProject', async (_e, projectId) => {
  const dir = projectFilesDir(projectId);
  if (!dir) return { ok: false };
  await fsp.rm(dir, { recursive: true, force: true });
  return { ok: true };
});

// ---------- backup, folder, links ----------
ipcMain.handle('backup:export', async (_e, text, defaultName) => {
  const picked = await dialog.showSaveDialog(win, {
    title: 'Save a backup',
    defaultPath: path.join(app.getPath('documents'), path.basename(String(defaultName || 'project-records-backup.json'))),
    filters: [{ name: 'Project Records backup', extensions: ['json'] }]
  });
  if (picked.canceled || !picked.filePath) return { ok: false };
  await fsp.writeFile(picked.filePath, String(text), 'utf8');
  return { ok: true, path: picked.filePath };
});

ipcMain.handle('backup:import', async () => {
  const picked = await dialog.showOpenDialog(win, {
    title: 'Choose a Project Records backup',
    properties: ['openFile'],
    filters: [{ name: 'Backups', extensions: ['json', 'txt'] }]
  });
  if (picked.canceled || !picked.filePaths[0]) return null;
  return fsp.readFile(picked.filePaths[0], 'utf8');
});

ipcMain.handle('data:openFolder', () => shell.openPath(currentUser ? userDir(currentUser) : DATA_DIR));

ipcMain.handle('link:open', (_e, url) => {
  if (/^(https?:|mailto:)/i.test(String(url || ''))) shell.openExternal(String(url));
  return { ok: true };
});

// ---------- window ----------
function installAgentGuide() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'resources', 'AGENTS.md'), path.join(DATA_DIR, 'AGENTS.md'));
  } catch (e) { /* the guide is a convenience, never block startup on it */ }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 420, minHeight: 560,
    backgroundColor: '#0b0f19', show: false, title: 'Project Records',
    icon: path.join(__dirname, 'resources', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'app', 'index.html'));

  // Developer-only hooks for automated checks; ignored in the installed app.
  if (!app.isPackaged && (process.env.PR_SMOKE_SCRIPT || process.env.PR_SCREENSHOT)) {
    win.webContents.once('did-finish-load', async () => {
      try {
        if (process.env.PR_SMOKE_SCRIPT) {
          const out = await win.webContents.executeJavaScript(fs.readFileSync(process.env.PR_SMOKE_SCRIPT, 'utf8'));
          console.log('SMOKE_RESULT ' + JSON.stringify(out));
        }
        await new Promise((r) => setTimeout(r, 1200));
        if (process.env.PR_SCREENSHOT) {
          fs.writeFileSync(process.env.PR_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
        }
      } catch (e) { console.log('SMOKE_ERROR ' + (e && e.message)); }
      app.quit();
    });
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    installAgentGuide();
    const saved = readJson(sessionFile(), null);
    const key = saved && findUser(loadAccounts(), saved.user);
    if (key) startSession(key);
    createWindow();
  });
  app.on('window-all-closed', () => { stopWatching(); app.quit(); });
}
