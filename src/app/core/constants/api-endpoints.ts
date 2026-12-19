import { environment } from "@environments/environment";

const BASE = environment.apiUrl;

export const API_ENDPOINTS = {
    AUTH: {
        LOGIN: `${BASE}/auth/login`,
        REGISTER: `${BASE}/auth/register`,
    },
    CATEGORIES: {
        BASE: `${BASE}/categories`,
        SELECTABLE: `${BASE}/categories/selectable`,
    },
    MARKETS: {
        BASE: `${BASE}/markets`,
        CONTEXT: `${BASE}/markets/context`,
        BOOTSTRAP: `${BASE}/markets/bootstrap`,
    },
    PRODUCTS: {
        BASE: `${BASE}/products`,
        MY_PRODUCTS: `${BASE}/products/my-products`,
        PUBLICATION_MARKET: `${BASE}/products/publication-market`,
        UPDATE_PRODUCT: `${BASE}/products`,
    },
    ROOM_PROJECTS: `${BASE}/room-projects`,
    QUOTATIONS: {
        BASE: `${BASE}/quotations`,
    },
    FILES: {
        BASE: `${BASE}/files`,
        UPLOAD: `${BASE}/files/upload-url`,
    },
    USERS: {
        ME: `${BASE}/users/me`,
        VENDOR: `${BASE}/users/vendor`,
    },
    AI: {
        ROOM_DESIGN: `${BASE}/ai/room-design`,
        HYBRID_SEARCH: `${BASE}/ai/hybrid`,
        VIRTUAL_STAGING: `${BASE}/ai/virtual-staging`,
        VIRTUAL_STAGING_UPLOAD: `${BASE}/ai/virtual-staging/upload-url`,
    }
} as const;
