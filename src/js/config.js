const env = import.meta.env || {};
export const config = {
  url: env.VITE_SUPABASE_URL || '',
  key: env.VITE_SUPABASE_PUBLISHABLE_KEY || '',
  base: env.BASE_URL || '/',
};
export const configured =
  /^https?:\/\//.test(config.url) &&
  !config.url.includes('YOUR_PROJECT') &&
  config.key.startsWith('sb_publishable_');
export const appUrl = (path) => `${config.base}${path.replace(/^\//, '')}`;
