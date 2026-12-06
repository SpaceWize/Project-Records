/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// Colors, styles, layouts and the settings object that ties them together.
(function (PR) {
  function rgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function luminance(hex) {
    const c = rgb(hex).map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  // WCAG contrast ratio, from 1 (identical) to 21 (black on white).
  function contrast(a, b) {
    const l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function bestText(bg) {
    return contrast(bg, '#111111') >= contrast(bg, '#ffffff') ? '#111111' : '#ffffff';
  }
  const isHex = function (v) { return /^#[0-9a-f]{6}$/i.test(v || ''); };

  const PRESETS = {
    lab: { name: 'Lab', colors: { bg: '#ffffff', text: '#2b3a4a', accent: '#ff007f', button: '#0088cc' } },
    cyber: { name: 'Cyber', colors: { bg: '#0b0f19', text: '#e0e6ed', accent: '#ff007f', button: '#00e5ff' } }
  };

  // The exact colors of the original website, light ("Lab") and dark ("Cyber").
  const VANILLA = {
    light: { bg: '#ffffff', text: '#2b3a4a', accent: '#ff007f', button: '#00bfff' },
    dark: { bg: '#0b0f19', text: '#e0e6ed', accent: '#ff007f', button: '#00e5ff' }
  };

  const PALETTE = {
    bg: [['White', '#ffffff'], ['Paper', '#f6f1e7'], ['Mist', '#e9eef5'], ['Blush', '#fde8ef'],
      ['Slate', '#1f2733'], ['Midnight', '#0b0f19'], ['Ink', '#111111'], ['Plum', '#1d1326'], ['Forest', '#0f1f1a']],
    accent: [['Hot pink', '#ff007f'], ['Cyan', '#00bfff'], ['Electric', '#00e5ff'], ['Lime', '#a3e635'], ['Amber', '#f59e0b'],
      ['Violet', '#7c3aed'], ['Red', '#dc2626'], ['Teal', '#0f766e'], ['Berry', '#b8005c'], ['Royal', '#1d4ed8']],
    button: [['Ocean', '#0088cc'], ['Electric', '#00e5ff'], ['Hot pink', '#ff007f'], ['Lime', '#a3e635'], ['Amber', '#f59e0b'],
      ['Violet', '#7c3aed'], ['Royal', '#1d4ed8'], ['Teal', '#0f766e'], ['Charcoal', '#2b3a4a'], ['Snow', '#f5f7fa']],
    text: [['Charcoal', '#2b3a4a'], ['Black', '#111111'], ['Navy', '#1e2a4a'], ['Cocoa', '#3b2a1a'],
      ['Cloud', '#e0e6ed'], ['White', '#ffffff'], ['Cream', '#f3ead7'], ['Mint', '#d6f5e6']]
  };
  // How much contrast each role needs against the background.
  const NEEDS = { text: 4.5, accent: 3, button: 3 };

  const STYLES = [
    ['neon', 'Neon', 'Glowing edges and terminal lettering'],
    ['minimal', 'Minimalist', 'Quiet, flat and roomy'],
    ['arcade', 'Arcade', 'Chunky pixels and hard shadows'],
    ['comic', 'Comic book', 'Bold outlines and loud headings'],
    ['vanilla', 'Vanilla', 'The original Project Records look']
  ];
  const LAYOUTS = [
    ['bento', 'Bento', 'Open boxes of different sizes'],
    ['masonry', 'Masonry', 'Open boxes packed into columns'],
    ['list', 'Minimalist list', 'Just names. Click one to expand it'],
    ['records', 'Records boxes', 'Neat squares: name, description, next task'],
    ['classic', 'Classic', 'One column, like the original site']
  ];
  const SECTIONS = [['tasks', 'Tasks'], ['notes', 'Notes'], ['links', 'Links'], ['fields', 'Custom fields'], ['files', 'Pictures and files']];

  function defaults() {
    return {
      // With no choices made, the app looks like the original website.
      version: 1, purposes: ['all'], layout: 'classic', style: 'vanilla',
      colors: Object.assign({}, VANILLA.light),
      sections: { tasks: true, notes: true, links: true, fields: true, files: true },
      sort: 'date-desc', tutorialDone: false,
      todos: [], todoOpen: false
    };
  }

  function normalizeSettings(raw) {
    const s = defaults();
    raw = raw && typeof raw === 'object' ? raw : {};
    if (Array.isArray(raw.purposes) && raw.purposes.length) s.purposes = raw.purposes.map(String);
    if (LAYOUTS.some(function (l) { return l[0] === raw.layout; })) s.layout = raw.layout;
    if (STYLES.some(function (l) { return l[0] === raw.style; })) s.style = raw.style;
    Object.keys(s.colors).forEach(function (k) { if (raw.colors && isHex(raw.colors[k])) s.colors[k] = raw.colors[k]; });
    Object.keys(s.sections).forEach(function (k) { if (raw.sections && typeof raw.sections[k] === 'boolean') s.sections[k] = raw.sections[k]; });
    if (typeof raw.sort === 'string') s.sort = raw.sort;
    s.tutorialDone = !!raw.tutorialDone;
    // The to-do drawer: its items and whether it is open.
    s.todoOpen = !!raw.todoOpen;
    s.todos = (Array.isArray(raw.todos) ? raw.todos : []).map(function (t) {
      if (typeof t === 'string') t = { text: t };
      if (!t || !t.text) return null;
      return { id: String(t.id || PR.uid('d')), text: String(t.text), done: !!t.done };
    }).filter(Boolean);
    // The look to return to when the Vanilla button is switched off.
    const b = raw.beforeVanilla;
    s.beforeVanilla = null;
    if (b && typeof b === 'object' && b.colors && Object.keys(s.colors).every(function (k) { return isHex(b.colors[k]); }) &&
        b.style !== 'vanilla' && STYLES.some(function (l) { return l[0] === b.style; }) && LAYOUTS.some(function (l) { return l[0] === b.layout; })) {
      s.beforeVanilla = { style: b.style, layout: b.layout, colors: Object.assign({}, b.colors) };
    }
    return s;
  }

  function apply(settings) {
    const root = document.documentElement;
    const c = settings.colors;
    root.style.setProperty('--bg', c.bg);
    root.style.setProperty('--text', c.text);
    root.style.setProperty('--accent', c.accent);
    root.style.setProperty('--accent-text', bestText(c.accent));
    root.style.setProperty('--btn', c.button);
    root.style.setProperty('--btn-text', bestText(c.button));
    root.style.colorScheme = luminance(c.bg) < 0.4 ? 'dark' : 'light';
    root.dataset.style = settings.style;
    // Remembered so the sign-in screen matches the last person's look.
    try { localStorage.setItem('pr:lastLook', JSON.stringify({ colors: c, style: settings.style })); } catch (e) { /* ignore */ }
  }

  function lastLook() {
    try { return normalizeSettings(JSON.parse(localStorage.getItem('pr:lastLook'))); } catch (e) { return defaults(); }
  }

  // Palette entries for a role that are readable on the chosen background.
  function allowed(role, bg) {
    return PALETTE[role].filter(function (entry) { return contrast(entry[1], bg) >= NEEDS[role]; });
  }

  PR.theme = {
    PRESETS: PRESETS, VANILLA: VANILLA, PALETTE: PALETTE,
    isDark: function (settings) { return luminance(settings.colors.bg) < 0.4; }, STYLES: STYLES, LAYOUTS: LAYOUTS, SECTIONS: SECTIONS, NEEDS: NEEDS,
    contrast: contrast, bestText: bestText, defaults: defaults, normalizeSettings: normalizeSettings,
    apply: apply, lastLook: lastLook, allowed: allowed
  };
})(window.PR);
