import type { UserRole } from './user-role';

export interface BusinessHoursItem {
  open: string;
  close: string;
  isClosed?: boolean;
}

export type BusinessHours = Partial<Record<string, BusinessHoursItem>>;

export interface SocialLink {
    name: string;
    url: string;
    icon: 'language' | 'instagram' | 'pinterest' | 'facebook' | 'twitter' | 'linkedin';
}

export interface VendorProfile {
    id?: string;
    userId?: string;
    businessName: string;
    description: string | null;
    logoUrl: string | null;
    coverImage: string | null;
    aboutMe: string | null;
    socialLinks: SocialLink[] | null;
    businessHours: BusinessHours | null;
    isVerified?: boolean;
    offersRepairs?: boolean;
    repairScope?: string | null;
    repairDetails?: string | null;
    repairsExternalProducts?: boolean;
}

export interface UpdateVendorProfilePayload {
    vendorProfile: {
        businessName?: string;
        description?: string;
        logoUrl?: string;
        coverImage?: string;
        aboutMe?: string;
        socialLinks?: SocialLink[];
        businessHours?: BusinessHours;
        offersRepairs?: boolean;
        repairScope?: string;
        repairDetails?: string;
        repairsExternalProducts?: boolean;
    };
}

export interface VendorResponse {
    id: string;
    role: UserRole;
    createdAt: string;
    vendorProfile: VendorProfile;
}
