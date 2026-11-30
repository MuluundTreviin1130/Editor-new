import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';

const derive = promisify(pbkdf2);
const hash = (password, salt) => derive(password, salt, 600_000, 32, 'sha256');

export function localAccount(file) {
  return async (email, password, registering) => {
    if (registering) {
      const salt = randomBytes(32);
      const digest = await hash(password, salt);
      await mkdir(dirname(file), {recursive:true});
      try {
        await writeFile(file, JSON.stringify({email, salt:salt.toString('hex'), hash:digest.toString('hex')}),
          {flag:'wx', mode:0o600});
      } catch (error) {
        if (error.code === 'EEXIST') return 'already-registered';
        throw error;
      }
      return 'verified';
    }
    let stored;
    try {
      stored = JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return 'setup-required';
      throw error;
    }
    const digest = await hash(password, Buffer.from(stored.salt, 'hex'));
    const expected = Buffer.from(stored.hash, 'hex');
    return email === stored.email && expected.length === digest.length && timingSafeEqual(digest, expected)
      ? 'verified' : 'incorrect';
  };
}
