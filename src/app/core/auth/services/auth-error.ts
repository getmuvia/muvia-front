import { getErrorMessage } from '@core/models/errors/api-error.model';

export function parseAuthError(error: unknown) {
    return getErrorMessage(error, {
        fallbackMessage: 'errors.authenticationFailed',
        statusMessages: {
            0: 'errors.couldNotConnectToTheServer',
            400: 'errors.reviewTheInformationYouEntered',
            401: 'errors.invalidCredentials',
            409: 'common.theUserAlreadyExists',
        },
    });
}
