import { Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import { useAuth, homeFor } from "./context/AuthContext";
import PublicLayout from "./components/PublicLayout";
import AppLayout from "./components/AppLayout";

import Home from "./pages/Home";
import Register from "./pages/Register";
import Verify from "./pages/Verify";
import Complaints from "./pages/Complaints";
import Apply from "./pages/Apply";
import Login from "./pages/Login";

import LicenseeDashboard from "./pages/licensee/Dashboard";
import Licensing from "./pages/licensee/Licensing";
import Imports from "./pages/licensee/Imports";
import Inventory from "./pages/licensee/Inventory";
import Sales from "./pages/licensee/Sales";
import Customers from "./pages/licensee/Customers";
import ServiceParts from "./pages/licensee/ServiceParts";
import Supply from "./pages/licensee/Supply";
import Finance from "./pages/licensee/Finance";
import Compliance from "./pages/licensee/Compliance";
import Team from "./pages/licensee/Team";
import Organisation from "./pages/licensee/Organisation";

import RegulatorDashboard from "./pages/regulator/Dashboard";
import Applications from "./pages/regulator/Applications";
import Permits from "./pages/regulator/Permits";
import Inspections from "./pages/regulator/Inspections";
import Enforcement from "./pages/regulator/Enforcement";
import RegulatorFinance from "./pages/regulator/Finance";
import Reports from "./pages/regulator/Reports";
import Audit from "./pages/regulator/Audit";
import Organisations from "./pages/regulator/Organisations";
import Users from "./pages/regulator/Users";
import Settings from "./pages/regulator/Settings";

function Splash({ label = "Loading workspace…" }) {
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--bg)" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 52, height: 52, borderRadius: 15, background: "linear-gradient(145deg, var(--forest-700), var(--forest-900))", color: "#eec481", display: "grid", placeItems: "center", fontFamily: "var(--font-display)", fontSize: "1.3rem", margin: "0 auto 14px" }}>R3</div>
        <div className="row" style={{ justifyContent: "center", color: "var(--muted)", fontSize: "0.86rem" }}><span className="spinner" /> {label}</div>
      </div>
    </div>
  );
}

function RequireWorkspace({ regulatorOnly, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const reg = ["SUPER_ADMIN", "LICENSING_OFFICER", "INSPECTOR", "ENFORCEMENT_OFFICER", "FINANCE_OFFICER"].includes(user.role);
  if (regulatorOnly && !reg) return <Navigate to="/app" replace />;
  if (!regulatorOnly && reg) return <Navigate to="/regulator" replace />;
  return children;
}

function LoginRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash label="Checking your session…" />;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return <Login />;
}

function NotFound() {
  return (
    <div className="public-page" style={{ textAlign: "center", paddingTop: 80 }}>
      <div className="eyebrow" style={{ justifyContent: "center" }}><span className="dot" /> Page not found</div>
      <h1 className="serif" style={{ fontSize: "2.6rem", margin: "10px 0" }}>This page does not exist.</h1>
      <p className="muted" style={{ maxWidth: 480, margin: "0 auto 22px" }}>Check the address, or use one of the links below to return to the public portal or your workspace.</p>
      <div className="button-row" style={{ justifyContent: "center" }}>
        <Link to="/" className="btn btn-primary">Public portal</Link>
        <Link to="/login" className="btn btn-outline">Sign in</Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />

      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/complaints" element={<Complaints />} />
        <Route path="/apply" element={<Apply />} />
      </Route>

      <Route path="/app" element={<RequireWorkspace><AppLayout /></RequireWorkspace>}>
        <Route index element={<LicenseeDashboard />} />
        <Route path="licensing" element={<Licensing />} />
        <Route path="imports" element={<Imports />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="sales" element={<Sales />} />
        <Route path="customers" element={<Customers />} />
        <Route path="service" element={<ServiceParts />} />
        <Route path="supply" element={<Supply />} />
        <Route path="finance" element={<Finance />} />
        <Route path="compliance" element={<Compliance />} />
        <Route path="team" element={<Team />} />
        <Route path="organisation" element={<Organisation />} />
      </Route>

      <Route path="/regulator" element={<RequireWorkspace regulatorOnly><AppLayout /></RequireWorkspace>}>
        <Route index element={<RegulatorDashboard />} />
        <Route path="applications" element={<Applications />} />
        <Route path="permits" element={<Permits />} />
        <Route path="inspections" element={<Inspections />} />
        <Route path="enforcement" element={<Enforcement />} />
        <Route path="finance" element={<RegulatorFinance />} />
        <Route path="reports" element={<Reports />} />
        <Route path="audit" element={<Audit />} />
        <Route path="organisations" element={<Organisations />} />
        <Route path="users" element={<Users />} />
        <Route path="settings" element={<Settings />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
