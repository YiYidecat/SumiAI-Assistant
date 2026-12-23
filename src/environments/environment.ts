/**
 * Development environment configuration.
 * API calls use relative paths proxied by the dev server (proxy.conf.json).
 */
export const environment = {
  production: false,
  apiBaseUrl: '/api',
} as const;
