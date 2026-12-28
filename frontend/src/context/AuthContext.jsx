import { createContext, useState, useContext, useEffect } from 'react';
import axios from 'axios';

const AuthContext = createContext();

const isMisconfiguredProdApi = () => import.meta.env.PROD && !axios.defaults.baseURL;

const formatAuthRequestError = (error, fallbackMessage) => {
  if (isMisconfiguredProdApi()) {
    return {
      success: false,
      code: 'API_URL_NOT_CONFIGURED',
      message: 'Authentication service URL is not configured for this deployment. Please contact support.',
    };
  }

  if (!error.response) {
    const isTimeout = error.code === 'ECONNABORTED';
    return {
      success: false,
      code: isTimeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: isTimeout
        ? 'The authentication server took too long to respond. Please try again.'
        : 'Unable to reach the authentication server. Please check your connection and try again.',
    };
  }

  const { data, status } = error.response;
  const isJsonPayload = data && typeof data === 'object';

  if (status >= 500 && (!isJsonPayload || !data.message)) {
    return {
      success: false,
      code: 'SERVER_UNAVAILABLE',
      message: 'Authentication service is temporarily unavailable. Please try again shortly.',
    };
  }

  if (!isJsonPayload) {
    return {
      success: false,
      code: 'INVALID_SERVER_RESPONSE',
      message: `Unexpected response from authentication server (HTTP ${status}). Please try again.`,
    };
  }

  return {
    success: false,
    code: data.code,
    retryAfterSec: data.retryAfterSec,
    requiresVerification: Boolean(data.requiresVerification),
    email: data.email,
    message: data.message || fallbackMessage,
  };
};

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
        const token = localStorage.getItem('token');
        if (token && error.response?.status === 401 && error.config?.headers?.Authorization === 'Bearer ' + token) {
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
          } else {
            setUser(null);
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
            try { setUser(JSON.parse(cachedUser)); } catch { localStorage.removeItem('user'); }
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
      const formatted = formatAuthRequestError(error, 'Login failed. Please check your credentials.');
      return {
        ...formatted,
        email: formatted.email || email,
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

      if (!response.data || typeof response.data !== 'object') {
        return {
          success: false,
          message: isMisconfiguredProdApi()
            ? 'Authentication service URL is not configured for this deployment. Please contact support.'
            : 'Unexpected response from authentication server.',
        };
      }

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
      return formatAuthRequestError(error, 'Unable to create account. Please try again.');
    }
  };

  const verifyOtp = async (email, otp) => {
    try {
      const response = await axios.post('/api/auth/verify-otp', {
        email: String(email || '').trim(),
        otp: String(otp || '').trim(),
      });
      if (response.data?.success !== true) throw new Error('Unexpected verification response');
      return {
        success: true,
        message: response.data?.message || 'Email verified successfully.',
      };
    } catch (error) {
      return formatAuthRequestError(error, 'Verification failed. Please check the code and try again.');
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
      return formatAuthRequestError(error, 'Unable to resend verification code.');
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
      return formatAuthRequestError(error, 'Unable to process password reset request.');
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
      return formatAuthRequestError(error, 'Invalid or expired reset code.');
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
      return formatAuthRequestError(error, 'Unable to reset password.');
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
