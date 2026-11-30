import type { HttpRequest } from '@angular/common/http';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';

export function getCredentialRequestKind({ method, url }: HttpRequest<unknown>): 'login' | 'register' | null {
    if (method !== 'POST') return null;
    if (url === API_ENDPOINTS.AUTH.LOGIN) return 'login';
    if (url === API_ENDPOINTS.AUTH.REGISTER) return 'register';
    return null;
}
