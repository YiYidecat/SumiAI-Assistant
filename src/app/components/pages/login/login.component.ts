import { Component, signal, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { redirectQueryParams, resolveSafeRedirect } from '../../../utils/safe-redirect';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent implements OnInit {
  private readonly auth   = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route  = inject(ActivatedRoute);

  readonly loginQueryParams = redirectQueryParams(this.route.snapshot.queryParamMap.get('redirect'));

  readonly username  = signal('');
  readonly password  = signal('');
  readonly isLoading = signal(false);
  readonly errorMsg  = signal('');
  readonly infoMsg   = signal('');

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('reason') === 'session_expired') {
      this.infoMsg.set('Your session has expired. Please sign in again.');
    }
  }

  onSubmit(): void {
    const u = this.username().trim();
    const p = this.password().trim();
    if (!u || !p) { this.errorMsg.set('Please fill in all fields.'); return; }

    this.isLoading.set(true);
    this.errorMsg.set('');

    this.auth.login({ username: u, password: p }).subscribe({
      next:  () => {
        const target = resolveSafeRedirect(
          this.route.snapshot.queryParamMap.get('redirect'),
          '/pp-documents-agent',
        );
        void this.router.navigateByUrl(target);
      },
      error: (err) => {
        this.errorMsg.set(err?.error?.detail ?? 'Login failed. Please check your credentials.');
        this.isLoading.set(false);
      },
    });
  }
}
