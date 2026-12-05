/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';
window.PR = window.PR || {};

(function (PR) {
  // The one place the running app keeps what it knows.
  PR.state = {
    user: null, settings: null, projects: [],
    view: 'active',        // 'active' or 'records'
    search: '', priority: 'all',
    focusId: null, detailId: null,
    expanded: new Set(),   // rows opened in the minimalist list
    filesBase: '', dataDir: ''
  };

  PR.uid = function (prefix) {
    return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };

  // ---------- building the page without HTML strings ----------
  const PROPS = new Set(['checked', 'disabled', 'value', 'hidden', 'selected', 'open', 'required']);

  function append(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) kid.forEach((k) => append(el, k));
    else el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }

  PR.h = function (tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        const v = attrs[key];
        if (v == null || v === false) continue;
        if (key === 'class') el.className = v;
        else if (key === 'text') el.textContent = v;
        else if (key === 'dataset') Object.assign(el.dataset, v);
        else if (key.slice(0, 2) === 'on') el.addEventListener(key.slice(2), v);
        else if (PROPS.has(key)) el[key] = v;
        else el.setAttribute(key, v === true ? '' : v);
      }
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  };
  const h = PR.h;

  PR.select = function (attrs, options, value) {
    const el = h('select', attrs, options.map((o) => h('option', { value: o[0], text: o[1] })));
    el.value = value;
    return el;
  };

  PR.field = function (label, control, hint) {
    if (!control.id) control.id = PR.uid('f');
    return h('div', { class: 'field' },
      h('label', { for: control.id, text: label }),
      control,
      hint ? h('p', { class: 'hint', text: hint }) : null);
  };

  // ---------- toast, dialogs ----------
  let toastTimer = null;
  PR.toast = function (message) {
    const el = document.getElementById('toast');
    el.textContent = message;
    try { el.hidePopover(); } catch (e) { /* was not open */ }
    try { el.showPopover(); } catch (e) { /* popover unsupported: still visible via class */ }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      try { el.hidePopover(); } catch (e) { /* ignore */ }
    }, 2800);
  };

  PR.dialog = function (opts) {
    const el = h('dialog', { class: 'dlg ' + (opts.className || ''), 'aria-label': opts.title });
    const body = h('div', { class: 'dlg-body' });
    // Clean up straight away instead of waiting for the browser's 'close' event,
    // so a closed dialog can never be clicked or found again.
    let finished = false;
    const finish = function () {
      if (finished) return;
      finished = true;
      el.remove();
      if (opts.onClose) opts.onClose();
    };
    const api = { el: el, body: body, close: function () { if (el.open) el.close(); finish(); } };
    el.append(
      h('header', { class: 'dlg-head' },
        h('h2', { text: opts.title }),
        opts.noClose ? null : h('button', { class: 'btn ghost icon', type: 'button', 'aria-label': 'Close', onclick: api.close }, '✕')),
      body);
    el.addEventListener('close', finish);
    if (opts.lockEsc) el.addEventListener('cancel', function (e) { e.preventDefault(); });
    document.body.append(el);
    el.showModal();
    return api;
  };

  PR.confirm = function (opts) {
    return new Promise(function (resolve) {
      let answer = false;
      const d = PR.dialog({ title: opts.title, className: 'small', onClose: function () { resolve(answer); } });
      d.body.append(
        h('p', { text: opts.message }),
        h('div', { class: 'dlg-actions' },
          h('button', { class: 'btn', type: 'button', onclick: d.close }, opts.cancel || 'Cancel'),
          h('button', { class: 'btn ' + (opts.danger ? 'danger' : 'primary'), type: 'button', onclick: function () { answer = true; d.close(); } }, opts.ok || 'OK')));
    });
  };

  PR.choose = function (opts) {
    return new Promise(function (resolve) {
      let answer = null;
      const d = PR.dialog({ title: opts.title, className: 'small', onClose: function () { resolve(answer); } });
      d.body.append(
        h('p', { text: opts.message }),
        h('div', { class: 'stack' }, opts.options.map(function (o) {
          return h('button', { class: 'btn', type: 'button', onclick: function () { answer = o[0]; d.close(); } }, o[1]);
        })));
    });
  };

  // ---------- dates ----------
  PR.parseDay = function (s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], m[2] - 1, +m[3]) : null;
  };

  PR.deadlineInfo = function (s) {
    const d = PR.parseDay(s);
    if (!d) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((d - today) / 864e5);
    const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const plural = function (n) { return n === 1 ? '' : 's'; };
    if (days < 0) return { label: 'Overdue by ' + -days + ' day' + plural(-days), state: 'late', date: date };
    if (days === 0) return { label: 'Due today', state: 'soon', date: date };
    if (days <= 7) return { label: 'Due in ' + days + ' day' + plural(days), state: 'soon', date: date };
    return { label: 'Due ' + date, state: 'ok', date: date };
  };

  // ---------- project shape ----------
  // Accepts anything roughly project-shaped (old data, hand edits, agent edits)
  // and returns a complete, safe project.
  function str(v) { return v == null ? '' : String(v); }
  function list(v) { return Array.isArray(v) ? v : []; }

  function normalizeStep(raw, prefix) {
    if (typeof raw === 'string') raw = { text: raw };
    if (!raw || typeof raw !== 'object') return null;
    return { id: str(raw.id) || PR.uid(prefix), text: str(raw.text), done: !!raw.done };
  }

  PR.normalizeProject = function (raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const now = new Date().toISOString();
    const tasks = list(raw.tasks).map(function (t) {
      const step = normalizeStep(t, 't');
      if (!step) return null;
      step.subtasks = list(t && t.subtasks).map(function (s) { return normalizeStep(s, 's'); })
        .filter(function (s) { return s && s.text; });
      return step.text || step.subtasks.length ? step : null;
    }).filter(Boolean);

    return {
      id: str(raw.id).replace(/[^A-Za-z0-9_-]/g, '') || PR.uid('p'),
      name: str(raw.name) || 'Untitled project',
      description: str(raw.description),
      priority: ['High', 'Medium', 'Low'].indexOf(raw.priority) >= 0 ? raw.priority : 'Medium',
      deadline: PR.parseDay(raw.deadline) ? raw.deadline : '',
      status: raw.status === 'archived' ? 'archived' : 'active',
      createdAt: str(raw.createdAt) || now,
      updatedAt: str(raw.updatedAt) || now,
      tasks: tasks,
      notes: str(raw.notes),
      links: list(raw.links).map(function (l) {
        if (typeof l === 'string') l = { url: l };
        if (!l || !l.url) return null;
        return { id: str(l.id) || PR.uid('l'), label: str(l.label), url: str(l.url) };
      }).filter(Boolean),
      fields: list(raw.fields).map(function (f) {
        if (!f || !f.name) return null;
        return { id: str(f.id) || PR.uid('f'), name: str(f.name), value: str(f.value) };
      }).filter(Boolean),
      files: list(raw.files).map(function (f) {
        if (!f || !f.file) return null;
        return { id: str(f.id) || PR.uid('a'), name: str(f.name) || str(f.file), file: str(f.file), size: +f.size || 0, addedAt: str(f.addedAt) || now };
      }).filter(Boolean)
    };
  };

  // Projects from the original website version (ticks stored by position).
  PR.fromLegacy = function (p) {
    p = p || {};
    const checked = list(p.checkedTasks).map(String);
    const tasks = list(p.tasks).map(function (t, i) {
      const isObj = t && typeof t === 'object';
      return {
        text: isObj ? t.text : t,
        done: checked.indexOf('t-' + i) >= 0,
        subtasks: list(isObj && t.subtasks).map(function (s, j) {
          return { text: s, done: checked.indexOf('s-' + i + '-' + j) >= 0 };
        })
      };
    });
    const created = typeof p.id === 'number' && p.id > 0 ? new Date(p.id).toISOString() : undefined;
    return PR.normalizeProject({
      id: 'p' + p.id, name: p.name, description: p.description, priority: p.priority,
      deadline: p.deadline, status: p.status, createdAt: created, updatedAt: created, tasks: tasks
    });
  };

  // Reads a new .json backup or an original project_records_backup.txt.
  PR.parseBackup = function (text) {
    let s = str(text);
    if (s.indexOf('SYSTEM RESTORE DATA') >= 0) {
      const bar = '==================================================';
      s = s.slice(s.lastIndexOf(bar) + bar.length);
    }
    const data = JSON.parse(s.trim());
    if (!data || typeof data !== 'object') throw new Error('Not a backup');
    if (Array.isArray(data.projects)) return { kind: 'v2', projects: data.projects.map(PR.normalizeProject) };
    const users = {};
    Object.keys(data).forEach(function (name) {
      if (data[name] && Array.isArray(data[name].projects)) users[name] = data[name].projects.map(PR.fromLegacy);
    });
    if (!Object.keys(users).length) throw new Error('Not a backup');
    return { kind: 'legacy', users: users };
  };
})(window.PR);
