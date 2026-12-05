import { createContext, useState, useContext, useEffect } from 'react';
import axios from 'axios';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Setup Axios interceptors for security & automatic token expiration handling
  useEffect(() => {
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          // Token expired or revoked
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          delete axios.defaults.headers.common['Authorization'];
          setUser(null);
        }
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.response.eject(interceptor);
    };
  }, []);

  // Validate session against /api/auth/me on initial app load
  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem('token');
      const cachedUser = localStorage.getItem('user');

      if (token) {
        axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
        try {
          const res = await axios.get('/api/auth/me');
          if (res.data?.success && res.data?.data?.user) {
            const freshUser = res.data.data.user;
            setUser(freshUser);
            localStorage.setItem('user', JSON.stringify(freshUser));
          } else if (cachedUser) {
            setUser(JSON.parse(cachedUser));
          }
        } catch (err) {
          if (err.response?.status === 401 || err.response?.status === 403) {
            // Token is invalid or expired
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            delete axios.defaults.headers.common['Authorization'];
            setUser(null);
          } else if (cachedUser) {
            // Keep cached user if backend is momentarily restarting
            setUser(JSON.parse(cachedUser));
          }
        }
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  const login = async (email, password) => {
    try {
      const response = await axios.post('/api/auth/login', { email, password });
      const payload = response.data?.data;
      if (!payload?.token || !payload?.user) {
        return {
          success: false,
          message: response.data?.message || 'Unexpected response from authentication server.',
        };
      }
      const { token, user: userData } = payload;

      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(userData));
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      setUser(userData);

      return { success: true };
    } catch (error) {
      const data = error.response?.data;
      const status = error.response?.status;
      if (!error.response || (status >= 500 && !data?.message)) {
        return {
          success: false,
          message: 'Unable to reach the authentication server. Please verify the backend is running.',
        };
      }
      return {
        success: false,
        code: data?.code,
        requiresVerification: Boolean(data?.requiresVerification),
        email: data?.email || email,
        message: data?.message || 'Login failed. Please check your credentials.',
      };
    }
  };

  const signup = async (name, email, password) => {
    try {
      const response = await axios.post('/api/auth/register', {
        name: String(name || '').trim(),
        email: String(email || '').trim(),
        password,
      });

      const data = response.data?.data;
      if (response.data?.requiresVerification) {
        return {
          success: true,
          requiresVerification: true,
          email: data?.email || String(email || '').trim().toLowerCase(),
          resendCooldownSeconds: data?.resendCooldownSeconds || 60,
          message: response.data.message || 'Verification code sent to your email.',
        };
      }

      if (!data?.token || !data?.user) {
        return {
          success: false,
          message: response.data?.message || 'Unexpected response from authentication server.',
        };
      }

      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      axios.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
      setUser(data.user);

      return {
        success: true,
        requiresVerification: false,
        message: response.data.message || 'Account created successfully!',
      };
    } catch (error) {
      const data = error.response?.data;
      const status = error.response?.status;
      if (!error.response || (status >= 500 && !data?.message)) {
        return {
          success: false,
          message: 'Unable to reach the authentication server. Please verify the backend is running.',
        };
      }
      return {
        success: false,
        code: data?.code,
        retryAfterSec: data?.retryAfterSec,
        message: data?.message || 'Unable to create account. Please try again.',
      };
    }
  };

  const verifyOtp = async (email, otp) => {
    try {
      const response = await axios.post('/api/auth/verify-otp', {
        email: String(email || '').trim(),
        otp: String(otp || '').trim(),
      });
      return {
        success: true,
        message: response.data?.message || 'Email verified successfully.',
      };
    } catch (error) {
      const data = error.response?.data;
      return {
        success: false,
        code: data?.code,
        message: data?.message || 'Verification failed. Please check the code and try again.',
      };
    }
  };

  const resendOtp = async (email, purpose = 'email_verification') => {
    try {
      const response = await axios.post('/api/auth/resend-otp', {
        email: String(email || '').trim(),
        purpose,
      });
      return {
        success: true,
        cooldown: response.data?.data?.resendCooldownSeconds || 60,
        message: response.data?.message || 'Verification code sent.',
      };
    } catch (error) {
      const data = error.response?.data;
      return {
        success: false,
        retryAfterSec: data?.retryAfterSec,
        message: data?.message || 'Unable to resend verification code.',
      };
    }
  };

  const forgotPassword = async (email) => {
    try {
      const response = await axios.post('/api/auth/forgot-password', {
        email: String(email || '').trim(),
      });
      return {
        success: true,
        cooldown: response.data?.data?.resendCooldownSeconds || 60,
        message:
          response.data?.message ||
          'If an account with that email exists, a password reset code has been sent.',
      };
    } catch (error) {
      const data = error.response?.data;
      return {
        success: false,
        message: data?.message || 'Unable to process password reset request.',
      };
    }
  };

  const verifyResetOtp = async (email, otp) => {
    try {
      const response = await axios.post('/api/auth/verify-reset-otp', {
        email: String(email || '').trim(),
        otp: String(otp || '').trim(),
      });
      return {
        success: true,
        resetToken: response.data?.data?.resetToken,
        message: response.data?.message || 'Reset code verified.',
      };
    } catch (error) {
      const data = error.response?.data;
      return {
        success: false,
        code: data?.code,
        message: data?.message || 'Invalid or expired reset code.',
      };
    }
  };

  const resetPassword = async (email, resetToken, newPassword) => {
    try {
      const response = await axios.post('/api/auth/reset-password', {
        email: String(email || '').trim(),
        resetToken,
        newPassword,
      });
      return {
        success: true,
        message: response.data?.message || 'Password updated successfully.',
      };
    } catch (error) {
      const data = error.response?.data;
      return {
        success: false,
        message: data?.message || 'Unable to reset password.',
      };
    }
  };

  const logout = () => {
    try {
      axios.post('/api/auth/logout').catch(() => {});
    } finally {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      delete axios.defaults.headers.common['Authorization'];
      setUser(null);
    }
  };

  const updateUser = (userData) => {
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
  };

  const value = {
    user,
    loading,
    login,
    signup,
    verifyOtp,
    resendOtp,
    forgotPassword,
    verifyResetOtp,
    resetPassword,
    logout,
    updateUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
