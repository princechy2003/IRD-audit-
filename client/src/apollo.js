import { ApolloClient, InMemoryCache, HttpLink } from "@apollo/client";

const httpLink = new HttpLink({
  uri: "/graphql",
  credentials: "same-origin",
  headers: { "x-rt-client": "web" },
});

export const client = new ApolloClient({
  link: httpLink,
  cache: new InMemoryCache({
    typePolicies: {
      Query: {
        fields: {
          publicLicenses: { keyArgs: ["search", "type", "status"] },
          permits: { keyArgs: ["status", "search"] },
          applications: { keyArgs: ["status", "search"] },
          licenses: { keyArgs: ["search", "status", "typeCode", "orgId"] },
          payments: { keyArgs: ["status", "search"] },
          vehicles: { keyArgs: ["status", "search", "orgId"] },
          sales: { keyArgs: ["search", "orgId"] },
          auditLogs: { keyArgs: ["action", "search", "limit"] },
        },
      },
    },
  }),
  defaultOptions: {
    watchQuery: { fetchPolicy: "cache-and-network", errorPolicy: "all", nextFetchPolicy: "cache-first" },
    query: { fetchPolicy: "cache-and-network", errorPolicy: "all" },
  },
});
