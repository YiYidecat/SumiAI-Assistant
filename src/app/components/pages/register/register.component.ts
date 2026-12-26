import { Component, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { redirectQueryParams } from '../../../utils/safe-redirect';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css',
})
export class RegisterComponent {
  private readonly auth   = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route  = inject(ActivatedRoute);

  readonly registerQueryParams = redirectQueryParams(this.route.snapshot.queryParamMap.get('redirect'));

  readonly username   = signal('');
  readonly email      = signal('');
  readonly password   = signal('');
  readonly isLoading  = signal(false);
  readonly errorMsg   = signal('');
  readonly successMsg = signal('');

  onSubmit(): void {
    const u = this.username().trim();
    const e = this.email().trim();
    const p = this.password().trim();

    if (!u || !e || !p) { this.errorMsg.set('Please fill in all fields.'); return; }
    if (p.length < 6)   { this.errorMsg.set('Password must be at least 6 characters.'); return; }

    this.isLoading.set(true);
    this.errorMsg.set('');

    this.auth.register({ username: u, email: e, password: p }).subscribe({
      next: () => {
        this.successMsg.set('Account created! Redirecting to login\u2026');
        setTimeout(() => {
          void this.router.navigate(['/login'], { queryParams: this.registerQueryParams });
        }, 1200);
      },
      error: (err) => {
        this.errorMsg.set(err?.error?.detail ?? 'Registration failed. Please try again.');
        this.isLoading.set(false);
      },
    });
  }
}
