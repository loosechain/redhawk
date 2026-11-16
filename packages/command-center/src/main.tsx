import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './theme.css';
import { AuthProvider, AppProvider, BrandingProvider, useAuth } from './state.js';
import { Shell } from './Shell.js';
import { Login } from './screens/Login.js';
import { Dashboard } from './screens/Dashboard.js';
import { Portfolio } from './screens/Portfolio.js';
import { NewEngagement } from './screens/NewEngagement.js';
import { EngagementDashboard } from './screens/EngagementDashboard.js';
import { ScopeRoE } from './screens/ScopeRoE.js';
import { Objectives } from './screens/Objectives.js';
import { LiveRun } from './screens/LiveRun.js';
import { Console } from './screens/Console.js';
import { Library } from './screens/Library.js';
import { Scheduler } from './screens/Scheduler.js';
import { Findings } from './screens/Findings.js';
import { Scorecard } from './screens/Scorecard.js';
import { TestCases } from './screens/TestCases.js';
import { EvidenceView } from './screens/Evidence.js';
import { Report } from './screens/Report.js';
import { Retest } from './screens/Retest.js';
import { Approvals } from './screens/Approvals.js';
import { Audit } from './screens/Audit.js';
import { Users } from './screens/admin/Users.js';
import { ToolCatalog } from './screens/admin/ToolCatalog.js';
import { ModelResidency } from './screens/admin/ModelResidency.js';
import { Integrations } from './screens/admin/Integrations.js';
import { Settings } from './screens/admin/Settings.js';
import { Portal } from './screens/Portal.js';

function Gate() {
  const { principal, loading } = useAuth();
  if (loading) return <div className="empty">Loading…</div>;
  if (!principal) return <Login />;
  return (
    <AppProvider>
      <BrandingProvider>
      <Routes>
        <Route path="/portal" element={<Portal />} />
        <Route element={<Shell />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/portfolio" element={<Portfolio />} />
          <Route path="/new" element={<NewEngagement />} />
          <Route path="/engagement" element={<EngagementDashboard />} />
          <Route path="/roe" element={<ScopeRoE />} />
          <Route path="/objectives" element={<Objectives />} />
          <Route path="/run" element={<LiveRun />} />
          <Route path="/console" element={<Console />} />
          <Route path="/library" element={<Library />} />
          <Route path="/scheduler" element={<Scheduler />} />
          <Route path="/findings" element={<Findings />} />
          <Route path="/scorecard" element={<Scorecard />} />
          <Route path="/testcases" element={<TestCases />} />
          <Route path="/evidence" element={<EvidenceView />} />
          <Route path="/report" element={<Report />} />
          <Route path="/retest" element={<Retest />} />
          <Route path="/approvals" element={<Approvals />} />
          <Route path="/audit" element={<Audit />} />
          <Route path="/admin/users" element={<Users />} />
          <Route path="/admin/tools" element={<ToolCatalog />} />
          <Route path="/admin/model" element={<ModelResidency />} />
          <Route path="/admin/integrations" element={<Integrations />} />
          <Route path="/admin/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </BrandingProvider>
    </AppProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
