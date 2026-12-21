import { jsonScalar } from "./scalars.js";
import { typeResolvers } from "./types.js";
import { publicResolvers } from "./public.js";
import { licensingResolvers } from "./licensing.js";
import { importResolvers } from "./imports.js";
import { inventoryResolvers } from "./inventory.js";
import { operationsResolvers } from "./operations.js";
import { complianceResolvers } from "./compliance.js";
import { adminResolvers } from "./admin.js";

const modules = [
  publicResolvers,
  licensingResolvers,
  importResolvers,
  inventoryResolvers,
  operationsResolvers,
  complianceResolvers,
  adminResolvers,
];

export const resolvers = {
  JSON: jsonScalar,
  ...typeResolvers,
  Query: {},
  Mutation: {},
};

for (const mod of modules) {
  Object.assign(resolvers.Query, mod.Query || {});
  Object.assign(resolvers.Mutation, mod.Mutation || {});
  for (const [type, value] of Object.entries(mod)) {
    if (type === "Query" || type === "Mutation") continue;
    resolvers[type] = { ...(resolvers[type] || {}), ...value };
  }
}
