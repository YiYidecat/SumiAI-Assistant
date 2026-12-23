import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';

export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  username: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface UserInfo {
  id: string;
  username: string;
  email: string;
}

const TOKEN_KEY = 'yiyicat_access_token';
const USER_KEY  = 'yiyicat_user_info';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http   = inject(HttpClient);
  private readonly router = inject(Router);

  readonly token      = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  readonly userInfo   = signal<UserInfo | null>(this._loadUser());
  readonly isLoggedIn = computed(() => !!this.token());

  register(payload: RegisterPayload): Observable<UserInfo> {
    return this.http.post<UserInfo>('/api/v1/auth/register', payload);
  }

  login(payload: LoginPayload): Observable<TokenResponse> {
    return this.http.post<TokenResponse>('/api/v1/auth/login', payload).pipe(
      tap(res => {
        this.token.set(res.access_token);
        localStorage.setItem(TOKEN_KEY, res.access_token);
        // Fetch user profile after login so sidebar can show username
        this.http.get<UserInfo>('/api/v1/auth/me').subscribe({
          next: user => {
            this.userInfo.set(user);
            localStorage.setItem(USER_KEY, JSON.stringify(user));
          },
          error: () => {
            // Non-fatal: sidebar falls back to 'User'
          }
        });
      })
    );
  }

  logout(): void {
    this.token.set(null);
    this.userInfo.set(null);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.router.navigate(['/login']);
  }

  getAuthHeaders(): Record<string, string> {
    const t = this.token();
    return t ? { Authorization: `Bearer ${t}` } : {};
  }

  private _loadUser(): UserInfo | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}
