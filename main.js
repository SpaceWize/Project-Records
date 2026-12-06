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

// Reading and writing the data folder is shared with the `records` command-line tool.
const core = require('./core/store.js');

// Everything the app stores lives in this one plain folder.
const DATA_DIR = core.dataDir();
const BACKUP_EVERY_MS = 10 * 60 * 1000;
const USER_RE = /^[A-Za-z0-9_-]{2,24}$/;
const CODE_RE = /^\d{4}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_RESET_TRIES = 5;
const RESET_LOCK_MS = 5 * 60 * 1000;

let win = null;
let currentUser = null;
let watcher = null;
let watchTimer = null;
let lastWritten = '';          // the projects file as we last wrote or read it
let lastSettingsWritten = '';  // same for the settings file
let knownRevision = 0;         // revision of the projects the page is showing
let lastBackup = 0;

// ---------- small file helpers ----------
const readJson = core.readJson;
const writeJson = core.writeJson;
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
    const send = (channel, payload) => {
      if (win && !win.isDestroyed() && currentUser === user) win.webContents.send(channel, payload);
    };
    const checkProjects = () => {
      let text;
      try { text = fs.readFileSync(projectsFile(user), 'utf8'); } catch (e) { return; }
      if (text === lastWritten) return; // our own save
      let data;
      try { data = JSON.parse(text); } catch (e) { return; } // mid-write, wait for the next event
      const list = Array.isArray(data) ? data : data && data.projects;
      if (!Array.isArray(list)) return;
      lastWritten = text;
      knownRevision = Number.isInteger(data.revision) ? data.revision : 0;
      send('projects:changed', list);
    };
    const checkSettings = () => {
      let text;
      try { text = fs.readFileSync(settingsFile(user), 'utf8'); } catch (e) { return; }
      if (text === lastSettingsWritten) return;
      let data;
      try { data = JSON.parse(text); } catch (e) { return; }
      lastSettingsWritten = text;
      send('settings:changed', data);
    };
    watcher = fs.watch(userDir(user), (_event, filename) => {
      if (filename !== 'projects.json' && filename !== 'settings.json') return;
      clearTimeout(watchTimer);
      watchTimer = setTimeout(() => { checkProjects(); checkSettings(); }, 250);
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
function readProjectsNow() {
  try { lastWritten = fs.readFileSync(projectsFile(currentUser), 'utf8'); } catch (e) { lastWritten = ''; }
  const loaded = core.loadProjects(currentUser);
  knownRevision = loaded.revision;
  return loaded.projects;
}

ipcMain.handle('projects:load', () => (currentUser ? readProjectsNow() : []));

ipcMain.handle('projects:save', (_e, projects) => {
  if (!currentUser || !Array.isArray(projects)) return { ok: false };
  try {
    const due = Date.now() - lastBackup > BACKUP_EVERY_MS;
    const saved = core.saveProjects(currentUser, projects, { expectedRevision: knownRevision, backup: due });
    if (due) lastBackup = Date.now();
    lastWritten = saved.text;
    knownRevision = saved.revision;
    return { ok: true };
  } catch (e) {
    if (e.code === 'conflict') {
      // Something else (the command-line tool, an AI helper) saved first.
      // Show what is on disk instead of overwriting it.
      const list = readProjectsNow();
      if (win && !win.isDestroyed()) win.webContents.send('projects:changed', list);
      return { ok: false, conflict: true };
    }
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('settings:save', (_e, settings) => {
  if (!currentUser || !settings || typeof settings !== 'object') return { ok: false };
  try {
    lastSettingsWritten = core.withLock(currentUser, () => writeJson(settingsFile(currentUser), settings));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// ---------- AI helpers ----------
ipcMain.handle('agent:info', () => ({
  command: path.join(DATA_DIR, 'records.cmd'),
  guide: path.join(DATA_DIR, 'AGENTS.md')
}));

ipcMain.handle('log:read', (_e, limit) => (currentUser ? core.readLog(currentUser, Math.min(100, limit || 15)) : []));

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
// Put the `records` command and the guide for AI helpers in the data folder, so
// their location never changes even when the app itself is updated or moved.
function installAgentTools() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    // The command-line tool is this same program run as plain Node, so nothing extra needs installing.
    const script = app.isPackaged
      ? path.join(process.resourcesPath, 'app.asar.unpacked', 'cli', 'records.js')
      : path.join(__dirname, 'cli', 'records.js');
    const launcher = path.join(DATA_DIR, 'records.cmd');
    fs.writeFileSync(launcher, [
      '@echo off',
      'setlocal',
      'set ELECTRON_RUN_AS_NODE=1',
      'set "PR_DATA_DIR=%~dp0."',
      '"' + process.execPath + '" "' + script + '" %*',
      ''
    ].join('\r\n'), 'utf8');
    const guide = fs.readFileSync(path.join(__dirname, 'resources', 'AGENTS.md'), 'utf8')
      .split('{{COMMAND}}').join(launcher)
      .split('{{DATA}}').join(DATA_DIR);
    fs.writeFileSync(path.join(DATA_DIR, 'AGENTS.md'), guide, 'utf8');
  } catch (e) { /* these are a convenience, never block startup on them */ }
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
    installAgentTools();
    const saved = readJson(sessionFile(), null);
    const key = saved && findUser(loadAccounts(), saved.user);
    if (key) startSession(key);
    createWindow();
  });
  app.on('window-all-closed', () => { stopWatching(); app.quit(); });
}
