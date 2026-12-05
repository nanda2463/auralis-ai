import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './context/AuthContext';
import { EmotionProvider } from './context/EmotionContext';
import { ThemeProvider } from './context/ThemeContext';
import { NeuralProvider } from './context/NeuralContext';
import { EnvironmentProvider } from './context/EnvironmentContext';
import EmotionalBackground from './components/EmotionalBackground';
import NeuralShell from './components/NeuralShell';
import ProtectedRoute from './components/ProtectedRoute';
import RouteMeta from './components/RouteMeta';

const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const VerifyOtp = lazy(() => import('./pages/VerifyOtp'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Analytics = lazy(() => import('./pages/Analytics'));
const MoodAnalytics = lazy(() => import('./pages/MoodAnalytics'));
const MoodTracking = lazy(() => import('./pages/MoodTracking'));
const Profile = lazy(() => import('./pages/Profile'));
const FocusMode = lazy(() => import('./pages/FocusMode'));
const Journal = lazy(() => import('./pages/Journal'));
const Chat = lazy(() => import('./pages/Chat'));
const VoiceMood = lazy(() => import('./pages/VoiceMood'));
const Achievements = lazy(() => import('./pages/Achievements'));
const SleepMode = lazy(() => import('./pages/SleepMode'));
const StudyMode = lazy(() => import('./pages/StudyMode'));
const AIModelManager = lazy(() => import('./pages/AIModelManager'));
const StudyPlanner = lazy(() => import('./pages/StudyPlanner'));
const EnvironmentStudio = lazy(() => import('./pages/EnvironmentStudio'));

const RouteLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-[#030712] text-slate-300 text-xs font-mono">
    Loading Auralis Workspace...
  </div>
);

const ProtectedPage = ({ children }) => (
  <ProtectedRoute>
    <EmotionalBackground>
      <NeuralShell>{children}</NeuralShell>
    </EmotionalBackground>
  </ProtectedRoute>
);

function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <EmotionProvider>
            <EnvironmentProvider>
              <NeuralProvider>
                <Router>
                  <RouteMeta />
                  <Suspense fallback={<RouteLoader />}>
                    <Routes>
                      <Route path="/" element={<Landing />} />
                      <Route path="/login" element={<Login />} />
                      <Route path="/signup" element={<Signup />} />
                      <Route path="/verify-otp" element={<VerifyOtp />} />
                      <Route path="/forgot-password" element={<ForgotPassword />} />
                      <Route path="/dashboard" element={<ProtectedPage><Dashboard /></ProtectedPage>} />
                      <Route path="/analytics" element={<ProtectedPage><Analytics /></ProtectedPage>} />
                      <Route path="/mood" element={<ProtectedPage><MoodTracking /></ProtectedPage>} />
                      <Route path="/mood-analytics" element={<ProtectedPage><MoodAnalytics /></ProtectedPage>} />
                      <Route path="/profile" element={<ProtectedPage><Profile /></ProtectedPage>} />
                      <Route path="/focus" element={<ProtectedPage><FocusMode /></ProtectedPage>} />
                      <Route path="/journal" element={<ProtectedPage><Journal /></ProtectedPage>} />
                      <Route path="/chat" element={<ProtectedPage><Chat /></ProtectedPage>} />
                      <Route path="/voice" element={<ProtectedPage><VoiceMood /></ProtectedPage>} />
                      <Route path="/achievements" element={<ProtectedPage><Achievements /></ProtectedPage>} />
                      <Route path="/sleep" element={<ProtectedPage><SleepMode /></ProtectedPage>} />
                      <Route path="/study" element={<ProtectedPage><StudyMode /></ProtectedPage>} />
                      <Route path="/ai-models" element={<ProtectedPage><AIModelManager /></ProtectedPage>} />
                      <Route path="/planner" element={<ProtectedPage><StudyPlanner /></ProtectedPage>} />
                      <Route path="/environments" element={<ProtectedPage><EnvironmentStudio /></ProtectedPage>} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </Router>
              </NeuralProvider>
            </EnvironmentProvider>
          </EmotionProvider>
        </AuthProvider>
      </MotionConfig>
    </ThemeProvider>
  );
}

export default App;
