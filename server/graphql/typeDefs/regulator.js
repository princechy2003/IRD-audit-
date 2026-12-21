export const regulatorTypeDefs = /* GraphQL */ `
  type Application {
    id: ID!
    referenceNo: String!
    orgId: ID!
    orgName: String
    orgType: String
    orgCity: String
    licenseTypeId: ID!
    licenseTypeName: String!
    licenseTypeCode: String!
    appliesTo: String!
    applicationType: String!
    parentLicenseId: ID
    parentLicenseNo: String
    status: String!
    payload: JSON
    reviewerId: ID
    reviewerName: String
    reviewNotes: String
    decisionReason: String
    submittedAt: String
    decidedAt: String
    createdAt: String!
    updatedAt: String
    documents: [Document!]!
    feeVerified: Boolean!
    inspectionPassed: Boolean!
    payment: Payment
    inspections: [Inspection!]!
  }

  type Inspection {
    id: ID!
    inspectionNo: String!
    orgId: ID!
    orgName: String
    licenseId: ID
    licenseNo: String
    permitId: ID
    permitNo: String
    applicationId: ID
    applicationReference: String
    inspectionType: String!
    scheduledDate: String!
    conductedDate: String
    inspectorId: ID
    inspectorName: String
    status: String!
    outcome: String!
    findings: String
    checklist: JSON
    correctiveActionDue: String
    completedAt: String
    createdBy: ID
    createdAt: String!
    updatedAt: String
  }

  type Complaint {
    id: ID!
    referenceNo: String!
    complainantName: String!
    complainantEmail: String
    complainantPhone: String
    orgId: ID
    orgName: String
    subject: String!
    category: String!
    description: String!
    status: String!
    priority: String!
    assignedTo: ID
    assigneeName: String
    resolutionNotes: String
    createdAt: String!
    updatedAt: String
  }

  type CaseAction {
    id: ID!
    caseId: ID!
    actorId: ID
    actorName: String
    actionType: String!
    description: String!
    createdAt: String!
  }

  type Case {
    id: ID!
    caseNo: String!
    orgId: ID!
    orgName: String
    complaintId: ID
    complaintRef: String
    inspectionId: ID
    inspectionNo: String
    title: String!
    caseType: String!
    status: String!
    priority: String!
    assignedOfficerId: ID
    assigneeName: String
    allegation: String
    findings: String
    decision: String
    decisionDate: String
    appealDeadline: String
    appealStatus: String!
    appealFiledAt: String
    appealOutcome: String
    penaltyAmount: Float!
    createdAt: String!
    updatedAt: String
    actions: [CaseAction!]!
    penaltyPayments: [Payment!]!
    canAppeal: Boolean!
  }

  type AuditLog {
    id: ID!
    actorId: ID
    actorName: String
    actorRole: String
    action: String!
    entityType: String!
    entityId: String
    description: String!
    ipAddress: String
    userAgent: String
    metadata: JSON
    createdAt: String!
  }

  type RegulatorDashboard {
    pendingApplications: Int!
    underReviewApplications: Int!
    activeLicenses: Int!
    expiringSoon: Int!
    permitsUnderReview: Int!
    scheduledInspections: Int!
    openCases: Int!
    newComplaints: Int!
    pendingPayments: Int!
    revenueCollected: Float!
    licensedOrganizations: Int!
    activeDealers: Int!
    activeImporters: Int!
    vehiclesRegistered: Int!
    applicationsByStatus: [MetricPoint!]!
    licensesByType: [MetricPoint!]!
    permitsByStatus: [MetricPoint!]!
    revenueByMonth: [MetricPoint!]!
  }

  input InspectionInput {
    orgId: ID!
    licenseId: ID
    applicationId: ID
    permitId: ID
    inspectionType: String!
    scheduledDate: String!
    inspectorId: ID
  }

  input CaseInput {
    orgId: ID!
    complaintId: ID
    inspectionId: ID
    title: String!
    caseType: String
    priority: String
    allegation: String!
    assigneeId: ID
  }

  input FeeInput {
    id: ID
    code: String!
    name: String!
    appliesTo: String!
    amount: Float!
    description: String
    isActive: Boolean
  }

  input SettingsInput {
    agencyName: String!
    agencyTagline: String
    supportEmail: String
    supportPhone: String
    address: String
    registerNotice: String
    dataRetentionYears: String
  }
`;
