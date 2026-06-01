import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const navLinks = [
    { path: '/dashboard', label: 'Dashboard' },
    { path: '/focus', label: 'Focus' },
    { path: '/chat', label: 'Chat' },
    { path: '/mood-analytics', label: 'Mood' },
    { path: '/journal', label: 'Journal' },
    { path: '/voice', label: 'Voice' },
    { path: '/achievements', label: 'Badges' },
    { path: '/analytics', label: 'Stats' },
    { path: '/profile', label: 'Profile' },
  ];

  return (
    <nav className="bg-slate-900/80 backdrop-blur-md border-b border-slate-700/50 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <Link to="/dashboard" className="flex items-center space-x-2 shrink-0">
            <motion.div
              whileHover={{ rotate: 360 }}
              transition={{ duration: 0.5 }}
              className="text-2xl"
            >
              🧠
            </motion.div>
            <span className="text-xl font-bold bg-gradient-to-r from-purple-400 to-blue-400 bg-clip-text text-transparent hidden sm:block">
              MindMirror AI
            </span>
          </Link>

          <div className="hidden lg:flex items-center space-x-1 overflow-x-auto">
            {navLinks.map((link) => (
              <Link
                key={link.path}
                to={link.path}
                className={`px-2.5 py-1.5 rounded-lg text-sm transition-all whitespace-nowrap ${
                  location.pathname === link.path
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center space-x-3">
            <Link
              to="/sleep"
              className="text-lg hover:scale-110 transition-transform"
              title="Sleep Mode"
            >
              🌙
            </Link>
            <span className="text-slate-300 text-sm hidden md:block">
              {user?.name}
            </span>
            <button onClick={() => setMenuOpen(!menuOpen)} className="lg:hidden btn-secondary text-sm py-1 px-2">
              ☰
            </button>
            <button onClick={handleLogout} className="btn-secondary text-sm hidden sm:block">
              Logout
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="lg:hidden pb-4 flex flex-wrap gap-2"
            >
              {navLinks.map((link) => (
                <Link
                  key={link.path}
                  to={link.path}
                  onClick={() => setMenuOpen(false)}
                  className={`px-3 py-1.5 rounded-lg text-sm ${
                    location.pathname === link.path
                      ? 'bg-purple-600 text-white'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {link.label}
                </Link>
              ))}
              <button onClick={handleLogout} className="btn-secondary text-sm w-full mt-2">
                Logout
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </nav>
  );
};

export default Navbar;
