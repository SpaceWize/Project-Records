// Turns app/logo.svg into resources/icon.png (512x512) for the window and the installer.
// Run with:  npx electron scripts/render-icon.js
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const font = pathToFileURL(path.join(root, 'app', 'fonts', 'share-tech-mono-latin-400-normal.woff2')).href;
const svg = fs.readFileSync(path.join(root, 'app', 'logo.svg'), 'utf8');
const page = path.join(app.getPath('temp'), 'project-records-icon.html');

fs.writeFileSync(page, `<!DOCTYPE html><meta charset="utf-8"><style>
  @font-face { font-family: "Share Tech Mono"; src: url("${font}") format("woff2"); }
  html, body { margin: 0; background: transparent; overflow: hidden; }
  svg { display: block; width: 512px; height: 512px; }
</style>${svg}`);

app.setPath('userData', path.join(app.getPath('temp'), 'project-records-icon-profile'));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, useContentSize: true, show: false, frame: false, transparent: true });
  await win.loadFile(page);
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
  await new Promise((r) => setTimeout(r, 300));
  const image = (await win.webContents.capturePage()).resize({ width: 512, height: 512, quality: 'best' });
  fs.writeFileSync(path.join(root, 'resources', 'icon.png'), image.toPNG());
  console.log('Wrote resources/icon.png');
  app.quit();
});
