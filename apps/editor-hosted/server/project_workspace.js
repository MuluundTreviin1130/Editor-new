import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveProjectSource, projectMetaDir } from './projects.js';
import { requireAuthIfEnabled } from './security.js';

const sections = new Set(['cards', 'profile', 'screening', 'graphics', 'quality']);
export function registerWorkspace(app) {
  const route = '/project/workspace/:section';
  function locate(req, res, next) {
    if (!sections.has(req.params.section)) return res.sendStatus(404);
    const id=String(req.query.doc||'');
    const source=/^[a-zA-Z0-9_-]+$/.test(id) && resolveProjectSource(id);
    if(!source)return res.status(404).json({message:'Projekt nicht gefunden.'});
    res.locals.workspaceFile = path.join(projectMetaDir(source), req.params.section + '.json');
    next();
  }
  function current(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return { version: null, value: null }; throw error; }
  }
  app.get(route, requireAuthIfEnabled, locate, (req, res) => {
    res.set('Cache-Control', 'no-store').json(current(res.locals.workspaceFile));
  });
  app.post(route, requireAuthIfEnabled, locate, (req, res) => {
    const file = res.locals.workspaceFile;
    const {value, version} = req.body || {};
    if (value === null || typeof value !== 'object') return res.status(400).json({message:'Ungültige Projektdaten.'});
    if (current(file).version !== version) return res.status(409).json({message:'Diese Daten wurden zwischenzeitlich geändert. Öffne den Dialog erneut, bevor du speicherst.'});
    const next = { version: crypto.randomUUID(), value };
    const tmp = file + '.' + next.version + '.tmp';
    fs.mkdirSync(path.dirname(file), {recursive:true});
    try {
      fs.writeFileSync(tmp, JSON.stringify(next));
      fs.renameSync(tmp, file);
    } finally { fs.rmSync(tmp, {force:true}); }
    res.json({version:next.version});
  });
}
