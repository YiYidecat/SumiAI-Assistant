import { inject } from '@angular/core';
import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

/**
 * HTTP interceptor — two responsibilities:
 *  1. Attach JWT Bearer token to every outbound /api request.
 *  2. On 401 response, clear the stored token and redirect to /login
 *     (handles token expiry transparently without any per-component logic).
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  // Only intercept requests to our own backend API
  if (!req.url.startsWith('/api')) {
    return next(req);
  }

  const auth   = inject(AuthService);
  const router = inject(Router);
  const token  = auth.token();

  // Attach token if present
  const authedReq = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(authedReq).pipe(
    catchError((err: HttpErrorResponse) => {
      const isAuthEndpoint =
        req.url.includes('/api/v1/auth/login') || req.url.includes('/api/v1/auth/register');
      if (err.status === 401 && token && !isAuthEndpoint) {
        // Existing session token was rejected — clear session and redirect to login
        auth.token.set(null);
        auth.userInfo.set(null);
        localStorage.removeItem('yiyicat_access_token');
        localStorage.removeItem('yiyicat_user_info');
        const currentUrl = router.url && router.url !== '/' ? router.url : undefined;
        void router.navigate(['/login'], {
          queryParams: {
            reason: 'session_expired',
            ...(currentUrl ? { redirect: currentUrl } : {}),
          },
        });
      }
      return throwError(() => err);
    })
  );
};
