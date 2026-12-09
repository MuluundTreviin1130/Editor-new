import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './projects.js';

const DICT_DIR = path.join(ROOT, 'data');
const DICT_FILE = path.join(DICT_DIR, 'user_dictionary.json');

function normalizeWord(raw) {
  return String(raw || '')
    .replace(/[.,;:!?()[\]{}"'«»„“‚‘]/g, '')
    .trim();
}

function readRawList() {
  try {
    if (!fs.existsSync(DICT_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(DICT_FILE, 'utf8'));
    const list = Array.isArray(parsed?.words) ? parsed.words : Array.isArray(parsed) ? parsed : [];
    return [...new Set(list.map(normalizeWord).filter((w) => w.length >= 2 && w.length <= 80))];
  } catch {
    return [];
  }
}

function writeRawList(words) {
  fs.mkdirSync(DICT_DIR, { recursive: true });
  const sorted = [...new Set(words.map(normalizeWord).filter((w) => w.length >= 2 && w.length <= 80))].sort((a, b) =>
    a.localeCompare(b, 'de', { sensitivity: 'base' })
  );
  fs.writeFileSync(DICT_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), words: sorted }, null, 2), 'utf8');
  return sorted;
}

export function getUserDictionary() {
  return readRawList();
}

export function addUserDictionaryWord(rawWord) {
  const clean = normalizeWord(rawWord);
  if (!clean || clean.length < 2) throw new Error('Bitte ein gültiges Wort für das Wörterbuch angeben.');
  const existing = readRawList();
  const low = clean.toLowerCase();
  if (!existing.some((w) => w.toLowerCase() === low)) {
    existing.push(clean);
  }
  return writeRawList(existing);
}

export function removeUserDictionaryWord(rawWord) {
  const clean = normalizeWord(rawWord).toLowerCase();
  const existing = readRawList().filter((w) => w.toLowerCase() !== clean);
  return writeRawList(existing);
}
