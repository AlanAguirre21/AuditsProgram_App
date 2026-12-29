import crypto from 'node:crypto';

const PROCESS_PART = crypto.randomBytes(5).toString('hex');
let counter = crypto.randomInt(0, 0xffffff);

/** 24 hex characters: seconds + process + counter. Ids created later sort later. */
export function newId() {
  counter = (counter + 1) % 0x1000000;
  return Math.floor(Date.now() / 1000).toString(16).padStart(8, '0') + PROCESS_PART + counter.toString(16).padStart(6, '0');
}

export const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
