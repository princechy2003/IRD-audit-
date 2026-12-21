export const rootTypeDefs = /* GraphQL */ `
  type Query {
    publicSettings: PublicSettings!
    publicStats: PublicStats!
    publicLicenses(search: String, type: String, status: String): [License!]!
    verifyLicense(licenseNo: String!): VerifyResult!
    licenseTypes: [LicenseType!]!
    feeSchedule: [Fee!]!
    trackComplaint(referenceNo: String!, email: String!): ComplaintStatus

    me: User
    myOrg: Organization
    myDashboard: LicenseeDashboard!
    regulatorDashboard: RegulatorDashboard!
    myLicenses: [License!]!
    myApplications: [Application!]!
    application(id: ID!): Application
    applications(status: String, search: String): [Application!]!
    licenses(search: String, status: String, typeCode: String, orgId: ID): [License!]!
    permits(status: String, search: String): [ImportPermit!]!
    permit(id: ID!): ImportPermit
    shipments: [Shipment!]!
    vehicles(status: String, search: String, orgId: ID): [Vehicle!]!
    customers: [Customer!]!
    sales(search: String, orgId: ID): [Sale!]!
    inquiries: [Inquiry!]!
    suppliers: [Supplier!]!
    purchaseOrders: [PurchaseOrder!]!
    serviceJobs: [ServiceJob!]!
    spareParts: [SparePart!]!
    expenses: [Expense!]!
    payments(status: String, search: String): [Payment!]!
    inspections(status: String, orgId: ID): [Inspection!]!
    complaints(status: String): [Complaint!]!
    cases(status: String, orgId: ID): [Case!]!
    case(id: ID!): Case
    notifications: [Notification!]!
    organizations(search: String, status: String): [Organization!]!
    users(search: String, role: String, status: String, orgId: ID): [User!]!
    auditLogs(action: String, search: String, limit: Int): [AuditLog!]!
    documents(entityType: String!, entityId: ID): [Document!]!
  }

  type Mutation {
    login(email: String!, password: String!): AuthPayload!
    logout: Boolean!
    registerApplicant(input: RegisterInput!): AuthPayload!
    changePassword(currentPassword: String!, newPassword: String!): Boolean!
    updateMyProfile(fullName: String!, phone: String): User!
    submitPublicComplaint(input: ComplaintInput!): ComplaintResult!

    saveApplication(input: ApplicationInput!): Application!
    submitApplication(id: ID!): Application!
    withdrawApplication(id: ID!): Application!
    payFee(paymentId: ID!): Payment!

    savePermit(input: PermitInput!): ImportPermit!
    submitPermit(id: ID!): ImportPermit!
    deletePermit(id: ID!): Boolean!
    saveShipment(input: ShipmentInput!): Shipment!

    saveVehicle(input: VehicleInput!): Vehicle!
    deleteVehicle(id: ID!): Boolean!
    saveCustomer(input: CustomerInput!): Customer!
    createSale(input: SaleInput!): Sale!
    updateRegistration(input: RegistrationInput!): Sale!
    saveInquiry(input: InquiryInput!): Inquiry!
    saveSupplier(input: SupplierInput!): Supplier!
    savePurchaseOrder(input: PurchaseOrderInput!): PurchaseOrder!
    saveServiceJob(input: ServiceJobInput!): ServiceJob!
    saveSparePart(input: SparePartInput!): SparePart!
    deleteSparePart(id: ID!): Boolean!
    saveExpense(input: ExpenseInput!): Expense!
    deleteExpense(id: ID!): Boolean!
    updateOrganizationContact(input: OrgContactInput!): Organization!
    inviteStaff(input: StaffInput!): User!
    setUserStatus(userId: ID!, status: String!): User!
    resetUserPassword(userId: ID!, newPassword: String!): Boolean!
    markNotificationRead(id: ID!): Notification!
    markAllNotificationsRead: Boolean!
    deleteDocument(id: ID!): Boolean!

    startApplicationReview(id: ID!, note: String): Application!
    requestApplicationInfo(id: ID!, note: String!): Application!
    decideApplication(id: ID!, decision: String!, reason: String!, conditions: String): Application!
    setLicenseStatus(id: ID!, status: String!, reason: String!): License!
    startPermitReview(id: ID!, note: String): ImportPermit!
    requestPermitInfo(id: ID!, note: String!): ImportPermit!
    decidePermit(id: ID!, decision: String!, reason: String!, validUntil: String): ImportPermit!
    updateShipment(permitId: ID!, status: String!, assessedValue: Float, dutyAmount: Float, clearanceDate: String, notes: String): Shipment!

    scheduleInspection(input: InspectionInput!): Inspection!
    completeInspection(id: ID!, outcome: String!, findings: String!, checklist: JSON, correctiveActionDue: String): Inspection!
    triageComplaint(id: ID!, status: String!, priority: String, note: String): Complaint!
    openCase(input: CaseInput!): Case!
    addCaseAction(caseId: ID!, actionType: String!, description: String!): Case!
    decideCase(caseId: ID!, decision: String!, findings: String!, penaltyAmount: Float, sanction: String): Case!
    fileAppeal(caseId: ID!, grounds: String!): Case!
    resolveAppeal(caseId: ID!, outcome: String!, note: String!): Case!

    verifyPayment(id: ID!, status: String!, transactionRef: String, note: String): Payment!
    saveFee(input: FeeInput!): Fee!
    saveSettings(input: SettingsInput!): PublicSettings!
  }
`;
