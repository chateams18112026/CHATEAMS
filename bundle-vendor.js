const fs = require('fs');
const path = require('path');

const vendorDir = path.join(__dirname, '..', 'vendor');
fs.mkdirSync(vendorDir, { recursive: true });

const copies = [
  ['node_modules/lucide/dist/umd/lucide.min.js', 'vendor/lucide.min.js'],
  ['node_modules/dompurify/dist/purify.min.js', 'vendor/purify.min.js'],
  ['node_modules/firebase/firebase-app-compat.js', 'vendor/firebase-app-compat.js'],
  ['node_modules/firebase/firebase-auth-compat.js', 'vendor/firebase-auth-compat.js'],
  ['node_modules/firebase/firebase-firestore-compat.js', 'vendor/firebase-firestore-compat.js'],
  ['node_modules/firebase/firebase-storage-compat.js', 'vendor/firebase-storage-compat.js']
];

for (const [srcRel, dstRel] of copies) {
  const src = path.join(__dirname, '..', srcRel);
  const dst = path.join(__dirname, '..', dstRel);
  if (!fs.existsSync(src)) {
    console.error('Missing pinned vendor file:', srcRel);
    process.exit(1);
  }
  fs.copyFileSync(src, dst);
  console.log('Bundled:', dstRel);
}
