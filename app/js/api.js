/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// PR.api is the only way the page touches stored data.
// Desktop app: talks to main.js, which reads and writes real files.
// Browser preview (npm run web): the same calls backed by localStorage.
// The future web app replaces this one file with calls to a server.
(function (PR) {
  const native = window.prNative;

  if (native) {
    const call = function () { return native.invoke.apply(native, arguments); };
    PR.api = {
      native: true,
      supportsFiles: true,
      listAccounts: function () { return call('accounts:list'); },
      createAccount: function (d) { return call('accounts:create', d); },
      login: function (u, p) { return call('accounts:login', u, p); },
      logout: function () { return call('accounts:logout'); },
      resetAccount: function (d) { return call('accounts:reset', d); },
      getSession: function () { return call('session:get'); },
      loadProjects: function () { return call('projects:load'); },
      saveProjects: function (list) { return call('projects:save', list); },
      saveSettings: function (s) { return call('settings:save', s); },
      addFiles: function (id) { return call('files:add', id); },
      openFile: function (id, file) { return call('files:open', id, file); },
      removeFile: function (id, file) { return call('files:remove', id, file); },
      removeProjectFiles: function (id) { return call('files:removeProject', id); },
      exportBackup: function (text, name) { return call('backup:export', text, name); },
      importBackup: function () { return call('backup:import'); },
      openDataFolder: function () { return call('data:openFolder'); },
      openExternal: function (url) { return call('link:open', url); },
      onProjectsChanged: function (cb) { native.onProjectsChanged(cb); },
      onSettingsChanged: function (cb) { native.onSettingsChanged(cb); },
      agentInfo: function () { return call('agent:info'); },
      readLog: function (limit) { return call('log:read', limit); }
    };
    return;
  }

  // ---------- browser fallback ----------
  const get = function (key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  };
  const set = function (key, value) { localStorage.setItem(key, JSON.stringify(value)); };
  const USER_RE = /^[A-Za-z0-9_-]{2,24}$/;

  async function hash(secret, salt) {
    const bytes = new TextEncoder().encode(salt + ':' + secret);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  const salt = function () { return PR.uid('') + PR.uid(''); };
  const find = function (accounts, name) {
    const low = String(name || '').toLowerCase();
    return Object.keys(accounts).find(function (k) { return k.toLowerCase() === low; }) || null;
  };
  const check = function (username, password) {
    if (!USER_RE.test(username || '')) return 'Usernames are 2 to 24 letters, numbers, dashes or underscores.';
    if (typeof password !== 'string' || password.length < 4) return 'Passwords need at least 4 characters.';
    return null;
  };
  const session = function () {
    const user = get('pr2:session', null);
    if (!user) return null;
    return { user: user, settings: get('pr2:u:' + user + ':settings', null), filesBase: '', dataDir: 'this browser' };
  };

  PR.api = {
    native: false,
    supportsFiles: false,
    listAccounts: async function () { return Object.keys(get('pr2:accounts', {})); },
    createAccount: async function (d) {
      const problem = check(d.username, d.password);
      if (problem) return { ok: false, error: problem };
      if (!/^\d{4}$/.test(d.code || '')) return { ok: false, error: 'The reset code must be exactly 4 digits.' };
      const accounts = get('pr2:accounts', {});
      if (find(accounts, d.username)) return { ok: false, error: 'That username is already taken on this computer.' };
      const s1 = salt(), s2 = salt();
      accounts[d.username] = { salt: s1, hash: await hash(d.password, s1), codeSalt: s2, codeHash: await hash(d.code, s2) };
      set('pr2:accounts', accounts);
      if (d.settings) set('pr2:u:' + d.username + ':settings', d.settings);
      set('pr2:session', d.username);
      return { ok: true, session: session() };
    },
    login: async function (username, password) {
      const accounts = get('pr2:accounts', {});
      const key = find(accounts, username);
      if (!key || (await hash(password, accounts[key].salt)) !== accounts[key].hash) {
        return { ok: false, error: 'That username and password do not match.' };
      }
      set('pr2:session', key);
      return { ok: true, session: session() };
    },
    logout: async function () { localStorage.removeItem('pr2:session'); return { ok: true }; },
    resetAccount: async function (d) {
      const accounts = get('pr2:accounts', {});
      const key = find(accounts, d.username);
      if (!key) return { ok: false, error: 'No account with that username.' };
      const acct = accounts[key];
      if ((await hash(d.code, acct.codeSalt)) !== acct.codeHash) return { ok: false, error: 'That reset code is not right.' };
      const newName = (d.newUsername || key).trim();
      const problem = check(newName, d.newPassword);
      if (problem) return { ok: false, error: problem };
      const clash = find(accounts, newName);
      if (clash && clash !== key) return { ok: false, error: 'That username is already taken on this computer.' };
      if (newName !== key) {
        ['projects', 'settings'].forEach(function (part) {
          const old = localStorage.getItem('pr2:u:' + key + ':' + part);
          if (old != null) localStorage.setItem('pr2:u:' + newName + ':' + part, old);
          localStorage.removeItem('pr2:u:' + key + ':' + part);
        });
        delete accounts[key];
        accounts[newName] = acct;
      }
      acct.salt = salt();
      acct.hash = await hash(d.newPassword, acct.salt);
      set('pr2:accounts', accounts);
      return { ok: true, username: newName };
    },
    getSession: async function () { return session(); },
    loadProjects: async function () { const s = session(); return s ? get('pr2:u:' + s.user + ':projects', []) : []; },
    saveProjects: async function (list) { const s = session(); if (s) set('pr2:u:' + s.user + ':projects', list); return { ok: !!s }; },
    saveSettings: async function (settings) { const s = session(); if (s) set('pr2:u:' + s.user + ':settings', settings); return { ok: !!s }; },
    addFiles: async function () { return []; },
    openFile: async function () { return { ok: false }; },
    removeFile: async function () { return { ok: true }; },
    removeProjectFiles: async function () { return { ok: true }; },
    exportBackup: async function (text, name) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = name;
      a.click();
      return { ok: true, path: name };
    },
    importBackup: function () {
      return new Promise(function (resolve) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.txt';
        input.addEventListener('change', function () {
          if (!input.files[0]) return resolve(null);
          input.files[0].text().then(resolve, function () { resolve(null); });
        });
        input.addEventListener('cancel', function () { resolve(null); });
        input.click();
      });
    },
    openDataFolder: async function () { return ''; },
    openExternal: async function (url) {
      if (/^(https?:|mailto:)/i.test(url)) window.open(url, '_blank', 'noopener');
      return { ok: true };
    },
    onProjectsChanged: function () { /* nothing else edits localStorage */ },
    onSettingsChanged: function () { /* same */ },
    agentInfo: async function () { return null; },
    readLog: async function () { return []; }
  };
})(window.PR);
