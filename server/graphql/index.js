import { ApolloServer } from "@apollo/server";
import { GraphQLError } from "graphql";
import { commonTypeDefs } from "./typeDefs/common.js";
import { licenseeTypeDefs } from "./typeDefs/licensee.js";
import { regulatorTypeDefs } from "./typeDefs/regulator.js";
import { rootTypeDefs } from "./typeDefs/root.js";
import { resolvers } from "./resolvers/index.js";

const typeDefs = [commonTypeDefs, licenseeTypeDefs, regulatorTypeDefs, rootTypeDefs];

export function createApolloServer() {
  return new ApolloServer({
    typeDefs,
    resolvers,
    introspection: true,
    includeStacktraceInErrorResponses: false,
    formatError(formattedError, error) {
      const code = formattedError.extensions?.code;
      if (code === "INTERNAL_SERVER_ERROR") {
        console.error("[graphql] internal error:", error);
        return {
          message: "An unexpected server error occurred. The error was logged for investigation.",
          path: formattedError.path,
          extensions: { code: "INTERNAL_SERVER_ERROR" },
        };
      }
      if (error instanceof GraphQLError && error.extensions?.code) {
        return {
          message: formattedError.message,
          path: formattedError.path,
          extensions: { code: error.extensions.code },
        };
      }
      // Schema validation / syntax errors are safe to return to API clients.
      return {
        message: formattedError.message,
        locations: formattedError.locations,
        path: formattedError.path,
        extensions: formattedError.extensions,
      };
    },
  });
}
