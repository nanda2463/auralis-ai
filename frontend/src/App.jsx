import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { EmotionProvider } from './context/EmotionContext';
import EmotionalBackground from './components/EmotionalBackground';
import ProtectedRoute from './components/ProtectedRoute';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Dashboard from './pages/Dashboard';
import Analytics from './pages/Analytics';
import MoodAnalytics from './pages/MoodAnalytics';
import Profile from './pages/Profile';
import FocusMode from './pages/FocusMode';
import Journal from './pages/Journal';
import Chat from './pages/Chat';
import VoiceMood from './pages/VoiceMood';
import Achievements from './pages/Achievements';
import SleepMode from './pages/SleepMode';

function App() {
  return (
    <AuthProvider>
      <EmotionProvider>
        <Router>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <Dashboard />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/analytics"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <Analytics />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/mood-analytics"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <MoodAnalytics />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <Profile />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/focus"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <FocusMode />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/journal"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <Journal />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/chat"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <Chat />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/voice"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <VoiceMood />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/achievements"
              element={
                <ProtectedRoute>
                  <EmotionalBackground>
                    <Achievements />
                  </EmotionalBackground>
                </ProtectedRoute>
              }
            />
            <Route
              path="/sleep"
              element={
                <ProtectedRoute>
                  <SleepMode />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </EmotionProvider>
    </AuthProvider>
  );
}

export default App;
