import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, UrlSerializer } from '@angular/router';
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
import { returnDestination } from '@core/auth/services/return-url';
import { USER_ROLES } from '@core/models/user/user-role';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';

@Component({
  selector: 'app-login',
  imports: [TranslatePipe, FormField],
  templateUrl: './login.html',
})
export class Login {
  private readonly authService = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly urlSerializer = inject(UrlSerializer);
  private readonly destroyRef = inject(DestroyRef);

  readonly demoCredentials: LoginData = {
    email: 'decor@decor.com',
    password: 'Decordemo123@',
  };

  loginModel = signal<LoginData>({
    ...this.demoCredentials,
  });

  loginForm = form(this.loginModel, (path) => {

    required(path.email, { message: () => this.i18n.t('common.emailIsRequired') });

    email(path.email, { message: () => this.i18n.t('common.enterAValidEmailAddress') });

    required(path.password, { message: () => this.i18n.t('common.passwordIsRequired') });
    minLength(path.password, 6, { message: () => this.i18n.t('common.passwordMustHaveAtLeast6Characters') });
  });

  showPassword = signal(false);

  readonly isLoading = this.authService.isLoading;
  readonly error = signal<TranslationKey | null>(null);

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
        const destination = returnDestination(
          this.route.snapshot.queryParamMap.get('returnUrl'),
          this.urlSerializer,
          this.authService.currentUser()?.role === USER_ROLES.VENDOR,
        );
        await this.router.navigateByUrl(destination ?? this.authService.getPostAuthRoute());
      } else {
        this.error.set(result.message);
      }
    });
  }

}
