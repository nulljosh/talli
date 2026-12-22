// BCeID locks an account after a few wrong passwords. So a password BC has refused is never tried again by itself, and
// the same one typed or re-sent within the hour is answered from here. A new password, or one that works, clears it.
const crypto = require('crypto');

const KEY = 'signin-refused';
const HOUR = 60 * 60 * 1000;

const isRefused = (error) => /invalid bceid credentials|password expired|must be changed|^invalid credentials|password has expired/i.test(String(error || ''));

// load(userId, key, fallback) and save(userId, key, data) are the per-user store. secret keys the mark, so the store
// alone says nothing about the password.
function createSignInGuard({ load, save, secret, now = Date.now }) {
  const markOf = (userId, password) => crypto.createHmac('sha256', secret).update(`${userId}:${password}`).digest('hex');
  const local = new Map(); // same answer without the store, and while a write is on its way
  const read = async (userId) => local.get(userId) || (await load(userId, KEY, null).catch(() => null));

  async function refusal(userId, password, { within = Infinity } = {}) {
    const seen = await read(userId);
    // Not sure it was the password (sure: false): hold off for an hour, no longer.
    const limit = seen?.sure === false ? HOUR : within;
    if (!seen?.mark || seen.mark !== markOf(userId, password) || now() - seen.at > limit) return null;
    return seen.error;
  }

  async function note(userId, password, result) {
    if (!result) return result;
    if (!result.success && isRefused(result.error)) {
      const data = { mark: markOf(userId, password), at: now(), error: result.error, sure: result.unclear !== true };
      local.set(userId, data);
      await Promise.resolve(save(userId, KEY, data)).catch(() => {});
    } else if (result.success && (await read(userId))?.mark) {
      local.delete(userId);
      await Promise.resolve(save(userId, KEY, {})).catch(() => {});
    }
    return result;
  }

  return {
    // The background refresh: a refused password waits for the person to sign in again.
    async pull(userId, password, run) {
      const error = await refusal(userId, password);
      return error ? { success: false, error, refused: true } : note(userId, password, await run());
    },
    // Somebody pressed Sign in, or an app sent its saved login again.
    async signIn(userId, password, run) {
      const error = await refusal(userId, password, { within: HOUR });
      return error ? { success: false, error, refused: true } : note(userId, password, await run());
    },
  };
}

module.exports = { createSignInGuard, isRefused };
