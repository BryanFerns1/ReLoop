import type {
  Exchange,
  ImpactRecord,
  Inquiry,
  Match,
  MaterialListing,
  Organisation,
  Shipment,
  ShipmentState,
  TraceabilityEvent,
  Verification,
} from '@/types/platform';

const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

let organisations: Organisation[] = [
  {
    id: 'org-1',
    name: 'Belagavi Precision Castings (Sample)',
    industry: 'Foundry & Metallurgy',
    location: 'Udyambag, Belagavi',
    role: 'Both',
    verified: true,
  },
  {
    id: 'org-2',
    name: 'Kakati Polymer Works (Sample)',
    industry: 'Polymers & Packaging',
    location: 'Kakati, Belagavi',
    role: 'Supplier',
    verified: true,
  },
];

let listings: MaterialListing[] = [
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
    isDemo: true,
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
    isDemo: true,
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
    isDemo: true,
  },
];

const matches: Match[] = [
  {
    id: 'MCH-21',
    listingId: 'MAT-104',
    material: 'Foundry Silica Sand (Reclaimed)',
    targetIndustry: 'Precast Concrete & Paver Manufacturing',
    compatibilityScore: 96,
    estimatedVolume: '40 MT / month',
    distanceKm: 11,
    status: 'Recommended',
    propertyComparison: [
      { property: 'SiO2 Purity', source: '96.4%', target: '>= 92%', aligned: true },
      { property: 'Moisture Content', source: '1.8%', target: '<= 3.0%', aligned: true },
      { property: 'Grain Fineness (AFS)', source: '52 AFS', target: '45–60 AFS', aligned: true },
    ],
    missingEvidence: ['Sieve distribution certificate (optional for trial batch)'],
  },
  {
    id: 'MCH-24',
    listingId: 'MAT-109',
    material: '6061 Aluminium Turning Scrap',
    targetIndustry: 'Secondary Alloy Ingot Casting',
    compatibilityScore: 93,
    estimatedVolume: '8.5 MT / batch',
    distanceKm: 6,
    status: 'In Review',
    propertyComparison: [
      { property: 'Alloy Series', source: '6061', target: '6xxx', aligned: true },
      { property: 'Cutting Fluid Residue', source: '< 1.2%', target: '< 1.0%', aligned: false },
    ],
    missingEvidence: ['Centrifuge oil-separation log'],
  },
];

let verifications: Verification[] = [
  {
    id: 'VER-01',
    batchCode: 'BATCH-BGM-401',
    material: 'Foundry Silica Sand (Reclaimed)',
    labStatus: 'Verified',
    submittedAt: '2026-12-03',
    extractedProperties: [
      { key: 'SiO2', value: '96.4%', confidence: 'Simulated 98%' },
      { key: 'Moisture', value: '1.8%', confidence: 'Simulated 95%' },
    ],
  },
  {
    id: 'VER-02',
    batchCode: 'BATCH-BGM-408',
    material: 'HDPE Injection Mold Purge',
    labStatus: 'Pending Assay',
    submittedAt: '2026-12-04',
  },
];

let inquiries: Inquiry[] = [];

let exchanges: Exchange[] = [
  {
    id: 'EXC-301',
    listingId: 'MAT-104',
    material: 'Foundry Silica Sand (18 MT)',
    supplierOrg: 'Belagavi Precision Castings (Sample)',
    receiverOrg: 'Kakati Precast Systems (Sample)',
    volume: '18 MT',
    createdAt: '2026-12-04',
    status: 'Active',
  },
];

let shipments: Shipment[] = [
  {
    id: 'SHP-88',
    exchangeId: 'EXC-301',
    route: 'Udyambag → Kakati',
    material: 'Foundry Silica Sand (18 MT)',
    carrier: 'Regional Flatbed Fleet',
    eta: 'Today, 16:30',
    state: 'In Transit',
  },
];

let traceabilityEvents: TraceabilityEvent[] = [
  {
    id: 'TRC-1',
    exchangeId: 'EXC-301',
    timestamp: '2026-12-04 09:15',
    title: 'Batch Listed & Verified',
    actor: 'Belagavi Precision Castings (Sample)',
    detail: 'Assay BATCH-BGM-401 confirmed.',
  },
  {
    id: 'TRC-2',
    exchangeId: 'EXC-301',
    timestamp: '2026-12-04 14:20',
    title: 'Exchange Initiated',
    actor: 'ReLoop Matching Engine (Demo)',
    detail: '18 MT allocated for precast concrete trial.',
  },
];

const impactRecords: ImpactRecord[] = [
  { id: 'IMP-1', label: 'Diverted Volume', value: '64.5 MT', note: 'Sample demo metric' },
  { id: 'IMP-2', label: 'Avg Haulage Distance', value: '11.6 km', note: 'Sample demo metric' },
  { id: 'IMP-3', label: 'Verified Batches', value: '14', note: 'Sample demo metric' },
];

export const demoService = {
  async listOrganisations(): Promise<Organisation[]> {
    await delay();
    return [...organisations];
  },

  async createOrganisation(input: Omit<Organisation, 'id' | 'verified'>): Promise<Organisation> {
    await delay();
    const created: Organisation = {
      ...input,
      id: `org-${Date.now()}`,
      verified: false,
    };
    organisations = [created, ...organisations];
    return created;
  },

  async listMarketplace(): Promise<MaterialListing[]> {
    await delay();
    return listings.filter((l) => l.status !== 'Draft');
  },

  async listInventory(): Promise<MaterialListing[]> {
    await delay();
    return [...listings];
  },

  async addMaterialListing(input: {
    organisationId: string;
    title: string;
    category: string;
    quantity: string;
    grade: string;
    location: string;
    publishNow: boolean;
  }): Promise<MaterialListing> {
    await delay();
    const created: MaterialListing = {
      id: `MAT-${Math.floor(200 + Math.random() * 700)}`,
      organisationId: input.organisationId,
      materialId: `m-${Date.now()}`,
      title: input.title,
      category: input.category,
      quantity: input.quantity,
      grade: input.grade,
      location: input.location,
      status: input.publishNow ? 'Active' : 'Draft',
      updatedAt: 'Just now',
      isDemo: true,
    };
    listings = [created, ...listings];
    return created;
  },

  async publishListing(id: string): Promise<MaterialListing | undefined> {
    await delay();
    listings = listings.map((l) => (l.id === id ? { ...l, status: 'Active', updatedAt: 'Just now' } : l));
    return listings.find((l) => l.id === id);
  },

  async listMatches(): Promise<Match[]> {
    await delay();
    return [...matches];
  },

  async listVerifications(): Promise<Verification[]> {
    await delay();
    return [...verifications];
  },

  async uploadSampleReport(fileName: string, material: string): Promise<Verification> {
    await delay(200);
    const created: Verification = {
      id: `VER-${Date.now()}`,
      batchCode: `BATCH-SIM-${Math.floor(100 + Math.random() * 899)}`,
      material,
      labStatus: 'Pending Assay',
      submittedAt: new Date().toISOString().slice(0, 10),
      extractedProperties: [
        { key: 'Source File', value: fileName, confidence: 'Simulated' },
        { key: 'Moisture', value: '1.9%', confidence: 'Simulated 94%' },
        { key: 'Purity', value: '95.1%', confidence: 'Simulated 91%' },
      ],
    };
    verifications = [created, ...verifications];
    return created;
  },

  async updateVerificationStatus(id: string, status: 'Confirmed' | 'Rejected'): Promise<Verification[]> {
    await delay();
    verifications = verifications.map((v) => (v.id === id ? { ...v, labStatus: status } : v));
    return [...verifications];
  },

  async listInquiries(): Promise<Inquiry[]> {
    await delay();
    return [...inquiries];
  },

  async submitInquiry(input: Omit<Inquiry, 'id' | 'createdAt' | 'status'>): Promise<Inquiry> {
    await delay();
    const created: Inquiry = {
      ...input,
      id: `INQ-${Date.now()}`,
      createdAt: 'Just now',
      status: 'Pending',
    };
    inquiries = [created, ...inquiries];
    return created;
  },

  async listExchanges(): Promise<Exchange[]> {
    await delay();
    return [...exchanges];
  },

  async createExchange(input: { material: string; receiverOrg: string; volume: string }): Promise<Exchange> {
    await delay();
    const id = `EXC-${Math.floor(400 + Math.random() * 500)}`;
    const created: Exchange = {
      id,
      listingId: 'MAT-104',
      material: input.material,
      supplierOrg: 'Belagavi Precision Castings (Sample)',
      receiverOrg: input.receiverOrg,
      volume: input.volume,
      createdAt: new Date().toISOString().slice(0, 10),
      status: 'Active',
    };
    exchanges = [created, ...exchanges];
    shipments = [
      {
        id: `SHP-${Math.floor(100 + Math.random() * 899)}`,
        exchangeId: id,
        route: 'Udyambag → Belagavi Corridor',
        material: `${input.material} (${input.volume})`,
        carrier: 'Regional Flatbed Fleet',
        eta: 'Scheduled',
        state: 'Scheduled',
      },
      ...shipments,
    ];
    traceabilityEvents = [
      {
        id: `TRC-${Date.now()}`,
        exchangeId: id,
        timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
        title: 'Sample Exchange Created',
        actor: 'Workspace User (Demo)',
        detail: `${input.volume} allocated to ${input.receiverOrg}.`,
      },
      ...traceabilityEvents,
    ];
    return created;
  },

  async listShipments(): Promise<Shipment[]> {
    await delay();
    return [...shipments];
  },

  async updateShipmentState(id: string, state: ShipmentState): Promise<Shipment[]> {
    await delay();
    const target = shipments.find((s) => s.id === id);
    shipments = shipments.map((s) => (s.id === id ? { ...s, state } : s));
    if (target) {
      traceabilityEvents = [
        {
          id: `TRC-${Date.now()}`,
          exchangeId: target.exchangeId,
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          title: `Shipment ${state}`,
          actor: target.carrier,
          detail: `${target.material} marked as ${state}.`,
        },
        ...traceabilityEvents,
      ];
    }
    return [...shipments];
  },

  async listTraceabilityEvents(): Promise<TraceabilityEvent[]> {
    await delay();
    return [...traceabilityEvents];
  },

  async listImpactRecords(): Promise<ImpactRecord[]> {
    await delay();
    return [...impactRecords];
  },
};
