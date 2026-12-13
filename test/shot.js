const { app, BrowserWindow } = require('electron'); const fs = require('fs');
app.setPath('userData', '/tmp/ud');
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(2500); const w = BrowserWindow.getAllWindows()[0], ex = c => w.webContents.executeJavaScript(c);
  const snap = async n => { fs.writeFileSync(`shots/${n}.png`, (await w.webContents.capturePage()).toPNG()); };
  await snap('1-list');
  await ex("document.querySelector('.hero').click()"); await wait(800); await snap('2-hero');
  await ex("document.querySelector('#all').click()"); await wait(1200);
  await ex("document.querySelector('#grid').scrollIntoView()"); await wait(500); await snap('3-charts');
  app.exit(0);
});
