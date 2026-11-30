export const USER_ROLES = {
    ADMIN: 'admin',
    VENDOR: 'vendor',
    CONSUMER: 'consumer',
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];
