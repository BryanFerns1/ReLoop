import type {
  ActivityItem,
  LogisticsShipment,
  MatchOpportunity,
  MaterialListing,
  OrganisationOption,
  VerificationRecord,
} from '@/types/platform';

export const SAMPLE_ORGS: OrganisationOption[] = [
  { id: 'org-1', name: 'Belagavi Precision Castings (Sample)', role: 'Both', location: 'Udyambag, Belagavi' },
  { id: 'org-2', name: 'Kakati Polymer Works (Sample)', role: 'Supplier', location: 'Kakati, Belagavi' },
];

export const SAMPLE_LISTINGS: MaterialListing[] = [
  {
    id: 'MAT-104',
    organisationId: 'org-1',
    materialId: 'm-104',
    title: 'Foundry Silica Sand (Reclaimed)',
    category: 'Mineral Fines',
    quantity: '42 MT',
    grade: 'Grade A · <2% moisture',
    location: 'Udyambag Industrial Area',
    status: 'Active',
    updatedAt: '2h ago',
  },
  {
    id: 'MAT-109',
    organisationId: 'org-1',
    materialId: 'm-109',
    title: '6061 Aluminium Turning Scrap',
    category: 'Non-Ferrous Metal',
    quantity: '8.5 MT',
    grade: 'Clean · Segregated',
    location: 'Auto Nagar, Belagavi',
    status: 'Matched',
    updatedAt: '5h ago',
  },
  {
    id: 'MAT-112',
    organisationId: 'org-2',
    materialId: 'm-112',
    title: 'HDPE Injection Mold Purge',
    category: 'Polymers',
    quantity: '14 MT',
    grade: 'Natural · Unfilled',
    location: 'Kakati Industrial Zone',
    status: 'Pending Verification',
    updatedAt: '1d ago',
  },
];

export const SAMPLE_MATCHES: MatchOpportunity[] = [
  {
    id: 'MCH-21',
    material: 'Foundry Silica Sand (Reclaimed)',
    targetIndustry: 'Precast Concrete & Paver Manufacturing',
    compatibilityScore: 96,
    estimatedVolume: '40 MT / month',
    distanceKm: 11,
    status: 'Recommended',
  },
  {
    id: 'MCH-24',
    material: '6061 Aluminium Turning Scrap',
    targetIndustry: 'Secondary Alloy Ingot Casting',
    compatibilityScore: 93,
    estimatedVolume: '8.5 MT / batch',
    distanceKm: 6,
    status: 'In Review',
  },
  {
    id: 'MCH-29',
    material: 'HDPE Injection Mold Purge',
    targetIndustry: 'Industrial Piping & Conduit Extrusion',
    compatibilityScore: 89,
    estimatedVolume: '12 MT / month',
    distanceKm: 18,
    status: 'Recommended',
  },
];

export const SAMPLE_ACTIVITY: ActivityItem[] = [
  {
    id: 'ACT-1',
    action: 'Compatibility match generated',
    subject: 'Foundry Silica Sand → Precast Concrete (96%)',
    timestamp: '18 mins ago',
    type: 'match',
  },
  {
    id: 'ACT-2',
    action: 'Assay certificate uploaded',
    subject: 'Batch MAT-109 · 6061 Aluminium',
    timestamp: '3 hours ago',
    type: 'verification',
  },
  {
    id: 'ACT-3',
    action: 'Dispatch scheduled',
    subject: 'Udyambag Hub → Kakati Zone (12 MT)',
    timestamp: 'Yesterday',
    type: 'logistics',
  },
];

export const SAMPLE_VERIFICATIONS: VerificationRecord[] = [
  {
    id: 'VER-01',
    batchCode: 'BATCH-BGM-401',
    material: 'Foundry Silica Sand (Reclaimed)',
    labStatus: 'Verified',
    submittedAt: '2026-12-03',
  },
  {
    id: 'VER-02',
    batchCode: 'BATCH-BGM-408',
    material: 'HDPE Injection Mold Purge',
    labStatus: 'Pending Assay',
    submittedAt: '2026-12-04',
  },
];

export const SAMPLE_SHIPMENTS: LogisticsShipment[] = [
  {
    id: 'SHP-88',
    route: 'Udyambag → Kakati',
    material: 'Foundry Silica Sand (18 MT)',
    carrier: 'Regional Flatbed Fleet',
    eta: 'Today, 16:30',
    state: 'In Transit',
  },
  {
    id: 'SHP-91',
    route: 'Auto Nagar → Macche',
    material: '6061 Aluminium Scrap (8.5 MT)',
    carrier: 'Covered Container',
    eta: 'Tomorrow, 09:00',
    state: 'Scheduled',
  },
];
