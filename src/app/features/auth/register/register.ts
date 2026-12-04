import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
    FormField,
    form,
    minLength,
    required,
    submit,
    email,
    validate,
} from '@angular/forms/signals';
import { AuthService } from '@core/auth/services/auth';
import type { RegisterData, VendorRegisterFormData } from '@core/auth/models/auth.models';
import { USER_ROLES } from '@core/models/user/user-role';
import { I18nService } from '@core/services/i18n/i18n';

@Component({
    selector: 'app-register',
    imports: [TranslatePipe, RouterLink, FormField],
    templateUrl: './register.html',
})
export class Register {
    private readonly authService = inject(AuthService);
    private readonly i18n = inject(I18nService);
    private readonly router = inject(Router);

    registerModel = signal<VendorRegisterFormData>({
        businessName: '',
        email: '',
        password: '',
        description: '',
    });

    registerForm = form(this.registerModel, (path) => {
        required(path.businessName, { message: () => this.i18n.t('common.businessNameIsRequired') });
        minLength(path.businessName, 2, { message: () => this.i18n.t('common.businessNameMustHaveAtLeast2Characters') });

        required(path.email, { message: () => this.i18n.t('common.emailIsRequired') });
        email(path.email, { message: () => this.i18n.t('common.enterAValidEmailAddress') });

        required(path.password, { message: () => this.i18n.t('common.passwordIsRequired') });
        minLength(path.password, 8, { message: () => this.i18n.t('common.passwordMustHaveAtLeast8Characters') });
        validate(path.password, ({ value }) => {
            const password = value();
            const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/;
            if (password && !passwordRegex.test(password)) {
                return {
                    message: this.i18n.t('common.includeAnUppercaseLetterALowercaseLetterANumber'),
                    kind: 'error',
                };
            }
            return null;
        });
    });

    showPassword = signal(false);

    get isLoading() {
        return this.authService.isLoading;
    }

    get error() {
        return this.authService.error;
    }

    togglePasswordVisibility(): void {
        this.showPassword.update((v) => !v);
    }

    isFieldInvalid(fieldName: keyof VendorRegisterFormData): boolean {
        const fieldSignal = this.registerForm[fieldName];
        if (!fieldSignal) return false;

        const field = fieldSignal();
        return field && field.touched() && field.errors().length > 0;
    }

    onSubmit(event: Event): void {
        event.preventDefault();

        submit(this.registerForm, async () => {

            const formValue = this.registerForm().value();
            const description = formValue.description.trim();
            const registration: RegisterData = {
                email: formValue.email.trim(),
                password: formValue.password,
                role: USER_ROLES.VENDOR,
                vendorProfile: {
                    businessName: formValue.businessName.trim(),
                    ...(description ? { description } : {}),
                },
            };
            const success = await this.authService.register(registration);

            if (success) {
                this.router.navigateByUrl(this.authService.getPostAuthRoute());
            }
        });
    }
}
