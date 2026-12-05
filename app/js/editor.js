/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// The New project / Edit project dialog, plus the first-project tour that runs inside it.
(function (PR) {
  const h = PR.h;
  const S = PR.state;

  function xBtn(label, onclick) {
    return h('button', { class: 'btn ghost icon', type: 'button', 'aria-label': label, title: label, onclick: onclick }, '✕');
  }

  PR.openEditor = function (id, opts) {
    opts = opts || {};
    const existing = id ? PR.findProject(id) : null;
    // Work on a copy so Cancel really cancels.
    const d = existing ? JSON.parse(JSON.stringify(existing)) : PR.normalizeProject({ name: '', priority: 'Medium' });
    if (!existing) d.name = '';
    if (!d.tasks.length) d.tasks.push({ id: PR.uid('t'), text: '', done: false, subtasks: [] });

    const vanilla = S.settings.style === 'vanilla';
    const dlg = PR.dialog({ title: existing ? 'Edit project' : (vanilla ? 'Create Project Blueprint' : 'New project'), className: 'editor', lockEsc: true, noClose: true });
    const error = h('p', { class: 'error', role: 'alert', hidden: true });

    const bind = function (obj, key, attrs) {
      return h('input', Object.assign({ type: 'text', value: obj[key], oninput: function (e) { obj[key] = e.target.value; } }, attrs));
    };

    const name = bind(d, 'name', { id: 'f-name', placeholder: 'e.g. Build the garden shed', maxlength: 120 });
    const desc = h('textarea', { id: 'f-desc', rows: 3, placeholder: 'What is this about?', oninput: function (e) { d.description = e.target.value; } });
    desc.value = d.description;
    const deadline = h('input', { type: 'date', id: 'f-deadline', value: d.deadline, oninput: function (e) { d.deadline = e.target.value; } });
    const priority = PR.select({ id: 'f-priority', onchange: function (e) { d.priority = e.target.value; } },
      [['Low', 'Low'], ['Medium', 'Medium'], ['High', 'High']], d.priority);
    const notes = h('textarea', { id: 'f-notes', rows: 3, placeholder: 'Anything you want to remember', oninput: function (e) { d.notes = e.target.value; } });
    notes.value = d.notes;

    // ----- tasks -----
    const tasksBox = h('div', { class: 'rows' });
    function addTask(afterTask) {
      const t = { id: PR.uid('t'), text: '', done: false, subtasks: [] };
      const at = afterTask ? d.tasks.indexOf(afterTask) + 1 : d.tasks.length;
      d.tasks.splice(at, 0, t);
      drawTasks(t.id);
    }
    function drawTasks(focusId) {
      tasksBox.replaceChildren.apply(tasksBox, d.tasks.map(function (t) {
        return h('div', { class: 'task-edit' },
          h('div', { class: 'line' },
            bind(t, 'text', {
              placeholder: 'Task', 'aria-label': 'Task', maxlength: 300, dataset: { id: t.id },
              onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); addTask(t); } }
            }),
            h('button', {
              class: 'btn small', type: 'button',
              onclick: function () { const s = { id: PR.uid('s'), text: '', done: false }; t.subtasks.push(s); drawTasks(s.id); }
            }, '+ Sub-task'),
            xBtn('Remove task', function () { d.tasks = d.tasks.filter(function (x) { return x !== t; }); drawTasks(); })),
          t.subtasks.map(function (s) {
            return h('div', { class: 'line sub' },
              h('span', { class: 'arrow', 'aria-hidden': 'true' }, '↳'),
              bind(s, 'text', { placeholder: 'Sub-task', 'aria-label': 'Sub-task', maxlength: 300, dataset: { id: s.id } }),
              xBtn('Remove sub-task', function () { t.subtasks = t.subtasks.filter(function (x) { return x !== s; }); drawTasks(); }));
          }));
      }));
      if (focusId) { const el = tasksBox.querySelector('[data-id="' + focusId + '"]'); if (el) el.focus(); }
    }
    drawTasks();

    // ----- links -----
    const linksBox = h('div', { class: 'rows' });
    function drawLinks(focusId) {
      linksBox.replaceChildren.apply(linksBox, d.links.map(function (l) {
        return h('div', { class: 'line' },
          bind(l, 'label', { placeholder: 'Name', 'aria-label': 'Link name', maxlength: 80, dataset: { id: l.id } }),
          bind(l, 'url', { placeholder: 'https://…', 'aria-label': 'Link address', maxlength: 2000 }),
          xBtn('Remove link', function () { d.links = d.links.filter(function (x) { return x !== l; }); drawLinks(); }));
      }));
      if (focusId) { const el = linksBox.querySelector('[data-id="' + focusId + '"]'); if (el) el.focus(); }
    }
    drawLinks();

    // ----- custom fields -----
    const known = new Set();
    S.projects.forEach(function (p) { p.fields.forEach(function (f) { known.add(f.name); }); });
    const suggestions = h('datalist', { id: 'field-names' }, Array.from(known).map(function (n) { return h('option', { value: n }); }));
    const fieldsBox = h('div', { class: 'rows' });
    function drawFields(focusId) {
      fieldsBox.replaceChildren.apply(fieldsBox, d.fields.map(function (f) {
        return h('div', { class: 'line' },
          bind(f, 'name', { placeholder: 'Field, e.g. Budget', 'aria-label': 'Field name', maxlength: 60, list: 'field-names', dataset: { id: f.id } }),
          bind(f, 'value', { placeholder: 'Value', 'aria-label': 'Field value', maxlength: 300 }),
          xBtn('Remove field', function () { d.fields = d.fields.filter(function (x) { return x !== f; }); drawFields(); }));
      }));
      if (focusId) { const el = fieldsBox.querySelector('[data-id="' + focusId + '"]'); if (el) el.focus(); }
    }
    drawFields();

    function save() {
      d.name = d.name.trim();
      if (!d.name) {
        error.textContent = 'Give the project a name first.';
        error.hidden = false;
        name.focus();
        return;
      }
      d.description = d.description.trim();
      d.notes = d.notes.trim();
      d.tasks.forEach(function (t) {
        t.text = t.text.trim();
        t.subtasks = t.subtasks.filter(function (s) { s.text = s.text.trim(); return s.text; });
      });
      d.tasks = d.tasks.filter(function (t) { return t.text || t.subtasks.length; });
      d.tasks.forEach(function (t) { if (!t.text) t.text = 'Untitled task'; });
      d.links = d.links.filter(function (l) {
        l.label = l.label.trim();
        l.url = l.url.trim();
        if (l.url && !/^[a-z][a-z0-9+.-]*:/i.test(l.url)) l.url = 'https://' + l.url;
        return /^(https?:|mailto:)/i.test(l.url);
      });
      d.fields = d.fields.filter(function (f) { f.name = f.name.trim(); f.value = f.value.trim(); return f.name; });
      d.updatedAt = new Date().toISOString();

      if (existing) S.projects[S.projects.indexOf(existing)] = d;
      else S.projects.push(d);
      if (S.view === 'records' && d.status !== 'archived') S.view = 'active';
      dlg.close();
      PR.commit();
      PR.toast(existing ? 'Project updated.' : 'Project saved.');
      if (opts.onSaved) opts.onSaved(d);
    }

    const saveBtn = h('button', { class: 'btn primary', type: 'button', id: 'f-save', onclick: save }, vanilla ? 'Done' : existing ? 'Save changes' : 'Save project');

    dlg.body.append(
      error,
      h('div', { dataset: { tour: 'name' } }, PR.field('Project name', name)),
      PR.field('Description', desc),
      h('div', { class: 'group', dataset: { tour: 'tasks' } },
        h('span', { class: 'section-title', text: 'Tasks' }),
        tasksBox,
        h('button', { class: 'btn small', type: 'button', onclick: function () { addTask(null); } }, '+ Add task')),
      h('div', { class: 'two-col', dataset: { tour: 'when' } },
        PR.field('Deadline (optional)', deadline),
        PR.field('Importance', priority)),
      h('div', { dataset: { tour: 'extras' } },
        PR.field('Notes', notes),
        h('div', { class: 'group' },
          h('span', { class: 'section-title', text: 'Links' }),
          linksBox,
          h('button', { class: 'btn small', type: 'button', onclick: function () { const l = { id: PR.uid('l'), label: '', url: '' }; d.links.push(l); drawLinks(l.id); } }, '+ Add link')),
        h('div', { class: 'group' },
          h('span', { class: 'section-title', text: 'Custom fields' }),
          suggestions,
          fieldsBox,
          h('button', { class: 'btn small', type: 'button', onclick: function () { const f = { id: PR.uid('f'), name: '', value: '' }; d.fields.push(f); drawFields(f.id); } }, '+ Add field')),
        PR.api.supportsFiles ? h('p', { class: 'hint', text: 'Pictures and files are attached from the project itself, once it is saved.' }) : null),
      h('div', { class: 'dlg-actions' },
        h('button', { class: 'btn', type: 'button', onclick: function () { dlg.close(); } }, 'Cancel'),
        saveBtn));

    name.focus();
    return dlg;
  };

  // ---------- first-project tour ----------
  const STEPS = [
    ['name', 'Start with a name. It is the only thing a project needs.'],
    ['tasks', 'Break it into tasks. Press Enter for another one, or use "+ Sub-task" for smaller steps.'],
    ['when', 'A deadline and importance are optional. You can sort and filter by them later.'],
    ['extras', 'Notes, links and your own fields live here. Pictures and files can be attached after saving.'],
    ['save', 'When you are ready, save it. It appears on your board, where you tick tasks off.']
  ];

  PR.tour = {
    offer: async function () {
      const yes = await PR.confirm({
        title: 'You are in!',
        message: 'Would you like a quick tour of making your first project? It takes under a minute.',
        ok: 'Show me', cancel: 'No thanks'
      });
      S.settings.tutorialDone = true;
      PR.saveSettings();
      if (yes) PR.tour.start();
    },
    start: function () {
      const dlg = PR.openEditor(null);
      let at = 0;
      const text = h('p');
      const next = h('button', { class: 'btn small', type: 'button' }, 'Next');
      const bar = h('div', { class: 'tour-bar', role: 'status' }, text,
        h('button', { class: 'btn small', type: 'button', onclick: finish }, 'End tour'), next);
      function target(key) {
        return key === 'save' ? dlg.el.querySelector('#f-save') : dlg.el.querySelector('[data-tour="' + key + '"]');
      }
      function clear() { dlg.el.querySelectorAll('.tour-target').forEach(function (el) { el.classList.remove('tour-target'); }); }
      function finish() { clear(); bar.remove(); }
      function show() {
        clear();
        const el = target(STEPS[at][0]);
        if (el) { el.classList.add('tour-target'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        text.textContent = (at + 1) + ' of ' + STEPS.length + ': ' + STEPS[at][1];
        next.hidden = at === STEPS.length - 1;
      }
      next.addEventListener('click', function () { at++; show(); });
      dlg.body.append(bar);
      show();
    }
  };
})(window.PR);
