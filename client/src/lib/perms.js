export const PERMS = {
  licensing: ["SUPER_ADMIN", "LICENSING_OFFICER"],
  scheduleInspection: ["SUPER_ADMIN", "INSPECTOR", "LICENSING_OFFICER"],
  completeInspection: ["SUPER_ADMIN", "INSPECTOR"],
  enforcement: ["SUPER_ADMIN", "ENFORCEMENT_OFFICER"],
  finance: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  superAdmin: ["SUPER_ADMIN"],
};

export function can(user, key) {
  return Boolean(user && (PERMS[key] || []).includes(user.role));
}
