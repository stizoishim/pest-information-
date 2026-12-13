import { ThemeProvider } from "./context/ThemeContext";
import { AppProvider, useApp } from "./context/AppContext";
import { AppLayout } from "./components/AppLayout";
import { LandingPage } from "./pages/LandingPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AIAssistantPage } from "./pages/AIAssistantPage";
import { PestLibraryPage } from "./pages/PestLibraryPage";
import { CropInformationPage } from "./pages/CropInformationPage";
import { ExpertAssistancePage } from "./pages/ExpertAssistancePage";
import { ChatHistoryPage } from "./pages/ChatHistoryPage";
import { SettingsPage } from "./pages/SettingsPage";
import { AboutPage } from "./pages/AboutPage";

function PageRouter() {
  const { activePage } = useApp();

  if (activePage === "landing") {
    return <LandingPage />;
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
        return <ExpertAssistancePage />;
      case "history":
        return <ChatHistoryPage />;
      case "settings":
        return <SettingsPage />;
      case "about":
        return <AboutPage />;
      default:
        return <DashboardPage />;
    }
  };

  return <AppLayout>{renderPage()}</AppLayout>;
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
