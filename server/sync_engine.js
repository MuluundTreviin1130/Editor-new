import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { projectMetaDir, readSourceText, saveSourceText } from './projects.js';
import { assertPathWithin } from './security.js';

export const SYNC_PROVIDERS = Object.freeze([
  {
    id: 'local-folder',
    label: 'Lokaler Cloud-Ordner (iCloud · OneDrive · Dropbox · Syncthing)',
    tier: 'free',
    costLabel: '0 € · Deine Cloud',
    platforms: ['electron', 'local'],
    bidirectional: true,
    description: 'Synchronisiert Manuskripte automatisch in einen lokalen Ordner, den dein Betriebssystem in deine eigene Cloud spiegelt.',
  },
  {
    id: 'google-drive',
    label: 'Google Drive',
    tier: 'free',
    costLabel: '0 € · Deine Cloud',
    platforms: ['web', 'electron', 'capacitor'],
    bidirectional: true,
    description: 'Direkter Abgleich von .tex, .bib und Exporten über dein eigenes Google-Drive-Konto.',
  },
  {
    id: 'onedrive',
    label: 'Microsoft OneDrive',
    tier: 'free',
    costLabel: '0 € · Deine Cloud',
    platforms: ['web', 'electron', 'capacitor'],
    bidirectional: true,
    description: 'Synchronisation über dein persönliches oder Hochschul-OneDrive-Konto.',
  },
  {
    id: 'dropbox',
    label: 'Dropbox',
    tier: 'free',
    costLabel: '0 € · Deine Cloud',
    platforms: ['web', 'electron', 'capacitor'],
    bidirectional: true,
    description: 'Ordner- oder API-Synchronisation direkt in deinen Dropbox-Speicher.',
  },
  {
    id: 'nextcloud',
    label: 'Nextcloud / WebDAV (Hochschul-Cloud)',
    tier: 'free',
    costLabel: '0 € · Selbst gehostet',
    platforms: ['web', 'electron', 'capacitor'],
    bidirectional: true,
    description: 'Datenschutzfreundlicher Abgleich mit deiner eigenen Nextcloud oder Universitäts-Cloud.',
  },
  {
    id: 'github',
    label: 'GitHub Repository',
    tier: 'free',
    costLabel: '0 € · Git-Versionierung',
    platforms: ['web', 'electron', 'capacitor'],
    bidirectional: true,
    description: 'Versionierter Branch- & Commit-Abgleich für LaTeX-Manuskripte und gemeinsame Arbeit.',
  },
  {
    id: 'pro-cloud',
    label: '4writing Pro-Cloud (Optional)',
    tier: 'pro',
    costLabel: 'Optionales Pro-Abo',
    platforms: ['web', 'electron', 'capacitor'],
    bidirectional: true,
    features: ['1-Klick-Sync über alle Geräte', 'Verlags-LaTeX-PDF-Build am Smartphone', 'Echtzeit-Team-Synchronisation'],
    description: 'Verwalteter Sofort-Sync inklusive mobiler Verlags-LaTeX-Kompilierung am Smartphone.',
  },
]);

export function sha256Text(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

/**
 * Pure 3-way hash comparison for conflict-safe synchronization.
 * Never silently overwrites when both local and remote changed since baseHash.
 */
export function detectSyncConflict({ baseHash = '', localHash = '', remoteHash = '' } = {}) {
  const base = String(baseHash || '');
  const local = String(localHash || '');
  const remote = String(remoteHash || '');

  if (local === remote) {
    return { status: 'in-sync', action: 'noop', conflict: false };
  }
  if (!base) {
    if (!remote) return { status: 'local-ahead', action: 'push', conflict: false };
    if (!local) return { status: 'remote-ahead', action: 'pull', conflict: false };
    return { status: 'conflict', action: 'resolve', conflict: true, reason: 'Beide Seiten enthalten abweichende Inhalte ohne gemeinsame Basis.' };
  }
  if (local === base && remote !== base) {
    return { status: 'remote-ahead', action: 'pull', conflict: false };
  }
  if (remote === base && local !== base) {
    return { status: 'local-ahead', action: 'push', conflict: false };
  }
  return {
    status: 'conflict',
    action: 'resolve',
    conflict: true,
    reason: 'Sowohl die lokale Datei als auch die Cloud-Version wurden seit dem letzten Abgleich geändert.',
  };
}

function manifestFileFor(sourcePath) {
  const dir = projectMetaDir(sourcePath);
  return assertPathWithin(dir, path.join(dir, 'sync-manifest.json'));
}

export function readSyncManifest(sourcePath) {
  const file = manifestFileFor(sourcePath);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {
      version: 1,
      provider: 'local-folder',
      baseHash: '',
      lastSyncedAt: null,
      deviceId: '',
      pendingConflicts: [],
      history: [],
    };
  }
}

export function writeSyncManifest(sourcePath, manifest) {
  const file = manifestFileFor(sourcePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2), 'utf8');
  return manifest;
}

export function evaluateProjectSync(sourcePath, { remoteText = null, provider = '' } = {}) {
  const localText = readSourceText(sourcePath);
  const localHash = sha256Text(localText);
  const manifest = readSyncManifest(sourcePath);
  const effectiveRemote = remoteText === null || remoteText === undefined ? localText : String(remoteText);
  const remoteHash = sha256Text(effectiveRemote);
  const check = detectSyncConflict({
    baseHash: manifest.baseHash || localHash,
    localHash,
    remoteHash,
  });
  return {
    ok: true,
    provider: provider || manifest.provider || 'local-folder',
    localHash,
    remoteHash,
    baseHash: manifest.baseHash || '',
    lastSyncedAt: manifest.lastSyncedAt || null,
    ...check,
    providers: SYNC_PROVIDERS,
  };
}

export function applySyncQueueItems(sourcePath, { items = [], resolution = 'keep-local', deviceId = 'web' } = {}) {
  if (!Array.isArray(items)) {
    throw new Error('Ungültige Sync-Warteschlange.');
  }
  const manifest = readSyncManifest(sourcePath);
  let currentText = readSourceText(sourcePath);
  let applied = 0;
  let conflicts = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'source-update' && typeof item.tex === 'string') {
      const currentHash = sha256Text(currentText);
      const incomingHash = sha256Text(item.tex);
      const baseHash = String(item.baseHash || manifest.baseHash || currentHash);
      const check = detectSyncConflict({
        baseHash,
        localHash: currentHash,
        remoteHash: incomingHash,
      });

      if (check.conflict && resolution === 'detect') {
        conflicts.push({
          id: String(item.id || crypto.randomUUID()),
          reason: check.reason,
          localHash: currentHash,
          incomingHash,
          queuedAt: item.queuedAt || new Date().toISOString(),
        });
        continue;
      }

      if (check.conflict && resolution === 'keep-both') {
        const conflictDir = path.join(projectMetaDir(sourcePath), 'conflicts');
        fs.mkdirSync(conflictDir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const copyPath = assertPathWithin(conflictDir, path.join(conflictDir, `conflict-${stamp}.tex`));
        fs.writeFileSync(copyPath, item.tex, 'utf8');
        applied += 1;
        continue;
      }

      if (!check.conflict || resolution === 'accept-incoming') {
        if (incomingHash !== currentHash) {
          saveSourceText(sourcePath, item.tex);
          currentText = item.tex;
        }
        applied += 1;
      } else {
        // resolution === 'keep-local'
        applied += 1;
      }
    }
  }

  const finalHash = sha256Text(currentText);
  manifest.baseHash = finalHash;
  manifest.lastSyncedAt = new Date().toISOString();
  manifest.deviceId = String(deviceId || 'web').slice(0, 64);
  manifest.pendingConflicts = conflicts;
  manifest.history = [
    ...(Array.isArray(manifest.history) ? manifest.history.slice(-19) : []),
    { at: manifest.lastSyncedAt, applied, conflicts: conflicts.length, hash: finalHash.slice(0, 12) },
  ];
  writeSyncManifest(sourcePath, manifest);

  return {
    ok: true,
    applied,
    conflicts,
    baseHash: finalHash,
    lastSyncedAt: manifest.lastSyncedAt,
  };
}
