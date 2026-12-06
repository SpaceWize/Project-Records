/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// Sign in, password reset, and the first-run setup:
// hello -> purpose -> layout -> colors -> style -> account -> tour offer.
(function (PR) {
  const h = PR.h;
  const T = PR.theme;

  const PURPOSES = [
    ['tasks', 'Tasks', 'Simple to-do lists'],
    ['projects', 'Projects', 'Bigger things with steps and details'],
    ['notes', 'Notes', 'Ideas and things to remember'],
    ['messy', 'A messy brain', 'No clue yet, a bit of everything'],
    ['all', 'All of the above', 'Give me everything']
  ];
  const COLOR_GROUPS = [['bg', 'Background'], ['accent', 'Accent'], ['button', 'Buttons'], ['text', 'Text']];
  const GUIDED_STEPS = ['purpose', 'layout', 'colors', 'style', 'account'];

  let W = null; // the setup in progress

  function screen(narrow, kids) {
    const root = document.getElementById('root');
    root.className = 'screen';
    document.body.classList.remove('todo-open');
    root.replaceChildren(h('div', { class: 'panel' + (narrow ? ' narrow' : '') }, kids));
    const first = root.querySelector('[data-first]');
    if (first) first.focus();
  }

  function look() { T.apply(T.normalizeSettings({ colors: W.colors, style: W.style })); }

  function stepCount(step) {
    if (!W.guided) return null;
    return h('p', { class: 'step-count', text: 'Step ' + (GUIDED_STEPS.indexOf(step) + 1) + ' of ' + GUIDED_STEPS.length });
  }

  function nav(back, next) {
    return h('div', { class: 'nav' },
      back ? h('button', { class: 'btn', type: 'button', onclick: back }, 'Back') : null,
      h('div', { class: 'right' }, next || null));
  }

  // ---------- hello ----------
  async function showWelcome() {
    const s = T.defaults();
    W = { guided: false, purposes: [], layout: s.layout, layoutPicked: false, colors: s.colors, style: s.style };
    look();
    const names = await PR.api.listAccounts();
    screen(false, [
      h('img', { class: 'logo', src: 'logo.svg', alt: 'Project Records' }),
      h('h1', { text: 'Hello!' }),
      h('p', { class: 'lead', text: 'Would you like some help setting up before making your account?' }),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn primary', type: 'button', 'data-first': true, onclick: function () {
          // The guided path starts from the modern look; "No thanks" keeps the original (Vanilla) one.
          W.guided = true; W.style = 'neon'; W.layout = 'bento'; W.colors = Object.assign({}, T.PRESETS.lab.colors);
          showPurpose();
        } }, 'Yes, help me set up'),
        h('button', { class: 'btn', type: 'button', onclick: function () { W.guided = false; showAccount(); } }, 'No thanks')),
      names.length ? h('div', { class: 'links-row' },
        h('button', { class: 'link-btn', type: 'button', onclick: showLogin }, 'I already have an account')) : null
    ]);
  }

  // ---------- 1. purpose ----------
  function showPurpose() {
    const toggle = function (key) {
      const exclusive = key === 'messy' || key === 'all';
      if (W.purposes.indexOf(key) >= 0) W.purposes = W.purposes.filter(function (p) { return p !== key; });
      else if (exclusive) W.purposes = [key];
      else W.purposes = W.purposes.filter(function (p) { return p !== 'messy' && p !== 'all'; }).concat(key);
      showPurpose();
    };
    screen(false, [
      stepCount('purpose'),
      h('h1', { text: 'What do you want to use this for?' }),
      h('p', { class: 'lead', text: 'Pick as many as fit. You can change everything later in Settings.' }),
      h('div', { class: 'choices' }, PURPOSES.map(function (p) {
        return h('button', { class: 'choice', type: 'button', 'aria-pressed': String(W.purposes.indexOf(p[0]) >= 0), onclick: function () { toggle(p[0]); } },
          h('strong', { text: p[1] }), h('small', { text: p[2] }));
      })),
      nav(showWelcome, h('button', { class: 'btn primary', type: 'button', disabled: !W.purposes.length, onclick: showLayout }, 'Continue'))
    ]);
  }

  // What the purposes switch on, and which layout suits them best.
  function sectionsFor(purposes) {
    const everything = !purposes.length || purposes.indexOf('all') >= 0 || purposes.indexOf('messy') >= 0;
    const has = function (k) { return everything || purposes.indexOf(k) >= 0; };
    return {
      tasks: has('tasks') || has('projects'),
      notes: has('notes') || has('projects'),
      links: has('notes') || has('projects'),
      fields: has('projects'),
      files: has('projects') || has('notes')
    };
  }
  function suggestedLayout(purposes) {
    if (purposes.indexOf('all') >= 0 || purposes.indexOf('messy') >= 0 || purposes.length > 1) return 'bento';
    return { projects: 'list', notes: 'masonry', tasks: 'records' }[purposes[0]] || 'bento';
  }

  // ---------- 2. layout ----------
  function showLayout() {
    const suggested = suggestedLayout(W.purposes);
    screen(false, [
      stepCount('layout'),
      h('h1', { text: 'Great! Now what layout style do you prefer?' }),
      h('p', { class: 'lead', text: 'This is how your projects are arranged on screen.' }),
      h('div', { class: 'choices' }, T.LAYOUTS.filter(function (l) { return l[0] !== 'classic'; }).map(function (l) {
        return h('button', {
          class: 'choice', type: 'button', 'aria-pressed': String(W.layoutPicked && W.layout === l[0]),
          onclick: function () { W.layout = l[0]; W.layoutPicked = true; showColors(); }
        },
        h('span', { class: 'mini mini-' + l[0], 'aria-hidden': 'true' }, [1, 2, 3, 4, 5, 6].map(function () { return h('i'); })),
        h('strong', { text: l[1] }),
        h('small', { text: l[2] }),
        l[0] === suggested ? h('span', { class: 'tag', text: 'Suggested for you' }) : null);
      })),
      nav(showPurpose)
    ]);
  }

  // ---------- 3. colors ----------
  // Only colors that are readable on the chosen background are offered.
  function fitColors() {
    ['text', 'accent', 'button'].forEach(function (role) {
      const ok = T.allowed(role, W.colors.bg);
      if (!ok.some(function (c) { return c[1] === W.colors[role]; }) && ok.length) W.colors[role] = ok[0][1];
    });
  }

  function showColors() {
    fitColors();
    look();
    screen(false, [
      stepCount('colors'),
      h('h1', { text: 'What would you like your color theme to be to start?' }),
      h('p', { class: 'lead', text: 'Choose a background first. Colors that would be hard to read on it are taken out of the other lists.' }),
      COLOR_GROUPS.map(function (g) {
        const options = g[0] === 'bg' ? T.PALETTE.bg : T.allowed(g[0], W.colors.bg);
        return h('div', { class: 'swatch-group' },
          h('h3', { text: g[1] }),
          h('div', { class: 'swatches', role: 'group', 'aria-label': g[1] + ' color' }, options.map(function (c) {
            return h('button', {
              class: 'swatch', type: 'button', 'aria-pressed': String(W.colors[g[0]] === c[1]),
              onclick: function () { W.colors[g[0]] = c[1]; showColors(); }
            }, h('span', { class: 'dot', style: 'background:' + c[1] }), c[0]);
          })));
      }),
      h('div', { class: 'sample', 'aria-label': 'Preview' },
        h('h3', { text: 'Sample project' }),
        h('p', { text: 'This is how your words will look.' }),
        h('span', { class: 'btn', text: 'A button' })),
      nav(showLayout, h('button', { class: 'btn primary', type: 'button', onclick: showStyle }, 'Continue'))
    ]);
  }

  // ---------- 4. style ----------
  function showStyle() {
    look();
    screen(false, [
      stepCount('style'),
      h('h1', { text: 'Style?' }),
      h('p', { class: 'lead', text: 'This changes the lettering and the shape of boxes and buttons.' }),
      h('div', { class: 'choices' }, T.STYLES.filter(function (s) { return s[0] !== 'vanilla'; }).map(function (s) {
        return h('button', {
          class: 'choice', type: 'button', 'data-style': s[0], 'aria-pressed': String(W.style === s[0]),
          onclick: function () { W.style = s[0]; showStyle(); }
        },
        h('strong', { text: s[1] }),
        h('small', { text: s[2] }),
        h('span', { class: 'btn small', text: 'Button' }));
      })),
      nav(showColors, h('button', { class: 'btn primary', type: 'button', onclick: showAccount }, 'Continue'))
    ]);
  }

  // ---------- 5. account ----------
  function showAccount() {
    look();
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const user = h('input', { type: 'text', autocomplete: 'username', maxlength: 24, 'data-first': true });
    const pass = h('input', { type: 'password', autocomplete: 'new-password' });
    const code = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, autocomplete: 'off', placeholder: '0000' });
    const fail = function (msg, el) { error.textContent = msg; error.hidden = false; if (el) el.focus(); };

    async function submit(e) {
      e.preventDefault();
      if (!user.value.trim()) return fail('Choose a username.', user);
      if (pass.value.length < 4) return fail('Passwords need at least 4 characters.', pass);
      if (!/^\d{4}$/.test(code.value)) return fail('The reset code must be exactly 4 digits.', code);
      const settings = T.normalizeSettings({
        purposes: W.purposes.length ? W.purposes : ['all'],
        layout: W.layout, style: W.style, colors: W.colors, sections: sectionsFor(W.purposes)
      });
      const r = await PR.api.createAccount({ username: user.value.trim(), password: pass.value, code: code.value, settings: settings });
      if (!r.ok) return fail(r.error, user);
      PR.enter(r.session, { offerTour: true });
    }

    screen(true, [
      stepCount('account'),
      h('h1', { text: 'Create your account' }),
      h('p', { class: 'lead', text: 'Everything stays on this computer.' }),
      h('form', { onsubmit: submit, novalidate: true },
        error,
        PR.field('Username', user),
        PR.field('Password', pass),
        PR.field('4-digit reset code', code, 'You choose this once and it can never be changed. It is the only way to reset your password or username, so write it down somewhere safe.'),
        nav(W.guided ? showStyle : showWelcome, h('button', { class: 'btn primary', type: 'submit' }, 'Create account')))
    ]);
  }

  // ---------- sign in ----------
  function showLogin() {
    T.apply(T.lastLook());
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const user = h('input', { type: 'text', autocomplete: 'username', 'data-first': true });
    const pass = h('input', { type: 'password', autocomplete: 'current-password' });

    async function submit(e) {
      e.preventDefault();
      const r = await PR.api.login(user.value.trim(), pass.value);
      if (!r.ok) { error.textContent = r.error; error.hidden = false; pass.select(); return; }
      PR.enter(r.session, {});
    }

    screen(true, [
      h('img', { class: 'logo', src: 'logo.svg', alt: '' }),
      h('h1', { text: 'Project Records' }),
      h('p', { class: 'lead', text: "Welcome back! Who's organizing ideas today?" }),
      h('form', { onsubmit: submit, novalidate: true },
        error,
        PR.field('Username', user),
        PR.field('Password', pass),
        h('button', { class: 'btn primary', type: 'submit' }, 'Begin')),
      h('div', { class: 'links-row' },
        h('button', { class: 'link-btn', type: 'button', onclick: showReset }, 'Forgot your password or username?'),
        h('button', { class: 'link-btn', type: 'button', onclick: showWelcome }, 'Create a new account'))
    ]);
  }

  // ---------- reset with the 4-digit code ----------
  async function showReset() {
    const names = await PR.api.listAccounts();
    if (!names.length) return showWelcome();
    const error = h('p', { class: 'error', role: 'alert', hidden: true });
    const newUser = h('input', { type: 'text', maxlength: 24, value: names[0], autocomplete: 'username' });
    const account = PR.select({ 'data-first': true, onchange: function (e) { newUser.value = e.target.value; } },
      names.map(function (n) { return [n, n]; }), names[0]);
    const code = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, autocomplete: 'off', placeholder: '0000' });
    const pass = h('input', { type: 'password', autocomplete: 'new-password' });

    async function submit(e) {
      e.preventDefault();
      const r = await PR.api.resetAccount({ username: account.value, code: code.value, newUsername: newUser.value.trim(), newPassword: pass.value });
      if (!r.ok) { error.textContent = r.error; error.hidden = false; return; }
      showLogin();
      PR.toast('Done. Sign in as ' + r.username + ' with your new password.');
    }

    screen(true, [
      h('h1', { text: 'Reset your account' }),
      h('p', { class: 'lead', text: 'Use the 4-digit code you chose when you made the account.' }),
      h('form', { onsubmit: submit, novalidate: true },
        error,
        PR.field('Account', account),
        PR.field('4-digit reset code', code),
        PR.field('Username', newUser, 'Leave as it is to keep your username.'),
        PR.field('New password', pass),
        nav(showLogin, h('button', { class: 'btn primary', type: 'submit' }, 'Reset account')))
    ]);
  }

  PR.auth = { showWelcome: showWelcome, showLogin: showLogin, showReset: showReset };
})(window.PR);
