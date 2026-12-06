export type OrganisationRole = 'Supplier' | 'Receiver' | 'Both';
export type ListingStatus = 'Draft' | 'Active' | 'Pending Verification' | 'Matched' | 'Archived';
export type ShipmentState = 'Scheduled' | 'In Transit' | 'Delivered';

export interface User {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: OrganisationRole;
  organisationId: string;
}

export interface Organisation {
  id: string;
  name: string;
  industry: string;
  location: string;
  role: OrganisationRole;
  verified: boolean;
}

export interface Material {
  id: string;
  name: string;
  category: string;
  grade: string;
  properties: Record<string, string>;
}

export interface MaterialListing {
  id: string;
  organisationId: string;
  materialId: string;
  title: string;
  category: string;
  quantity: string;
  grade: string;
  location: string;
  status: ListingStatus;
  updatedAt: string;
  isDemo?: boolean;
}

export interface BuyerRequirement {
  id: string;
  organisationId: string;
  targetIndustry: string;
  desiredCategory: string;
  minVolume: string;
  maxDistanceKm: number;
}

export interface Match {
  id: string;
  listingId: string;
  material: string;
  targetIndustry: string;
  compatibilityScore: number;
  estimatedVolume: string;
  distanceKm: number;
  status: 'Recommended' | 'In Review' | 'Accepted';
  propertyComparison: Array<{ property: string; source: string; target: string; aligned: boolean }>;
  missingEvidence: string[];
}

export interface Verification {
  id: string;
  batchCode: string;
  material: string;
  labStatus: 'Verified' | 'Pending Assay' | 'Requires Info' | 'Confirmed' | 'Rejected';
  submittedAt: string;
  extractedProperties?: Array<{ key: string; value: string; confidence: string }>;
}

export interface Inquiry {
  id: string;
  listingId: string;
  listingTitle: string;
  buyerOrg: string;
  requestedVolume: string;
  message: string;
  createdAt: string;
  status: 'Pending' | 'Reviewed';
}

export interface Exchange {
  id: string;
  listingId: string;
  material: string;
  supplierOrg: string;
  receiverOrg: string;
  volume: string;
  createdAt: string;
  status: 'Initiated' | 'Active' | 'Completed';
}

export interface Shipment {
  id: string;
  exchangeId: string;
  route: string;
  material: string;
  carrier: string;
  eta: string;
  state: ShipmentState;
}

export interface TraceabilityEvent {
  id: string;
  exchangeId: string;
  timestamp: string;
  title: string;
  actor: string;
  detail: string;
}

export interface ImpactRecord {
  id: string;
  label: string;
  value: string;
  note: string;
}

export interface ActivityItem {
  id: string;
  action: string;
  subject: string;
  timestamp: string;
  type: 'listing' | 'match' | 'verification' | 'logistics';
}

export type MatchOpportunity = Pick<
  Match,
  'id' | 'material' | 'targetIndustry' | 'compatibilityScore' | 'estimatedVolume' | 'distanceKm' | 'status'
>;
export type VerificationRecord = Verification;
export type LogisticsShipment = Omit<Shipment, 'exchangeId'>;
export type OrganisationOption = Pick<Organisation, 'id' | 'name' | 'role' | 'location'>;
