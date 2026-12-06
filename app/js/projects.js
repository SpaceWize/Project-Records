/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// The board: top bar, toolbar, and the four project layouts.
(function (PR) {
  const h = PR.h;
  const S = PR.state;
  const T = PR.theme;
  const IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
  const WEIGHT = { High: 3, Medium: 2, Low: 1 };
  const SORTS = [
    ['date-desc', 'Newest first'], ['date-asc', 'Oldest first'], ['priority', 'Priority, high to low'],
    ['alpha-asc', 'A to Z'], ['alpha-desc', 'Z to A'], ['deadline', 'Closest deadline']
  ];

  // ---------- facts about a project ----------
  function counts(p) {
    let total = 0, done = 0;
    p.tasks.forEach(function (t) {
      total++; if (t.done) done++;
      t.subtasks.forEach(function (s) { total++; if (s.done) done++; });
    });
    return { total: total, done: done };
  }
  function nextTask(p) {
    for (const t of p.tasks) {
      const sub = t.subtasks.find(function (s) { return !s.done; });
      if (!t.done || sub) return sub ? t.text + ' → ' + sub.text : t.text;
    }
    return null;
  }
  function find(id) { return S.projects.find(function (p) { return p.id === id; }); }

  // ---------- saving ----------
  PR.commit = function () {
    PR.api.saveProjects(S.projects).then(function (r) {
      if (r && r.conflict) PR.toast('Something else changed your projects at the same moment, so your last change was not saved. Please redo it.');
      else if (r && r.ok === false) PR.toast('Could not save. Your last change may be lost.');
    }, function () { PR.toast('Could not save. Your last change may be lost.'); });
    PR.renderProjects();
  };
  PR.saveSettings = function () { PR.api.saveSettings(S.settings); };
  function touch(p) { p.updatedAt = new Date().toISOString(); }

  // ---------- which projects to show ----------
  function visible() {
    const q = S.search.trim().toLowerCase();
    const wanted = S.view === 'records' ? 'archived' : 'active'; // trashed projects show only in Settings
    let list = S.projects.filter(function (p) { return p.status === wanted; });
    if (S.priority !== 'all') list = list.filter(function (p) { return p.priority === S.priority; });
    if (q) {
      list = list.filter(function (p) {
        const parts = [p.name, p.description, p.notes];
        p.tasks.forEach(function (t) { parts.push(t.text); t.subtasks.forEach(function (s) { parts.push(s.text); }); });
        p.fields.forEach(function (f) { parts.push(f.name, f.value); });
        p.links.forEach(function (l) { parts.push(l.label, l.url); });
        return parts.join('\n').toLowerCase().indexOf(q) >= 0;
      });
    }
    const far = '9999-12-31';
    const by = {
      'date-desc': function (a, b) { return b.createdAt.localeCompare(a.createdAt); },
      'date-asc': function (a, b) { return a.createdAt.localeCompare(b.createdAt); },
      'priority': function (a, b) { return WEIGHT[b.priority] - WEIGHT[a.priority]; },
      'alpha-asc': function (a, b) { return a.name.localeCompare(b.name); },
      'alpha-desc': function (a, b) { return b.name.localeCompare(a.name); },
      'deadline': function (a, b) { return (a.deadline || far).localeCompare(b.deadline || far); }
    };
    return list.sort(by[S.settings.sort] || by['date-desc']);
  }

  // ---------- frame ----------
  const isVanilla = function () { return S.settings.style === 'vanilla'; };

  // ---------- Vanilla: the original website's page, rebuilt ----------
  function renderVanillaShell() {
    const root = document.getElementById('root');
    root.className = 'app vanilla-shell';
    root.replaceChildren(h('div', { id: 'vanilla-head' }), h('main', { id: 'projects' }), h('div', { id: 'vanilla-foot' }), PR.todoDrawer());
    PR.renderProjects();
  }

  function renderVanillaChrome() {
    const head = document.getElementById('vanilla-head');
    const foot = document.getElementById('vanilla-foot');
    if (!head || !foot) return;
    const btn = function (label, onclick, extra) {
      return h('button', Object.assign({ class: 'btn', type: 'button', onclick: onclick }, extra), label);
    };

    if (S.view === 'records') {
      head.className = 'vault-head';
      head.replaceChildren(
        h('h1', { text: 'Project Records™ Vault' }),
        h('p', { text: 'Your archived blueprints, frozen exactly as they were.' }),
        btn('Return to active stash', function () { S.view = 'active'; PR.renderProjects(); }),
        h('hr'));
      foot.replaceChildren();
      return;
    }

    const dark = T.isDark(S.settings);
    const focusing = S.waitingFocus || S.focusId;
    head.className = '';
    head.replaceChildren(
      h('h1', { id: 'hi', text: 'Welcome, ' + S.user }),
      h('div', { class: 'vanilla-top' },
        btn(dark ? '☀️ Lab Mode' : '🌙 Cyber Mode', function () {
          S.settings.colors = Object.assign({}, dark ? T.VANILLA.light : T.VANILLA.dark);
          T.apply(S.settings); PR.saveSettings(); PR.renderProjects();
        }, { id: 'theme-toggle-btn' }),
        btn('Log Out', logout, { id: 'logout-btn', class: 'btn v-red' }),
        btn('Settings', function () { PR.openSettings(); }, { id: 'settings-btn' })),
      h('div', { class: 'vanilla-row' },
        h('h2', { text: 'Projects' }),
        btn('Add New Project', function () { PR.openEditor(null); }, { id: 'new-project-btn' }),
        btn(focusing ? '🔒 EXIT FOCUS' : 'FOCUS!!', function () {
          if (S.waitingFocus || S.focusId) { S.waitingFocus = false; S.focusId = null; }
          else { S.waitingFocus = true; PR.toast('Select a project Title to begin. To exit, click FOCUS!! again.'); }
          PR.renderProjects();
        }, { id: 'focus-mode-btn', class: 'btn' + (focusing ? ' v-red' : '') }),
        btn('Open records', function () { S.view = 'records'; PR.renderProjects(); }),
        h('div', { class: 'sort' },
          h('label', { for: 'project-sorter', text: 'Sort By:' }),
          PR.select({ id: 'project-sorter', onchange: function (e) { S.settings.sort = e.target.value; PR.saveSettings(); PR.renderProjects(); } }, [
            ['date-desc', 'Date Created (Newest First)'], ['date-asc', 'Date Created (Oldest First)'], ['priority', 'Priority (High to Low)'],
            ['alpha-asc', 'A to Z'], ['alpha-desc', 'Z to A'], ['deadline', 'Closest Deadline']
          ], S.settings.sort))));

    foot.replaceChildren(
      h('div', { class: 'vanilla-data' },
        btn('💾 Backup Data', function () { PR.exportData(); }, { class: 'btn v-green' }),
        btn('📂 Restore Data', function () { PR.importData(); }, { class: 'btn v-teal' })),
      h('footer', null,
        h('p', null, '🔒 ', h('strong', { text: 'Security Tip:' }),
          ' Sharing this computer with friends or siblings? Remember to click ', h('strong', { text: 'Log Out' }),
          ' before closing the app to freeze your records safely!'),
        h('p', { text: 'PROJECT RECORDS --- Copyright (©) 2026 [Space Wize Enterprise, By TheSpaceWize] --- All rights reserved.' })));
  }

  PR.renderShell = function () {
    if (isVanilla()) return renderVanillaShell();
    const root = document.getElementById('root');
    root.className = 'app';
    const search = h('input', {
      type: 'search', class: 'search', placeholder: 'Search projects…', 'aria-label': 'Search projects', value: S.search,
      oninput: function (e) { S.search = e.target.value; PR.renderProjects(); }
    });
    root.replaceChildren(
      h('header', { class: 'topbar' },
        h('div', { class: 'brand' },
          h('h1', { text: 'Project Records' }),
          h('p', { class: 'hello', text: 'Welcome, ' + S.user })),
        h('div', { class: 'top-actions' },
          h('button', { class: 'btn', type: 'button', id: 'settings-btn', onclick: function () { PR.openSettings(); } }, 'Settings'),
          h('button', { class: 'btn', type: 'button', id: 'logout-btn', onclick: logout }, 'Log out'))),
      h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'Project controls' },
        h('button', { class: 'btn primary', type: 'button', id: 'new-project-btn', onclick: function () { PR.openEditor(null); } }, '+ New project'),
        h('div', { class: 'seg', id: 'tabs' }),
        search,
        PR.select({ 'aria-label': 'Filter by priority', onchange: function (e) { S.priority = e.target.value; PR.renderProjects(); } },
          [['all', 'Any priority'], ['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low']], S.priority),
        PR.select({ 'aria-label': 'Sort projects', onchange: function (e) { S.settings.sort = e.target.value; PR.saveSettings(); PR.renderProjects(); } },
          SORTS, S.settings.sort),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Layout' }, T.LAYOUTS.map(function (l) {
          return h('button', {
            class: 'btn small', type: 'button', title: l[2], 'aria-pressed': String(S.settings.layout === l[0]),
            onclick: function () { S.settings.layout = l[0]; PR.saveSettings(); PR.renderShell(); }
          }, l[1].replace('Minimalist list', 'List').replace('Records boxes', 'Boxes'));
        }))),
      h('div', { id: 'focus-banner' }),
      h('main', { id: 'projects' }),
      PR.todoDrawer());
    PR.renderProjects();
  };

  async function logout() {
    await PR.api.logout();
    S.user = null; S.projects = []; S.focusId = null; S.detailId = null; S.search = ''; S.view = 'active';
    PR.auth.showLogin();
  }

  function renderTabs() {
    const box = document.getElementById('tabs');
    if (!box) return;
    const archived = S.projects.filter(function (p) { return p.status === 'archived'; }).length;
    const tab = function (view, label) {
      return h('button', {
        class: 'btn small', type: 'button', 'aria-pressed': String(S.view === view),
        onclick: function () { S.view = view; PR.renderProjects(); }
      }, label);
    };
    const active = S.projects.filter(function (p) { return p.status === 'active'; }).length;
    box.replaceChildren(tab('active', 'Active (' + active + ')'), tab('records', 'Records (' + archived + ')'));
  }

  function renderBanner() {
    const box = document.getElementById('focus-banner');
    const p = S.focusId && find(S.focusId);
    if (!p || p.status !== 'active') S.focusId = null;
    if (!box) return;
    if (!S.focusId) { box.replaceChildren(); return; }
    box.replaceChildren(h('div', { class: 'banner' },
      h('span', { text: 'Focus mode: ' + p.name }),
      h('button', { class: 'btn small', type: 'button', onclick: function () { S.focusId = null; PR.renderProjects(); } }, 'Exit focus')));
  }

  PR.renderProjects = function () {
    const box = document.getElementById('projects');
    if (!box) return;
    renderTabs();
    renderBanner();
    renderVanillaChrome();
    const list = visible();
    const layout = S.settings.layout;
    if (!list.length) {
      box.className = 'projects';
      box.replaceChildren(emptyState());
    } else {
      box.className = 'projects layout-' + layout;
      box.replaceChildren.apply(box, list.map(function (p) {
        return layout === 'list' ? row(p) : layout === 'records' ? tile(p) : card(p);
      }));
    }
    renderDetail();
  };

  function emptyState() {
    const filtering = S.search.trim() || S.priority !== 'all';
    if (filtering) return h('div', { class: 'empty' }, h('h2', { text: 'No matches' }), h('p', { text: 'No projects match your search or filter.' }));
    if (S.view === 'records') {
      return h('div', { class: 'empty' }, h('h2', { text: 'No records yet' }),
        h('p', { text: 'Projects you send to records are kept here, frozen exactly as they were.' }));
    }
    return h('div', { class: 'empty' }, h('h2', { text: 'Nothing here yet' }),
      h('p', { text: 'Start your first project and it will show up here.' }),
      h('button', { class: 'btn primary', type: 'button', onclick: function () { PR.openEditor(null); } }, '+ New project'));
  }

  // ---------- pieces of a project ----------
  function focusClass(p) {
    if (!S.focusId || S.view === 'records') return '';
    return p.id === S.focusId ? ' focused' : ' dim';
  }

  function badges(p) {
    const c = counts(p);
    const dl = PR.deadlineInfo(p.deadline);
    const frozen = p.status === 'archived';
    return h('div', { class: 'badges' },
      h('span', { class: 'badge prio-' + p.priority, text: p.priority + ' priority' }),
      dl ? h('span', { class: 'badge ' + (frozen ? '' : dl.state), title: dl.date, text: frozen ? 'Was due ' + dl.date : dl.label }) : null,
      c.total ? h('span', { class: 'badge' + (c.done === c.total ? ' done' : ''), text: c.done + ' of ' + c.total + ' done' }) : null);
  }

  function progress(p) {
    const c = counts(p);
    if (!c.total) return null;
    return h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Tasks done', 'aria-valuemin': 0, 'aria-valuemax': c.total, 'aria-valuenow': c.done },
      h('span', { style: 'width:' + Math.round((c.done / c.total) * 100) + '%' }));
  }

  function checkbox(p, step, frozen) {
    return h('label', null,
      h('input', {
        type: 'checkbox', checked: step.done, disabled: frozen,
        onchange: function (e) { step.done = e.target.checked; touch(p); PR.commit(); }
      }),
      h('span', { text: step.text }));
  }

  function taskList(p, frozen) {
    return h('ul', { class: 'tasks' }, p.tasks.map(function (t) {
      return h('li', { class: 'task' },
        checkbox(p, t, frozen),
        t.subtasks.length ? h('ul', { class: 'subtasks' }, t.subtasks.map(function (s) {
          return h('li', { class: 'task' }, checkbox(p, s, frozen));
        })) : null);
    }));
  }

  function quickAdd(p) {
    const input = h('input', { type: 'text', placeholder: 'Add a task and press Enter', 'aria-label': 'Add a task to ' + p.name, maxlength: 300 });
    return h('form', {
      class: 'quick-add',
      onsubmit: function (e) {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        p.tasks.push({ id: PR.uid('t'), text: text, done: false, subtasks: [] });
        touch(p);
        PR.commit();
        const again = document.querySelector('dialog[open] [data-project-id="' + p.id + '"] .quick-add input') ||
          document.querySelector('[data-project-id="' + p.id + '"] .quick-add input');
        if (again) again.focus();
      }
    }, input);
  }

  function fileList(p, frozen) {
    const items = p.files.map(function (f) {
      const open = function () {
        PR.api.openFile(p.id, f.file).then(function (r) { if (r && r.ok === false) PR.toast(r.error || 'Could not open that file.'); });
      };
      const opener = IMAGE.test(f.file)
        ? h('button', { class: 'thumb', type: 'button', title: f.name, 'aria-label': 'Open picture ' + f.name, onclick: open },
          h('img', { src: S.filesBase + encodeURIComponent(p.id) + '/' + encodeURIComponent(f.file), alt: '', loading: 'lazy' }))
        : h('button', { class: 'file-chip', type: 'button', title: f.name, 'aria-label': 'Open file ' + f.name, onclick: open }, f.name);
      return h('div', { class: 'file' }, opener,
        frozen ? null : h('button', {
          class: 'file-x', type: 'button', 'aria-label': 'Remove ' + f.name,
          onclick: async function () {
            const yes = await PR.confirm({ title: 'Remove this file?', message: '"' + f.name + '" will be removed from this project. The original you attached it from is not touched.', ok: 'Remove', danger: true });
            if (!yes) return;
            await PR.api.removeFile(p.id, f.file);
            p.files = p.files.filter(function (x) { return x !== f; });
            touch(p);
            PR.commit();
          }
        }, '✕'));
    });
    const add = frozen ? null : h('button', {
      class: 'btn small', type: 'button',
      onclick: async function () {
        const added = await PR.api.addFiles(p.id);
        if (!added || !added.length) return;
        p.files = p.files.concat(added);
        touch(p);
        PR.commit();
      }
    }, '+ Attach');
    return h('div', { class: 'files' }, items, add);
  }

  function section(title, content) {
    return h('div', null, h('div', { class: 'section-title', text: title }), content);
  }

  // Everything under the title: shared by cards, list rows and the detail view.
  function body(p) {
    const frozen = p.status === 'archived';
    const show = S.settings.sections;
    const out = [];
    if (p.description) out.push(h('div', { class: 'desc', text: p.description }));
    if (show.tasks) {
      if (p.tasks.length) out.push(taskList(p, frozen));
      if (!frozen && !isVanilla()) out.push(quickAdd(p)); // the original had no quick-add box
    }
    if (show.notes && p.notes) out.push(section('Notes', h('div', { class: 'notes-box', text: p.notes })));
    if (show.links && p.links.length) {
      out.push(section('Links', h('ul', { class: 'links' }, p.links.map(function (l) {
        return h('li', null, h('button', { class: 'link-btn', type: 'button', title: l.url, onclick: function () { PR.api.openExternal(l.url); } }, l.label || l.url));
      }))));
    }
    if (show.fields && p.fields.length) {
      out.push(h('dl', { class: 'fields' }, p.fields.map(function (f) {
        return [h('dt', { text: f.name }), h('dd', { text: f.value })];
      })));
    }
    if (show.files && PR.api.supportsFiles && (p.files.length || !frozen)) out.push(section('Pictures and files', fileList(p, frozen)));
    out.push(actions(p));
    return out;
  }

  function actions(p) {
    const v = isVanilla();
    if (p.status === 'archived') {
      return h('div', { class: 'card-actions' },
        h('button', { class: v ? 'btn v-green' : 'btn small', type: 'button', onclick: function () { p.status = 'active'; touch(p); PR.commit(); PR.toast('Back on your active board.'); } }, 'Unfreeze'),
        h('button', {
          class: v ? 'btn v-red' : 'btn small danger', type: 'button',
          onclick: function () {
            // Deleting is a move to the trash; emptying the trash (in Settings) is the permanent step.
            p.status = 'trashed';
            p.trashedAt = new Date().toISOString();
            touch(p);
            PR.commit();
            PR.toast('Moved to trash. You can restore it from Settings.');
          }
        }, 'Delete'));
    }
    const archive = function () {
      p.status = 'archived'; touch(p);
      if (S.focusId === p.id) S.focusId = null;
      if (S.detailId === p.id) S.detailId = null;
      PR.commit();
      PR.toast('Sent to records.');
    };
    if (v) {
      // Same two buttons, colors and wording as the original cards.
      return h('div', { class: 'card-actions' },
        h('button', { class: 'btn v-purple', type: 'button', onclick: archive }, 'Send to records'),
        h('button', { class: 'btn v-blue', type: 'button', onclick: function () { PR.openEditor(p.id); } }, 'Edit Project'));
    }
    const focused = S.focusId === p.id;
    return h('div', { class: 'card-actions' },
      h('button', { class: 'btn small', type: 'button', onclick: function () { PR.openEditor(p.id); } }, 'Edit'),
      h('button', { class: 'btn small', type: 'button', 'aria-pressed': String(focused), onclick: function () { S.focusId = focused ? null : p.id; if (!focused) S.expanded.add(p.id); PR.renderProjects(); } }, focused ? 'Exit focus' : 'Focus'),
      h('button', {
        class: 'btn small', type: 'button',
        onclick: function () {
          p.status = 'archived'; touch(p);
          if (S.focusId === p.id) S.focusId = null;
          if (S.detailId === p.id) S.detailId = null;
          PR.commit();
          PR.toast('Sent to records.');
        }
      }, 'Send to records'));
  }

  // ---------- the layouts ----------
  function vanillaCard(p) {
    const frozen = p.status === 'archived';
    return h('article', { class: 'card v-card' + (frozen ? ' frozen' : '') + focusClass(p), dataset: { projectId: p.id }, 'aria-label': 'Project: ' + p.name },
      h('h3', {
        class: 'vanilla-title',
        onclick: function () {
          if (!S.waitingFocus) return;
          S.focusId = p.id; S.waitingFocus = false; PR.renderProjects();
        }
      }, '📌 ' + p.name + ' ', h('span', { class: 'meta-subtitle', text: '(' + p.priority + ' Priority)' })),
      p.deadline && !frozen ? h('p', { class: 'deadline-badge', text: '⏳ Deadline: ' + p.deadline }) : null,
      h('p', null, h('strong', { text: 'Description:' })),
      body(p));
  }

  function card(p) {
    if (isVanilla()) return vanillaCard(p);
    return h('article', { class: 'card prio-' + p.priority + focusClass(p), dataset: { projectId: p.id }, 'aria-label': 'Project: ' + p.name },
      h('div', null, h('h3', { text: p.name }), badges(p)),
      progress(p),
      body(p));
  }

  function row(p) {
    const open = S.expanded.has(p.id);
    const c = counts(p);
    const dl = PR.deadlineInfo(p.deadline);
    return h('article', { class: 'row' + focusClass(p), dataset: { projectId: p.id }, 'aria-label': 'Project: ' + p.name },
      h('button', {
        class: 'row-head', type: 'button', 'aria-expanded': String(open),
        onclick: function () { if (open) S.expanded.delete(p.id); else S.expanded.add(p.id); PR.renderProjects(); }
      },
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'),
      h('span', { class: 'name', text: p.name }),
      dl && p.status !== 'archived' && dl.state !== 'ok' ? h('span', { class: 'badge ' + dl.state, text: dl.label }) : null,
      p.priority === 'High' ? h('span', { class: 'badge prio-High', text: 'High' }) : null,
      c.total ? h('span', { class: 'count', text: c.done + '/' + c.total }) : null),
      open ? h('div', { class: 'row-body' }, badges(p), progress(p), body(p)) : null);
  }

  function tile(p) {
    const next = nextTask(p);
    const c = counts(p);
    return h('button', {
      class: 'tile' + focusClass(p), type: 'button', dataset: { projectId: p.id }, 'aria-label': 'Open project: ' + p.name,
      onclick: function () { S.detailId = p.id; renderDetail(); }
    },
    h('h3', { text: p.name }),
    h('p', { class: 'tile-desc', text: p.description || 'No description' }),
    progress(p),
    h('p', { class: 'next' }, h('b', { text: next ? 'Next task' : 'Tasks' }),
      next || (c.total ? 'All done' : 'None yet')));
  }

  // Full view of one project, used by the Records boxes layout.
  let detail = null;
  function renderDetail() {
    const p = S.detailId && find(S.detailId);
    if (!p || p.status === 'trashed') {
      S.detailId = null;
      if (detail) { const d = detail; detail = null; d.close(); }
      return;
    }
    if (!detail) {
      detail = PR.dialog({ title: 'Project', className: 'detail', onClose: function () { detail = null; S.detailId = null; } });
    }
    detail.body.replaceChildren(card(p));
  }

  PR.counts = counts;
  PR.nextTask = nextTask;
  PR.findProject = find;
})(window.PR);
