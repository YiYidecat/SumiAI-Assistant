import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { AuthService } from '../services/auth.service';

/**
 * Route guard — redirects unauthenticated users to /login.
 * Usage in routes:
 *   canActivate: [authGuard]
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth   = inject(AuthService);
  const router = inject(Router);

  if (auth.isLoggedIn()) {
    return true;
  }

  const queryParams = state.url && state.url !== '/' ? { redirect: state.url } : {};
  return router.createUrlTree(['/login'], { queryParams });
};
