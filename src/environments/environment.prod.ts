/**
 * Production environment configuration.
 * API calls use same-origin relative paths behind the reverse proxy.
 */
export const environment = {
  production: true,
  apiBaseUrl: '/api',
} as const;
