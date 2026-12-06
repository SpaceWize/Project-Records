/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// Start-up: decide between the board, sign in, or first-run setup.
(function (PR) {
  const S = PR.state;
  const T = PR.theme;

  PR.enter = async function (session, opts) {
    opts = opts || {};
    S.user = session.user;
    S.settings = T.normalizeSettings(session.settings);
    S.filesBase = session.filesBase || '';
    S.dataDir = session.dataDir || '';
    S.view = 'active'; S.search = ''; S.priority = 'all'; S.focusId = null; S.detailId = null; S.expanded = new Set();
    S.projects = (await PR.api.loadProjects()).map(PR.normalizeProject);
    T.apply(S.settings);
    PR.renderShell();
    if (opts.offerTour && !S.settings.tutorialDone) PR.tour.offer();
  };

  // Something outside the app (for example an AI agent) changed projects.json.
  PR.api.onProjectsChanged(function (list) {
    if (!S.user || !Array.isArray(list)) return;
    S.projects = list.map(PR.normalizeProject);
    PR.renderProjects();
    PR.toast('Projects updated from the data folder.');
  });

  // The to-do list was changed from outside (the command-line tool or an AI helper).
  // Only the to-dos are taken, so the look of the app never changes on its own.
  PR.api.onSettingsChanged(function (raw) {
    if (!S.user || !raw || typeof raw !== 'object') return;
    const incoming = PR.normalizeTodos(raw.todos);
    if (JSON.stringify(incoming) === JSON.stringify(S.settings.todos)) return;
    S.settings.todos = incoming;
    PR.renderTodo();
    PR.toast('To-do list updated from the data folder.');
  });

  async function boot() {
    const session = await PR.api.getSession();
    if (session) return PR.enter(session, {});
    const names = await PR.api.listAccounts();
    if (names.length) PR.auth.showLogin();
    else PR.auth.showWelcome();
  }

  boot().catch(function (err) {
    console.error(err);
    document.getElementById('root').textContent = 'Project Records could not start: ' + (err && err.message ? err.message : err);
  });
})(window.PR);
