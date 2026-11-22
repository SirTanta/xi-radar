// Packs src/ into dist/app.asar
const fs = require('fs'), path = require('path');
const asar = require('@electron/asar');
const root = path.join(__dirname, '..');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'app.asar');
asar.createPackage(path.join(root, 'src'), out).then(() => {
  console.log('built', out, fs.statSync(out).size, 'bytes');
});
