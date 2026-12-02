import { TranslatePipe, UiTextPipe } from '@core/services/i18n/translation-pipes';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  FormField,
  form,
  minLength,
  required,
  submit,
  email,
} from '@angular/forms/signals';
import { AuthService } from '@core/auth/services/auth';
import type { LoginData } from '@core/auth/models/auth.models';

@Component({
  selector: 'app-login',
  imports: [TranslatePipe, UiTextPipe, FormField],
  templateUrl: './login.html',
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly demoCredentials: LoginData = {
    email: 'decor@decor.com',
    password: 'Decordemo123@',
  };

  loginModel = signal<LoginData>({
    ...this.demoCredentials,
  });

  loginForm = form(this.loginModel, (path) => {

    required(path.email, { message: 'El correo electrónico es requerido' });

    email(path.email, { message: 'Ingresa un correo electrónico válido' });

    required(path.password, { message: 'La contraseña es requerida' });
    minLength(path.password, 6, { message: 'La contraseña debe tener al menos 6 caracteres' });
  });

  showPassword = signal(false);

  readonly isLoading = this.authService.isLoading;
  readonly error = signal<string | null>(null);

  togglePasswordVisibility(): void {
    this.showPassword.update((v) => !v);
  }

  isFieldInvalid(fieldName: keyof LoginData): boolean {
    const fieldSignal = this.loginForm[fieldName];
    if (!fieldSignal) return false;

    const field = fieldSignal();
    return field && field.touched() && field.errors().length > 0;
  }

  onSubmit(event: Event): void {
    event.preventDefault();

    submit(this.loginForm, async () => {
      this.error.set(null);
      const result = await this.authService.login(this.loginForm().value());
      if (this.destroyRef.destroyed) return;

      if (result.success) {
        await this.router.navigateByUrl(this.getSafeReturnUrl());
      } else {
        this.error.set(result.message);
      }
    });
  }

  private getSafeReturnUrl(): string {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    return returnUrl?.startsWith('/') && !returnUrl.startsWith('//')
      ? returnUrl
      : this.authService.getPostAuthRoute();
  }
}
