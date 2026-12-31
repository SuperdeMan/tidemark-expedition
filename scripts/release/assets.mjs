// Old sheets replaced by complete reaction atlases. Keep masters in the private
// workspace. The source snapshot, Windows build and offline checks share this filter.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const archived = new Set([
  ...[
    'boss_hell_steel_king',
    'boss_tau_beast',
    'dojo_mirror_apc',
    'dojo_void_ferman',
    'elite_goblin_captain',
    'elite_thunder_kinol',
    'mob_tau_guard',
  ].map((id) => 'art/world/foes/' + id + '.webp'),
  'art/world/reactions/boss_hell_steel_king.webp',
]);

export const BGM_CANDIDATE_IDS = new Set([
  'town',
  'field',
  'boss',
  'clear',
  'abyss',
  'anton',
]);

function sha256File(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export function loadBgmManifest(manifestPath = 'data/audio/bgm.json', publicRoot = 'public') {
  if (!fs.existsSync(manifestPath)) {
    throw Error('Missing BGM manifest: ' + manifestPath);
  }
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!raw || raw.schemaVersion !== 1 || !Array.isArray(raw.tracks) || raw.tracks.length === 0) {
    throw Error('Invalid BGM manifest structure in ' + manifestPath);
  }
  const seenIds = new Set();
  const seenFiles = new Set();
  const tracks = [];
  for (const track of raw.tracks) {
    if (!track || typeof track !== 'object') {
      throw Error('Invalid BGM track entry in ' + manifestPath);
    }
    const { id, file, bpm, bars, sampleRate, channels, loopStartFrame, loopEndFrame, trimDb, sha256 } = track;
    if (typeof id !== 'string' || !BGM_CANDIDATE_IDS.has(id)) {
      throw Error('Unsupported BGM track id: ' + String(id));
    }
    if (seenIds.has(id)) {
      throw Error('Duplicate BGM track id: ' + id);
    }
    seenIds.add(id);

    const expectedFile = 'audio/bgm/' + id + '.ogg';
    if (file !== expectedFile) {
      throw Error('Out-of-bounds or non-canonical BGM path for ' + id + ': ' + String(file));
    }
    if (seenFiles.has(file)) {
      throw Error('Duplicate BGM file path: ' + file);
    }
    seenFiles.add(file);

    if (
      typeof bpm !== 'number' || !Number.isFinite(bpm) || bpm <= 0 ||
      !Number.isInteger(bars) || bars <= 0 ||
      !Number.isInteger(sampleRate) || sampleRate <= 0 ||
      !Number.isInteger(channels) || channels < 1 || channels > 2 ||
      !Number.isInteger(loopStartFrame) || loopStartFrame < 0 ||
      !Number.isInteger(loopEndFrame) || loopEndFrame <= loopStartFrame ||
      typeof trimDb !== 'number' || !Number.isFinite(trimDb)
    ) {
      throw Error('Invalid BGM numeric metadata for ' + id);
    }
    if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
      throw Error('Missing or malformed sha256 in BGM manifest for ' + id);
    }
    const absPath = path.resolve(publicRoot, file);
    const resolvedRoot = path.resolve(publicRoot);
    if (!absPath.startsWith(resolvedRoot + path.sep)) {
      throw Error('BGM path escapes public root: ' + file);
    }
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
      throw Error('Missing registered BGM file: public/' + file);
    }
    const actualSha = sha256File(absPath);
    if (actualSha !== sha256) {
      throw Error(`BGM digest mismatch for ${file}: expected ${sha256}, got ${actualSha}`);
    }
    tracks.push(track);
  }
  return { schemaVersion: raw.schemaVersion, tracks };
}

export function releaseAudioAssets(manifestPath = 'data/audio/bgm.json', publicRoot = 'public') {
  return loadBgmManifest(manifestPath, publicRoot).tracks.map((t) => t.file).sort();
}

export function releaseAssets(manifestPath = 'data/audio/bgm.json', publicRoot = 'public') {
  const registeredAudio = new Set(releaseAudioAssets(manifestPath, publicRoot));
  const seenAudio = new Set();
  const files = [];
  const visit = (folder) => {
    for (const entry of fs.readdirSync(path.join(publicRoot, folder), { withFileTypes: true })) {
      const name = path.posix.join(folder, entry.name);
      if (entry.isDirectory()) {
        visit(name);
      } else if (!entry.isFile()) {
        throw Error('Unexpected non-file asset: ' + name);
      } else if (/^[a-zA-Z0-9_./-]+\.(webp|ico)$/.test(name)) {
        if (!archived.has(name)) files.push(name);
      } else if (/^audio\/bgm\/[a-z0-9_-]+\.ogg$/.test(name)) {
        if (!registeredAudio.has(name)) {
          throw Error('Unregistered BGM audio file in public/: ' + name);
        }
        seenAudio.add(name);
        files.push(name);
      } else {
        throw Error('Unexpected asset: ' + name);
      }
    }
  };
  visit('');
  for (const required of registeredAudio) {
    if (!seenAudio.has(required)) {
      throw Error('Registered BGM file not discovered under public/: ' + required);
    }
  }
  return files.sort();
}
