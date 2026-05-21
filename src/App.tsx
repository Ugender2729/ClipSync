import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { SupabaseProvider } from "./supabase/SupabaseProvider";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { RoomPage } from "./pages/RoomPage";

function App() {
  return (
    <SupabaseProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/room/:roomId" element={<RoomPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
      <Toaster position="bottom-right" />
    </SupabaseProvider>
  );
}

export default App;

