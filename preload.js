/* PROJECT RECORDS - Copyright (c) 2026 Space Wize Enterprise. All rights reserved. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// The page can only call these named channels, nothing else in Node or Electron.
const CHANNELS = new Set([
  'accounts:list', 'accounts:create', 'accounts:login', 'accounts:logout', 'accounts:reset',
  'session:get', 'projects:load', 'projects:save', 'settings:save',
  'files:add', 'files:open', 'files:remove', 'files:removeProject',
  'backup:export', 'backup:import', 'data:openFolder', 'link:open',
  'agent:info', 'log:read'
]);

contextBridge.exposeInMainWorld('prNative', {
  invoke(channel, ...args) {
    if (!CHANNELS.has(channel)) return Promise.reject(new Error('Unknown channel: ' + channel));
    return ipcRenderer.invoke(channel, ...args);
  },
  onProjectsChanged(callback) {
    ipcRenderer.on('projects:changed', (_event, projects) => callback(projects));
  },
  onSettingsChanged(callback) {
    ipcRenderer.on('settings:changed', (_event, settings) => callback(settings));
  }
});
