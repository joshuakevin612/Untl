import { invoke as rawInvoke } from '@forge/bridge';

export class AppError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // notfound | forbidden | network | unknown
  }
}

function classify(e) {
  if (e instanceof AppError) return e;
  const m = (e && e.message) || String(e);
  if (/not found|NOT_FOUND/i.test(m)) return new AppError('notfound', m);
  if (/cannot view|permission|forbidden|\b40[13]\b/i.test(m)) return new AppError('forbidden', m);
  if (/network|fetch|timed? ?out|offline/i.test(m)) return new AppError('network', m);
  return new AppError('unknown', m);
}

export async function call(name, payload) {
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('Request timed out')), 20000));
  try {
    return await Promise.race([rawInvoke(name, payload), timeout]);
  } catch (e) {
    throw classify(e);
  }
}
