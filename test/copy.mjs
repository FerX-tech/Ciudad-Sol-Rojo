// Working copies for parallel packages (DESIGN-V2.md, 14). Each file has one owner per stage, so merging is copying the
// owned files back; this script refuses anything else.
//   node test/copy.mjs new MUNDO                               -> prints the folder to work and test in
//   node test/copy.mjs merge MUNDO js/world.js js/layout.js    -> lists the owned files; copies the changed ones back
//   node test/copy.mjs undo MUNDO                              -> restores what the last merge of MUNDO replaced
// Always run it from the real project, never from a copy. SR_COPIES overrides the folder that holds the copies.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = process.env.SR_COPIES || path.join(os.tmpdir(), 'sol-rojo-copies');
const [cmd, pkg, ...owned] = process.argv.slice(2);
const die = (m) => { console.error(m); process.exit(1); };
if (!['new', 'merge', 'undo'].includes(cmd) || !/^[\w-]+$/.test(pkg || '')) die('usage: copy.mjs new|merge|undo PACKAGE [owned files]');
if (fs.existsSync(path.join(ROOT, '.copy-of'))) die('this is a working copy: run it from ' + fs.readFileSync(path.join(ROOT, '.copy-of'), 'utf8'));

const SKIP = new Set(['node_modules', 'shots', 'trailer', '.copy-of', '.git']);
const files = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) =>
  SKIP.has(e.name) ? [] : e.isDirectory() ? files(dir, path.join(rel, e.name)) : [path.join(rel, e.name)]);
const copy = (from, to, f) => { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.copyFileSync(path.join(from, f), path.join(to, f)); };
const same = (a, b) => (fs.existsSync(a) ? fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b)) : !fs.existsSync(b));

const work = path.join(HOME, pkg), base = path.join(HOME, '.base', pkg), undo = path.join(HOME, '.undo', pkg);
if (cmd === 'new') {
  if (fs.existsSync(work)) die(`${work} already exists: merge it or move it away first`);
  for (const f of files(ROOT)) { copy(ROOT, work, f); copy(ROOT, base, f); }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(work, 'node_modules'));
  fs.writeFileSync(path.join(work, '.copy-of'), ROOT);
  console.log(work);
} else if (cmd === 'merge') {
  if (!fs.existsSync(work)) die('no such copy: ' + work);
  const changed = [...new Set([...files(work), ...files(base)])].filter((f) => !same(path.join(work, f), path.join(base, f)));
  const foreign = changed.filter((f) => !owned.includes(f)), gone = changed.filter((f) => !fs.existsSync(path.join(work, f)));
  const moved = changed.filter((f) => !same(path.join(ROOT, f), path.join(base, f)));
  if (foreign.length) die('changed but not owned: ' + foreign.join(', '));
  if (gone.length) die('deleted in the copy (delete by hand if intended): ' + gone.join(', '));
  if (moved.length) die('changed in the project since the copy was made: ' + moved.join(', '));
  if (!changed.length) die('nothing changed');
  fs.rmSync(undo, { recursive: true, force: true }); fs.mkdirSync(undo, { recursive: true });
  const added = changed.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  for (const f of changed) if (!added.includes(f)) copy(ROOT, undo, f);
  fs.writeFileSync(path.join(undo, '.added'), JSON.stringify(added));
  for (const f of changed) { copy(work, ROOT, f); copy(work, base, f); }
  console.log('merged: ' + changed.join(', '));
} else {
  if (!fs.existsSync(undo)) die('nothing to undo for ' + pkg);
  const back = files(undo).filter((f) => f !== '.added');
  for (const f of back) copy(undo, ROOT, f);
  const added = JSON.parse(fs.readFileSync(path.join(undo, '.added'), 'utf8'));
  for (const f of added) fs.rmSync(path.join(ROOT, f), { force: true });
  console.log('restored: ' + [...back, ...added.map((f) => f + ' (removed)')].join(', '));
}
