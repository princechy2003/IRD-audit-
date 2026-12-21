export const licenseeTypeDefs = /* GraphQL */ `
  type Vehicle {
    id: ID!
    orgId: ID!
    orgName: String
    stockCode: String!
    make: String!
    model: String!
    variant: String
    year: Int
    vin: String!
    engineNo: String
    color: String
    fuelType: String!
    vehicleType: String!
    hsCode: String
    costPrice: Float!
    sellingPrice: Float!
    status: String!
    permitId: ID
    permitNo: String
    branch: String
    receivedAt: String
    createdBy: ID
    createdByName: String
    createdAt: String!
    updatedAt: String
    sale: Sale
  }

  type Customer {
    id: ID!
    orgId: ID!
    fullName: String!
    customerType: String!
    email: String
    phone: String
    address: String
    nationalId: String
    createdAt: String!
  }

  type Sale {
    id: ID!
    orgId: ID!
    invoiceNo: String!
    vehicleId: ID!
    vehicleLabel: String
    vin: String
    customerId: ID!
    customerName: String
    customerPhone: String
    saleDate: String!
    salePrice: Float!
    discount: Float!
    taxableAmount: Float!
    taxAmount: Float!
    totalAmount: Float!
    paymentMode: String!
    status: String!
    registrationStatus: String!
    registrationNo: String
    registrationDate: String
    salespersonId: ID
    salespersonName: String
    notes: String
    createdAt: String!
    updatedAt: String
  }

  type Inquiry {
    id: ID!
    orgId: ID!
    customerName: String!
    phone: String
    email: String
    source: String!
    interestedModel: String
    budget: Float
    status: String!
    followUpDate: String
    notes: String
    assignedTo: ID
    assigneeName: String
    createdAt: String!
    updatedAt: String
  }

  type Supplier {
    id: ID!
    orgId: ID!
    name: String!
    country: String
    contactName: String
    email: String
    phone: String
    address: String
    manufacturer: Boolean!
    createdAt: String!
  }

  type PurchaseOrder {
    id: ID!
    orgId: ID!
    poNo: String!
    supplierId: ID
    supplierName: String
    orderDate: String!
    expectedDate: String
    currency: String!
    totalAmount: Float!
    status: String!
    notes: String
    createdBy: ID
    createdAt: String!
    updatedAt: String
  }

  type ServiceJob {
    id: ID!
    orgId: ID!
    jobNo: String!
    customerId: ID
    customerName: String
    vehicleId: ID
    vehicleLabel: String!
    serviceType: String!
    complaint: String
    status: String!
    technician: String
    laborCost: Float!
    partsCost: Float!
    openedAt: String!
    closedAt: String
    notes: String
    createdAt: String!
    updatedAt: String
  }

  type SparePart {
    id: ID!
    orgId: ID!
    partNo: String!
    name: String!
    category: String
    brand: String
    stockQty: Int!
    reorderLevel: Int!
    unitCost: Float!
    unitPrice: Float!
    location: String
    lowStock: Boolean!
    createdAt: String!
    updatedAt: String
  }

  type Expense {
    id: ID!
    orgId: ID!
    category: String!
    description: String!
    amount: Float!
    expenseDate: String!
    paymentMethod: String!
    createdByName: String
    createdAt: String!
  }

  type ImportPermit {
    id: ID!
    referenceNo: String!
    permitNo: String
    orgId: ID!
    orgName: String
    licenseId: ID
    licenseNo: String
    permitType: String!
    status: String!
    supplierName: String
    supplierCountry: String
    manufacturer: String
    invoiceNo: String
    invoiceDate: String
    currency: String!
    invoiceValue: Float!
    freightCost: Float!
    insuranceCost: Float!
    cifValue: Float!
    hsCode: String
    goodsDescription: String
    make: String
    model: String
    variant: String
    modelYear: Int
    color: String
    quantity: Int!
    vin: String
    originCountry: String
    portOfEntry: String
    expectedArrival: String
    validFrom: String
    validUntil: String
    reviewedBy: ID
    reviewerName: String
    reviewNotes: String
    decisionReason: String
    submittedAt: String
    decidedAt: String
    createdAt: String!
    updatedAt: String
    feeVerified: Boolean!
    payment: Payment
    shipment: Shipment
    vehiclesReceived: Int!
    remainingQuantity: Int!
  }

  type Shipment {
    id: ID!
    shipmentNo: String!
    permitId: ID!
    permitNo: String
    permitReference: String
    orgId: ID!
    orgName: String
    declarationNo: String
    blAwbNo: String
    vesselFlight: String
    arrivalDate: String
    port: String
    customsStatus: String!
    assessedValue: Float
    dutyAmount: Float
    clearanceDate: String
    notes: String
    createdAt: String!
    updatedAt: String
  }

  type LicenseeDashboard {
    activeLicenses: Int!
    expiringSoon: Int!
    availableStock: Int!
    vehiclesInTransit: Int!
    totalSales: Int!
    salesThisMonth: Int!
    revenueThisMonth: Float!
    revenueTotal: Float!
    pendingPermits: Int!
    openComplaints: Int!
    openCases: Int!
    pendingFees: Float!
    unreadNotifications: Int!
    complianceScore: Int!
    salesTrend: [MetricPoint!]!
    stockByStatus: [MetricPoint!]!
  }

  input ApplicationInput {
    id: ID
    licenseTypeCode: String!
    applicationType: String
    parentLicenseId: ID
    payload: JSON
  }

  input PermitInput {
    id: ID
    licenseId: ID!
    permitType: String!
    supplierName: String!
    supplierCountry: String
    manufacturer: String
    invoiceNo: String!
    invoiceDate: String
    currency: String
    invoiceValue: Float!
    freightCost: Float
    insuranceCost: Float
    hsCode: String
    goodsDescription: String!
    make: String
    model: String
    variant: String
    modelYear: Int
    color: String
    quantity: Int!
    vin: String
    originCountry: String
    portOfEntry: String
    expectedArrival: String
  }

  input ShipmentInput {
    permitId: ID!
    declarationNo: String
    blAwbNo: String
    vesselFlight: String
    arrivalDate: String
    port: String
    notes: String
  }
`;
