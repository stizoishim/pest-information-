import { Suspense, lazy } from "react";
import { ThemeProvider } from "./context/ThemeContext";
import { AppProvider, useApp } from "./context/AppContext";
import { AppLayout } from "./components/AppLayout";
import { PageLoadingFallback } from "./components/PageLoadingFallback";

const LandingPage = lazy(() =>
  import("./pages/LandingPage").then((m) => ({ default: m.LandingPage }))
);
const AuthPage = lazy(() =>
  import("./pages/AuthPage").then((m) => ({ default: m.AuthPage }))
);
const AccountPage = lazy(() =>
  import("./pages/AccountPage").then((m) => ({ default: m.AccountPage }))
);
const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const AIAssistantPage = lazy(() =>
  import("./pages/AIAssistantPage").then((m) => ({ default: m.AIAssistantPage }))
);
const PestLibraryPage = lazy(() =>
  import("./pages/PestLibraryPage").then((m) => ({ default: m.PestLibraryPage }))
);
const CropInformationPage = lazy(() =>
  import("./pages/CropInformationPage").then((m) => ({
    default: m.CropInformationPage,
  }))
);
const ExpertAssistancePage = lazy(() =>
  import("./pages/ExpertAssistancePage").then((m) => ({
    default: m.ExpertAssistancePage,
  }))
);
const ChatHistoryPage = lazy(() =>
  import("./pages/ChatHistoryPage").then((m) => ({ default: m.ChatHistoryPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);
const AboutPage = lazy(() =>
  import("./pages/AboutPage").then((m) => ({ default: m.AboutPage }))
);

function PageRouter() {
  const { activePage } = useApp();

  if (activePage === "landing") {
    return (
      <Suspense fallback={<PageLoadingFallback fullScreen />}>
        <LandingPage />
      </Suspense>
    );
  }

  if (activePage === "login" || activePage === "signup" || activePage === "resetPassword") {
    const mode =
      activePage === "signup"
        ? "signup"
        : activePage === "resetPassword"
        ? "reset"
        : "login";
    return (
      <Suspense fallback={<PageLoadingFallback fullScreen />}>
        <AuthPage mode={mode} />
      </Suspense>
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case "dashboard":
        return <DashboardPage />;
      case "assistant":
        return <AIAssistantPage />;
      case "pests":
        return <PestLibraryPage />;
      case "crops":
        return <CropInformationPage />;
      case "experts":
        return <ExpertAssistancePage initialTab="request" />;
      case "consultations":
        return <ExpertAssistancePage initialTab="history" />;
      case "history":
        return <ChatHistoryPage />;
      case "account":
        return <AccountPage />;
      case "settings":
        return <SettingsPage />;
      case "about":
        return <AboutPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <AppLayout>
      <Suspense fallback={<PageLoadingFallback />}>{renderPage()}</Suspense>
    </AppLayout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppProvider>
        <PageRouter />
      </AppProvider>
    </ThemeProvider>
  );
}
