import type { VendorProfile } from '../vendor-profile';

export function vendorProfileFixture(): VendorProfile {
  return {
    businessName: 'Store one',
    description: 'Furniture made locally',
    logoUrl: null,
    coverImage: null,
    aboutMe: 'A family workshop',
    offersRepairs: true,
    repairScope: 'Tapizado',
    repairsExternalProducts: true,
    businessHours: { monday: { open: '09:00', close: '18:00' } },
    socialLinks: [{ name: 'Website', icon: 'language', url: 'https://example.com' }],
  };
}
