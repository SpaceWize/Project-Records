/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// The shape of a project and a to-do. Used by the page (as PR.*) and by the
// desktop side and the command-line tool (as a Node module), so all three
// agree on what valid data looks like.
(function (root) {
  function uid(prefix) {
    return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function isDay(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return false;
    const d = new Date(+m[1], m[2] - 1, +m[3]);
    return d.getMonth() === m[2] - 1 && d.getDate() === +m[3];
  }
  function str(v) { return v == null ? '' : String(v); }
  function list(v) { return Array.isArray(v) ? v : []; }

  const PRIORITIES = ['High', 'Medium', 'Low'];
  const STATUSES = ['active', 'archived', 'trashed'];

  function normalizeStep(raw, prefix) {
    if (typeof raw === 'string') raw = { text: raw };
    if (!raw || typeof raw !== 'object') return null;
    return { id: str(raw.id) || uid(prefix), text: str(raw.text), done: !!raw.done };
  }

  // Accepts anything roughly project-shaped (old data, hand edits, agent edits)
  // and returns a complete, safe project.
  function normalizeProject(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const now = new Date().toISOString();
    const tasks = list(raw.tasks).map(function (t) {
      const step = normalizeStep(t, 't');
      if (!step) return null;
      step.subtasks = list(t && t.subtasks).map(function (s) { return normalizeStep(s, 's'); })
        .filter(function (s) { return s && s.text; });
      return step.text || step.subtasks.length ? step : null;
    }).filter(Boolean);

    const project = {
      id: str(raw.id).replace(/[^A-Za-z0-9_-]/g, '') || uid('p'),
      name: str(raw.name) || 'Untitled project',
      description: str(raw.description),
      priority: PRIORITIES.indexOf(raw.priority) >= 0 ? raw.priority : 'Medium',
      deadline: isDay(raw.deadline) ? raw.deadline : '',
      status: STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'active',
      createdAt: str(raw.createdAt) || now,
      updatedAt: str(raw.updatedAt) || now,
      tasks: tasks,
      notes: str(raw.notes),
      links: list(raw.links).map(function (l) {
        if (typeof l === 'string') l = { url: l };
        if (!l || !l.url) return null;
        return { id: str(l.id) || uid('l'), label: str(l.label), url: str(l.url) };
      }).filter(Boolean),
      fields: list(raw.fields).map(function (f) {
        if (!f || !f.name) return null;
        return { id: str(f.id) || uid('f'), name: str(f.name), value: str(f.value) };
      }).filter(Boolean),
      files: list(raw.files).map(function (f) {
        if (!f || !f.file) return null;
        return { id: str(f.id) || uid('a'), name: str(f.name) || str(f.file), file: str(f.file), size: +f.size || 0, addedAt: str(f.addedAt) || now };
      }).filter(Boolean)
    };
    if (project.status === 'trashed') project.trashedAt = str(raw.trashedAt) || now;
    return project;
  }

  function normalizeTodos(raw) {
    return list(raw).map(function (t) {
      if (typeof t === 'string') t = { text: t };
      if (!t || !t.text) return null;
      return { id: str(t.id) || uid('d'), text: str(t.text), done: !!t.done };
    }).filter(Boolean);
  }

  const api = {
    uid: uid, isDay: isDay, PRIORITIES: PRIORITIES, STATUSES: STATUSES,
    normalizeProject: normalizeProject, normalizeTodos: normalizeTodos
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PR = root.PR || {};
    root.PR.normalizeProject = normalizeProject;
    root.PR.normalizeTodos = normalizeTodos;
  }
})(typeof window !== 'undefined' ? window : null);
