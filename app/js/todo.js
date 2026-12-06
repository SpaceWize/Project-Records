/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';

// The to-do drawer on the left edge: a quick list that is not tied to any project.
// It opens and closes with the arrow tab, and is saved with the person's settings.
(function (PR) {
  const h = PR.h;
  const S = PR.state;

  function build() {
    const open = !!S.settings.todoOpen;
    const todos = S.settings.todos;
    const left = todos.filter(function (t) { return !t.done; }).length;
    const done = todos.length - left;
    document.body.classList.toggle('todo-open', open);

    const change = function (focus) {
      PR.saveSettings();
      PR.renderTodo();
      const el = document.querySelector(focus);
      if (el) el.focus();
    };

    const input = h('input', { type: 'text', id: 'todo-input', placeholder: 'Add a to-do and press Enter', 'aria-label': 'Add a to-do', maxlength: 300 });

    return h('aside', { id: 'todo-drawer', class: 'todo' + (open ? ' open' : ''), 'aria-label': 'To-do list' },
      h('button', {
        class: 'todo-tab', type: 'button', id: 'todo-tab',
        'aria-expanded': String(open), 'aria-controls': 'todo-panel',
        'aria-label': open ? 'Close to-do list' : 'Open to-do list' + (left ? ' (' + left + ' left)' : ''),
        title: open ? 'Close to-do list' : 'Open to-do list',
        onclick: function () { S.settings.todoOpen = !open; change(S.settings.todoOpen ? '#todo-input' : '#todo-tab'); }
      },
      h('span', { 'aria-hidden': 'true', text: open ? '‹' : '›' }),
      !open && left ? h('span', { class: 'todo-count', 'aria-hidden': 'true', text: left > 99 ? '99+' : String(left) }) : null),

      h('div', { id: 'todo-panel', class: 'todo-panel', hidden: !open },
        h('h2', { text: 'To-do' }),
        h('form', {
          onsubmit: function (e) {
            e.preventDefault();
            const text = input.value.trim();
            if (!text) return;
            todos.push({ id: PR.uid('d'), text: text, done: false });
            change('#todo-input');
          }
        }, input),
        todos.length
          ? h('ul', { class: 'todo-list' }, todos.map(function (t) {
            return h('li', { class: 'task' },
              h('label', null,
                h('input', { type: 'checkbox', checked: t.done, onchange: function (e) { t.done = e.target.checked; change('#todo-input'); } }),
                h('span', { text: t.text })),
              h('button', {
                class: 'btn ghost icon', type: 'button', 'aria-label': 'Remove "' + t.text + '"', title: 'Remove',
                onclick: function () { S.settings.todos = todos.filter(function (x) { return x !== t; }); change('#todo-input'); }
              }, '✕'));
          }))
          : h('p', { class: 'hint', text: 'Nothing to do yet. Add your first one above.' }),
        todos.length ? h('div', { class: 'todo-foot' },
          h('span', { class: 'hint', text: left + ' left' + (done ? ', ' + done + ' done' : '') }),
          done ? h('button', {
            class: 'btn small', type: 'button',
            onclick: function () { S.settings.todos = todos.filter(function (t) { return !t.done; }); change('#todo-input'); }
          }, 'Clear done') : null) : null));
  }

  PR.todoDrawer = build;

  PR.renderTodo = function () {
    const old = document.getElementById('todo-drawer');
    if (old) old.replaceWith(build());
  };
})(window.PR);
