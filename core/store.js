/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// The one place that reads and writes the data folder.
// The desktop app and the `records` command-line tool both go through here, so
// every change gets the same protection: a lock, a revision check, a backup,
// and a file swap that never leaves half a file behind.
const fs = require('fs');
const path = require('path');
const os = require('os');
const shape = require('../app/js/shape.js');

const KEEP_BACKUPS = 30;

function dataDir() {
  const d = process.env.PR_DATA_DIR;
  return d ? path.resolve(d.replace(/["\\/]+$/, '')) : path.join(os.homedir(), 'ProjectRecords');
}
const userDir = (u) => path.join(dataDir(), 'users', u);
const projectsFile = (u) => path.join(userDir(u), 'projects.json');
const settingsFile = (u) => path.join(userDir(u), 'settings.json');
const logFile = (u) => path.join(userDir(u), 'changes.log');
const backupsDir = (u) => path.join(userDir(u), 'backups');

function fail(code, message, extra) {
  const e = new Error(message);
  e.code = code;
  return Object.assign(e, extra);
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

// Write to a temporary file, then swap it in. On Windows the swap can be refused
// for a moment while antivirus or a sync tool has the file open, so retry briefly.
function writeJson(file, data) {
  const text = JSON.stringify(data, null, 2);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  let last;
  for (let i = 0; i < 8; i++) {
    try { fs.renameSync(tmp, file); return text; } catch (e) {
      last = e;
      if (['EPERM', 'EACCES', 'EBUSY'].indexOf(e.code) < 0) break;
      sleep(40 * (i + 1));
    }
  }
  try { fs.unlinkSync(tmp); } catch (e) { /* nothing to clean up */ }
  throw last;
}

// Only one writer at a time per person, across the app and the command-line tool.
function withLock(user, fn) {
  const lock = path.join(userDir(user), '.lock');
  fs.mkdirSync(userDir(user), { recursive: true });
  const started = Date.now();
  for (;;) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let age = 0;
      try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch (gone) { continue; }
      if (age > 10000) { try { fs.unlinkSync(lock); } catch (gone) { /* someone else cleared it */ } continue; }
      if (Date.now() - started > 4000) throw fail('busy', 'Project Records is busy saving. Try again in a moment.');
      sleep(50);
    }
  }
  try { return fn(); } finally { try { fs.unlinkSync(lock); } catch (e) { /* already gone */ } }
}

function loadProjects(user) {
  const data = readJson(projectsFile(user), null);
  const projects = Array.isArray(data) ? data : data && data.projects;
  return {
    revision: data && Number.isInteger(data.revision) ? data.revision : 0,
    projects: Array.isArray(projects) ? projects : []
  };
}

function backup(user) {
  const src = projectsFile(user);
  if (!fs.existsSync(src)) return;
  const dir = backupsDir(user);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(src, path.join(dir, 'projects-' + stamp + '.json'));
  const old = fs.readdirSync(dir).filter((f) => /^projects-.*\.json$/.test(f)).sort();
  old.slice(0, Math.max(0, old.length - KEEP_BACKUPS)).forEach((f) => {
    try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* keep going */ }
  });
}

function writeProjects(user, revision, projects) {
  return writeJson(projectsFile(user), { version: 2, revision: revision, updatedAt: new Date().toISOString(), projects: projects });
}

// Used by the app: replace the whole list, but only if nothing changed underneath.
function saveProjects(user, projects, opts) {
  opts = opts || {};
  return withLock(user, () => {
    const current = loadProjects(user);
    if (opts.expectedRevision != null && current.revision !== opts.expectedRevision) {
      throw fail('conflict', 'The projects changed since they were last read.', { revision: current.revision });
    }
    if (opts.backup) backup(user);
    const revision = current.revision + 1;
    return { revision: revision, text: writeProjects(user, revision, projects) };
  });
}

// Used by the command-line tool: read, change and write in one locked step.
// `change` receives the normalized list and returns { projects?, data, log }.
function mutateProjects(user, change, opts) {
  opts = opts || {};
  return withLock(user, () => {
    const current = loadProjects(user);
    const result = change(current.projects.map(shape.normalizeProject)) || {};
    if (opts.dryRun || !result.projects) return { revision: current.revision, data: result.data, written: false };
    backup(user);
    const revision = current.revision + 1;
    writeProjects(user, revision, result.projects);
    if (result.log) appendLog(user, Object.assign({ actor: opts.actor || 'command-line' }, result.log));
    return { revision: revision, data: result.data, written: true };
  });
}

function mutateSettings(user, change, opts) {
  opts = opts || {};
  return withLock(user, () => {
    const settings = readJson(settingsFile(user), {}) || {};
    const result = change(settings) || {};
    if (opts.dryRun || !result.write) return { data: result.data, written: false };
    writeJson(settingsFile(user), settings);
    if (result.log) appendLog(user, Object.assign({ actor: opts.actor || 'command-line' }, result.log));
    return { data: result.data, written: true };
  });
}

// One line of JSON per change, so it is easy to read back and never rewritten.
function appendLog(user, entry) {
  const line = JSON.stringify(Object.assign({ time: new Date().toISOString() }, entry)) + '\n';
  fs.mkdirSync(userDir(user), { recursive: true });
  fs.appendFileSync(logFile(user), line, 'utf8');
}

function readLog(user, limit) {
  let text = '';
  try { text = fs.readFileSync(logFile(user), 'utf8'); } catch (e) { return []; }
  const entries = text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
  return entries.slice(-Math.max(1, limit || 20)).reverse();
}

function listUsers() {
  const a = readJson(path.join(dataDir(), 'accounts.json'), null);
  return a && a.users && typeof a.users === 'object' ? Object.keys(a.users) : [];
}
function sessionUser() {
  const s = readJson(path.join(dataDir(), 'session.json'), null);
  return s && typeof s.user === 'string' ? s.user : null;
}

module.exports = {
  dataDir, userDir, projectsFile, settingsFile, logFile, backupsDir,
  readJson, writeJson, withLock, loadProjects, saveProjects, mutateProjects, mutateSettings,
  appendLog, readLog, listUsers, sessionUser, fail
};
