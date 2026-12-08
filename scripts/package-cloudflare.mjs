import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import {fileURLToPath} from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const outRootZip = path.join(rootDir, 'cloudflare-pages-deploy.zip');
const outPublicDir = path.join(rootDir, 'public', 'downloads');
const outPublicZip = path.join(outPublicDir, 'rs-timesheet-paper-cloudflare-pages.zip');
const outDistDownloadsDir = path.join(distDir, 'downloads');
const outDistZip = path.join(outDistDownloadsDir, 'rs-timesheet-paper-cloudflare-pages.zip');

if (!fs.existsSync(distDir)) {
  console.error('dist/ directory not found. Run `npm run build` first.');
  process.exit(1);
}

const versionTsPath = path.join(rootDir, 'src', 'version.ts');
let appVersion = '1.0';
let builtAt = new Date().toISOString();
if (fs.existsSync(versionTsPath)) {
  const rawVer = fs.readFileSync(versionTsPath, 'utf8');
  const vMatch = rawVer.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
  const bMatch = rawVer.match(/APP_BUILT_AT\s*=\s*['"]([^'"]*)['"]/);
  if (vMatch) appVersion = vMatch[1];
  if (bMatch && bMatch[1]) builtAt = bMatch[1];
}
fs.writeFileSync(
  path.join(distDir, 'version.json'),
  JSON.stringify({app: 'RS Timesheet Paper', version: appVersion, builtAt}, null, 2) + '\n'
);

for (const cfFile of ['_headers']) {
  const src = path.join(rootDir, 'public', cfFile);
  const dst = path.join(distDir, cfFile);
  if (fs.existsSync(src) && !fs.existsSync(dst)) {
    fs.copyFileSync(src, dst);
  }
}

function collectFiles(dir, base = '') {
  const results = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (rel === 'downloads' || rel.startsWith('downloads/')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, rel));
    } else if (entry.isFile()) {
      results.push({rel, full});
    }
  }
  return results;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff];
  }
  return (c ^ -1) >>> 0;
}
function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    (Math.floor(date.getSeconds() / 2) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return {dosTime, dosDate};
}
function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const {dosTime, dosDate} = getDosDateTime();

  for (const {rel, full} of entries) {
    const nameBuf = Buffer.from(rel, 'utf8');
    const raw = fs.readFileSync(full);
    const compressed = zlib.deflateRawSync(raw, {level: 6});
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const files = collectFiles(distDir);
for (const extraRel of [
  'functions/api/auth.ts',
  'functions/api/sync.ts',
  'cloudflare/authHelpers.ts',
  'cloudflare/d1-schema.sql',
  'wrangler.toml',
]) {
  const extraFull = path.join(rootDir, extraRel);
  if (fs.existsSync(extraFull)) {
    files.push({rel: extraRel, full: extraFull});
  }
}
const zipBuffer = buildZipBuffer(files);

fs.writeFileSync(outRootZip, zipBuffer);
fs.mkdirSync(outPublicDir, {recursive: true});
fs.writeFileSync(outPublicZip, zipBuffer);
fs.mkdirSync(outDistDownloadsDir, {recursive: true});
fs.writeFileSync(outDistZip, zipBuffer);

console.log(`Created Paper App Cloudflare ZIP (${files.length} files, ${(zipBuffer.length / 1024).toFixed(1)} KB)`);
