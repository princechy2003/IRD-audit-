import { createContext, useContext, useCallback } from "react";
import { gql, useQuery, useApolloClient } from "@apollo/client";
import { isRegulator } from "../lib/format.js";

const VIEWER = gql`
  query Viewer {
    me { id email fullName role orgId orgName }
    myOrg { id legalName tradeName orgType status city activeLicenses }
  }
`;
const LOGOUT = gql`mutation Logout { logout }`;

const AuthContext = createContext(null);

export function homeFor(user) {
  if (!user) return "/login";
  return isRegulator(user) ? "/regulator" : "/app";
}

export function AuthProvider({ children }) {
  const client = useApolloClient();
  const { data, loading, refetch, error } = useQuery(VIEWER, { fetchPolicy: "network-only", errorPolicy: "all" });
  const user = data?.me || null;
  const org = data?.myOrg || null;

  const logout = useCallback(async () => {
    try {
      await client.mutate({ mutation: LOGOUT });
    } catch {
      // The session may already be gone; clearing client state is still safe.
    }
    await client.clearStore();
    await refetch().catch(() => {});
  }, [client, refetch]);

  const refresh = useCallback(async () => {
    const res = await refetch();
    return res.data?.me || null;
  }, [refetch]);

  return (
    <AuthContext.Provider value={{ user, org, loading, error, logout, refresh, isRegulator: isRegulator(user), isLicenseeAdmin: user?.role === "LICENSEE_ADMIN", isSuperAdmin: user?.role === "SUPER_ADMIN" }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
