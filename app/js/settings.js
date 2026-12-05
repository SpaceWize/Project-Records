/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// Settings: layout, style, the full color editor, what shows on projects, and data tools.
(function (PR) {
  const h = PR.h;
  const S = PR.state;
  const T = PR.theme;
  const ROLES = [['bg', 'Background'], ['text', 'Text'], ['accent', 'Accent'], ['button', 'Buttons']];

  function changed(redrawBoard) {
    T.apply(S.settings);
    PR.saveSettings();
    if (redrawBoard) PR.renderShell();
  }

  PR.openSettings = function () {
    const dlg = PR.dialog({ title: 'Settings', className: 'settings' });

    function choiceRow(list, current, onPick, withStyle) {
      return h('div', { class: 'choices' }, list.map(function (item) {
        return h('button', {
          class: 'choice', type: 'button', 'aria-pressed': String(current === item[0]),
          'data-style': withStyle ? item[0] : null,
          onclick: function () { onPick(item[0]); draw(); }
        }, h('strong', { text: item[1] }), h('small', { text: item[2] }));
      }));
    }

    function warning(role) {
      if (role === 'bg') return '';
      const ratio = T.contrast(S.settings.colors[role], S.settings.colors.bg);
      return ratio < T.NEEDS[role] ? 'Hard to see on this background' : '';
    }

    function colorEditor() {
      const warns = {};
      const refresh = function () { ROLES.forEach(function (r) { if (warns[r[0]]) warns[r[0]].textContent = warning(r[0]); }); };
      return h('div', null,
        h('div', { class: 'btn-row', style: 'margin-bottom:12px' }, Object.keys(T.PRESETS).map(function (key) {
          return h('button', {
            class: 'btn small', type: 'button',
            onclick: function () { S.settings.colors = Object.assign({}, T.PRESETS[key].colors); changed(false); draw(); }
          }, T.PRESETS[key].name + ' colors');
        })),
        ROLES.map(function (r) {
          const input = h('input', {
            type: 'color', id: 'color-' + r[0], value: S.settings.colors[r[0]],
            oninput: function (e) { S.settings.colors[r[0]] = e.target.value; T.apply(S.settings); refresh(); },
            onchange: function () { PR.saveSettings(); }
          });
          warns[r[0]] = h('span', { class: 'warn-text', text: warning(r[0]) });
          return h('div', { class: 'color-row' }, h('label', { for: input.id, text: r[1] }), input, warns[r[0]]);
        }));
    }

    function draw() {
      const allVanilla = S.settings.style === 'vanilla' && S.settings.layout === 'classic';
      dlg.body.replaceChildren(
        h('section', { class: 'set-section' }, h('h3', { text: 'Vanilla look' }),
          h('p', { class: 'hint', style: 'margin-bottom:10px', text: 'The original Project Records website: its fonts, colors, one-column layout and buttons, all in one click.' }),
          h('button', {
            class: 'btn', type: 'button', id: 'use-vanilla-btn', 'aria-pressed': String(allVanilla),
            onclick: function () {
              const dark = T.isDark(S.settings);
              if (allVanilla) {
                // Turn it off: go back to the look from before, or the modern default.
                const prev = S.settings.beforeVanilla || {
                  style: 'neon', layout: 'bento', colors: (dark ? T.PRESETS.cyber : T.PRESETS.lab).colors
                };
                S.settings.style = prev.style;
                S.settings.layout = prev.layout;
                S.settings.colors = Object.assign({}, prev.colors);
                S.settings.beforeVanilla = null;
              } else {
                S.settings.beforeVanilla = { style: S.settings.style, layout: S.settings.layout, colors: Object.assign({}, S.settings.colors) };
                S.settings.style = 'vanilla';
                S.settings.layout = 'classic';
                S.settings.colors = Object.assign({}, dark ? T.VANILLA.dark : T.VANILLA.light);
              }
              changed(true);
              draw();
              PR.toast(allVanilla ? 'Vanilla look is off.' : 'Vanilla look is on.');
            }
          }, allVanilla ? 'Vanilla look is on (click to turn off)' : 'Use the Vanilla look')),
        h('section', { class: 'set-section' }, h('h3', { text: 'Layout' }),
          choiceRow(T.LAYOUTS, S.settings.layout, function (v) { S.settings.layout = v; changed(true); })),
        h('section', { class: 'set-section' }, h('h3', { text: 'Style' }),
          choiceRow(T.STYLES, S.settings.style, function (v) { S.settings.style = v; changed(true); }, true)),
        h('section', { class: 'set-section' }, h('h3', { text: 'Colors' }), colorEditor()),
        h('section', { class: 'set-section' }, h('h3', { text: 'Show on projects' }),
          h('div', { class: 'checks' }, T.SECTIONS.map(function (sec) {
            if (sec[0] === 'files' && !PR.api.supportsFiles) return null;
            return h('label', null,
              h('input', { type: 'checkbox', checked: S.settings.sections[sec[0]], onchange: function (e) { S.settings.sections[sec[0]] = e.target.checked; changed(true); } }),
              h('span', { text: sec[1] }));
          }))),
        h('section', { class: 'set-section' }, h('h3', { text: 'Your data' }),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn small', type: 'button', onclick: exportData }, 'Back up'),
            h('button', { class: 'btn small', type: 'button', onclick: importData }, 'Bring in a backup'),
            PR.api.native ? h('button', { class: 'btn small', type: 'button', onclick: function () { PR.api.openDataFolder(); } }, 'Open data folder') : null),
          h('p', { class: 'hint', style: 'margin-top:8px', text: 'Backups from the original website version (project_records_backup.txt) work here too. Bringing one in adds its projects; nothing you already have is replaced.' }),
          h('p', { class: 'path', text: 'Stored in: ' + S.dataDir })),
        h('section', { class: 'set-section' }, h('h3', { text: 'Help' }),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn small', type: 'button', onclick: function () { dlg.close(); PR.tour.start(); } }, 'Take the first-project tour'))));
    }
    draw();
  };

  async function exportData() {
    const day = new Date().toISOString().slice(0, 10);
    const text = JSON.stringify({
      app: 'project-records', version: 2, exportedAt: new Date().toISOString(),
      user: S.user, settings: S.settings, projects: S.projects
    }, null, 2);
    const r = await PR.api.exportBackup(text, 'project-records-backup-' + day + '.json');
    if (r && r.ok) PR.toast(S.projects.some(function (p) { return p.files.length; })
      ? 'Backup saved. Attached files stay in the data folder.' : 'Backup saved.');
  }

  async function importData() {
    const text = await PR.api.importBackup();
    if (text == null) return;
    let parsed;
    try { parsed = PR.parseBackup(text); } catch (e) { PR.toast('That file is not a Project Records backup.'); return; }

    let incoming;
    if (parsed.kind === 'legacy') {
      const names = Object.keys(parsed.users);
      let pick = names[0];
      if (names.length > 1) {
        pick = await PR.choose({
          title: 'Whose projects?',
          message: 'This backup holds more than one account. Choose the one to bring in.',
          options: names.map(function (n) { return [n, n + ' (' + parsed.users[n].length + ' projects)']; })
        });
        if (!pick) return;
      }
      incoming = parsed.users[pick];
    } else {
      incoming = parsed.projects;
    }

    const have = new Set(S.projects.map(function (p) { return p.id; }));
    let added = 0;
    incoming.forEach(function (p) {
      if (have.has(p.id)) return;
      p.files = []; // backups do not carry the attached files themselves
      S.projects.push(p);
      added++;
    });
    PR.commit();
    const skipped = incoming.length - added;
    PR.toast('Added ' + added + ' project' + (added === 1 ? '' : 's') + (skipped ? ', skipped ' + skipped + ' already here.' : '.'));
  }

  PR.exportData = exportData;
  PR.importData = importData;
})(window.PR);
