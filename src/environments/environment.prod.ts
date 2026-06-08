/**
 * Production environment configuration.
 * apiBaseUrl will be set to the actual ITU backend endpoint before go-live.
 */
export const environment = {
  production: true,
  apiBaseUrl: 'https://api.itu.int/pp26/api',
} as const;
