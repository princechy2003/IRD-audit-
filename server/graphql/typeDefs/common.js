export const commonTypeDefs = /* GraphQL */ `
  scalar JSON

  type PublicSettings {
    agencyName: String!
    agencyShort: String!
    agencyTagline: String
    country: String
    currency: String
    currencySymbol: String
    supportEmail: String
    supportPhone: String
    address: String
    registerNotice: String
    environmentLabel: String
    paymentMode: String
    dataRetentionYears: String
  }

  type User {
    id: ID!
    email: String!
    fullName: String!
    phone: String
    role: String!
    status: String!
    orgId: ID
    orgName: String
    lastLoginAt: String
    createdAt: String
  }

  type Premise {
    id: ID!
    name: String!
    premiseType: String!
    address: String!
    city: String!
    province: String
    areaSqm: Float
    ownership: String!
    status: String!
  }

  type LicenseType {
    id: ID!
    code: String!
    name: String!
    appliesTo: String!
    description: String
    validityMonths: Int!
    baseFee: Float!
    requiresInspection: Boolean!
    requiredDocuments: JSON
    isActive: Boolean!
  }

  type Organization {
    id: ID!
    orgCode: String!
    legalName: String!
    tradeName: String
    orgType: String!
    registrationNo: String
    panVatNo: String
    incorporatedDate: String
    email: String
    phone: String
    website: String
    address: String
    city: String
    province: String
    country: String
    status: String!
    riskRating: String
    profile: JSON
    createdAt: String
    updatedAt: String
    premises: [Premise!]!
    licenses: [License!]!
    activeLicenses: Int!
  }

  type License {
    id: ID!
    licenseNo: String!
    orgId: ID!
    orgName: String
    orgType: String
    orgCity: String
    licenseTypeId: ID!
    licenseTypeName: String!
    licenseTypeCode: String!
    appliesTo: String!
    applicationId: ID
    status: String!
    issuedAt: String!
    expiresAt: String!
    conditions: String
    statusReason: String
    issuedBy: ID
    issuedByName: String
    daysToExpiry: Int!
    createdAt: String
    updatedAt: String
  }

  type Document {
    id: ID!
    orgId: ID!
    entityType: String!
    entityId: ID
    documentType: String!
    fileName: String!
    mimeType: String!
    sizeBytes: Int!
    uploadedBy: ID
    uploadedByName: String
    createdAt: String!
    downloadUrl: String!
  }

  type Payment {
    id: ID!
    referenceNo: String!
    orgId: ID!
    orgName: String
    payableType: String!
    applicationId: ID
    permitId: ID
    caseId: ID
    relatedReference: String
    amount: Float!
    method: String
    status: String!
    transactionRef: String
    paidAt: String
    verifiedBy: ID
    verifierName: String
    verifiedAt: String
    receiptNo: String
    notes: String
    createdAt: String!
    updatedAt: String
  }

  type Fee {
    id: ID!
    code: String!
    name: String!
    appliesTo: String!
    amount: Float!
    description: String
    isActive: Boolean!
  }

  type Notification {
    id: ID!
    title: String!
    message: String!
    category: String!
    severity: String!
    link: String
    isRead: Boolean!
    createdAt: String!
  }

  type MetricPoint {
    label: String!
    value: Float!
    count: Int
    secondary: Float
  }

  type PublicStats {
    activeLicenses: Int!
    licensedDealers: Int!
    licensedImporters: Int!
    permitsIssued: Int!
    inspectionsCompleted: Int!
    complaintsResolved: Int!
    licenseTypes: Int!
    registeredVehicles: Int!
  }

  type VerifyResult {
    found: Boolean!
    valid: Boolean!
    message: String!
    license: License
    org: Organization
  }

  type AuthPayload {
    user: User!
    org: Organization
  }

  type ComplaintResult {
    referenceNo: String!
    message: String!
  }

  type ComplaintStatus {
    referenceNo: String!
    subject: String!
    status: String!
    priority: String!
    createdAt: String!
    updatedAt: String!
  }

  input RegisterInput {
    legalName: String!
    tradeName: String
    orgType: String!
    email: String!
    password: String!
    fullName: String!
    phone: String
    city: String
    province: String
    address: String
    registrationNo: String!
    panVatNo: String!
  }

  input ComplaintInput {
    complainantName: String!
    email: String
    phone: String
    orgId: ID
    subject: String!
    category: String!
    description: String!
  }

  input CustomerInput {
    id: ID
    fullName: String!
    customerType: String
    email: String
    phone: String
    address: String
    nationalId: String
  }

  input VehicleInput {
    id: ID
    stockCode: String!
    make: String!
    model: String!
    variant: String
    year: Int
    vin: String!
    engineNo: String
    color: String
    fuelType: String
    vehicleType: String
    hsCode: String
    costPrice: Float!
    sellingPrice: Float!
    status: String
    permitId: ID
    branch: String
    receivedAt: String
  }

  input SaleInput {
    vehicleId: ID!
    customerId: ID!
    salePrice: Float!
    discount: Float
    paymentMode: String!
    notes: String
  }

  input RegistrationInput {
    saleId: ID!
    registrationStatus: String!
    registrationNo: String
    registrationDate: String
  }

  input InquiryInput {
    id: ID
    customerName: String!
    phone: String
    email: String
    source: String
    interestedModel: String
    budget: Float
    status: String
    followUpDate: String
    notes: String
    assignedTo: ID
  }

  input SupplierInput {
    id: ID
    name: String!
    country: String
    contactName: String
    email: String
    phone: String
    address: String
    manufacturer: Boolean
  }

  input PurchaseOrderInput {
    id: ID
    supplierId: ID
    orderDate: String
    expectedDate: String
    currency: String
    totalAmount: Float!
    status: String
    notes: String
  }

  input ServiceJobInput {
    id: ID
    customerId: ID
    vehicleId: ID
    vehicleLabel: String!
    serviceType: String
    complaint: String
    status: String
    technician: String
    laborCost: Float
    partsCost: Float
    notes: String
  }

  input SparePartInput {
    id: ID
    partNo: String!
    name: String!
    category: String
    brand: String
    stockQty: Int!
    reorderLevel: Int
    unitCost: Float
    unitPrice: Float
    location: String
  }

  input ExpenseInput {
    id: ID
    category: String!
    description: String!
    amount: Float!
    expenseDate: String!
    paymentMethod: String
  }

  input StaffInput {
    email: String!
    fullName: String!
    phone: String
    role: String!
    temporaryPassword: String!
  }

  input OrgContactInput {
    tradeName: String
    email: String!
    phone: String
    website: String
    address: String
    city: String
    province: String
  }
`;
