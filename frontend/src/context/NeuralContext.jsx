import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { collectBrowserDeviceHints } from '../utils/deviceAssessment';

const NeuralContext = createContext();

export const useNeural = () => {
  const ctx = useContext(NeuralContext);
  if (!ctx) throw new Error('useNeural must be used within NeuralProvider');
  return ctx;
};

/**
 * Tracks real application & AI processing state, automatic AI initialization,
 * browser device assessment, and Cloud/Local/Auto mode switching.
 */
export const NeuralProvider = ({ children }) => {
  const [coreState, setCoreState] = useState('idle'); // idle | processing | active_study | ai_response | focus_session | error
  const [activeModel, setActiveModel] = useState('');
  const [aiConnected, setAiConnected] = useState(false);
  const [aiChecking, setAiChecking] = useState(true);
  const [aiError, setAiError] = useState(null);
  const [lastEventLabel, setLastEventLabel] = useState('System Standby');
  const [readiness, setReadiness] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const runDeviceAssessment = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return null;
    try {
      const hints = await collectBrowserDeviceHints();
      const res = await axios.post('/api/ai/device-assessment', hints);
      if (res.data?.success) {
        setReadiness((prev) =>
          prev ? { ...prev, deviceProfile: res.data.data.profile } : prev
        );
        return res.data.data;
      }
    } catch {
      // Non-blocking
    }
    return null;
  }, []);

  const initializeAiWorkspace = useCallback(async ({ verifyInference = false } = {}) => {
    const token = localStorage.getItem('token');
    if (!token) {
      setAiChecking(false);
      return null;
    }
    setAiChecking(true);
    try {
      await runDeviceAssessment();
      const res = await axios.post('/api/ai/initialize', { verifyInference });
      if (res.data?.success && res.data?.data) {
        const data = res.data.data;
        const connected = data.activeSource !== 'none';
        setReadiness(data);
        setAiConnected(connected);
        setAiError(connected ? null : data.verificationError || null);
        if (data.activeModelId) {
          setActiveModel(data.activeModelId);
        }
        if (data.onboardingCompleted === false) {
          setSetupOpen(true);
        }
        return data;
      }
    } catch (err) {
      // Do not mark a working provider permanently offline on transient network hiccups
      const status = err?.response?.status;
      if (status === 401 || status === 403 || status === 400) {
        setAiConnected(false);
        setAiError(err?.response?.data?.message || 'Provider credentials are missing or invalid.');
      }
    } finally {
      setAiChecking(false);
    }
    return null;
  }, [runDeviceAssessment]);

  const refreshAiStatus = useCallback(() => {
    const token = localStorage.getItem('token');
    if (token) {
      return initializeAiWorkspace({ verifyInference: false });
    }
    setAiChecking(true);
    return axios
      .get('/api/ai/status')
      .then((res) => {
        const data = res.data?.data;
        if (res.data?.success && data) {
          const connected =
            data.activeSource !== undefined
              ? data.activeSource !== 'none'
              : Boolean(data.cloud?.available || data.localLlm?.available);
          setAiConnected(connected);
          setAiError(connected ? null : data.verificationError || null);
          if (data.primaryModel) {
            setActiveModel(data.primaryModel);
          } else if (data.localLlm?.activeModel && data.localLlm.available) {
            setActiveModel(data.localLlm.activeModel);
          } else {
            setActiveModel('');
          }
        }
      })
      .catch(() => setAiConnected(false))
      .finally(() => setAiChecking(false));
  }, [initializeAiWorkspace]);

  const switchAiMode = useCallback(async (patch) => {
    const res = await axios.put('/api/ai/mode', patch);
    if (res.data?.success) {
      await initializeAiWorkspace({ verifyInference: false });
    }
    return res.data?.data;
  }, [initializeAiWorkspace]);

  const deleteDeviceProfile = useCallback(async () => {
    await axios.delete('/api/ai/device-profile');
    setReadiness((prev) => (prev ? { ...prev, deviceProfile: null } : prev));
  }, []);

  useEffect(() => {
    refreshAiStatus();

    const reqInterceptor = axios.interceptors.request.use((config) => {
      const url = config.url || '';
      if (
        (url.includes('/api/ai') ||
          url.includes('/api/chat') ||
          url.includes('/api/study') ||
          url.includes('/api/mood/detect')) &&
        !url.includes('/api/ai/initialize') &&
        !url.includes('/api/ai/readiness') &&
        !url.includes('/api/ai/device-assessment')
      ) {
        setCoreState('processing');
        setLastEventLabel('AI Inference Active');
      }
      return config;
    });

    const resInterceptor = axios.interceptors.response.use(
      (response) => {
        const url = response.config?.url || '';
        if (
          (url.includes('/api/ai') ||
            url.includes('/api/chat') ||
            url.includes('/api/study') ||
            url.includes('/api/mood/detect')) &&
          !url.includes('/api/ai/initialize') &&
          !url.includes('/api/ai/readiness') &&
          !url.includes('/api/ai/device-assessment')
        ) {
          setCoreState('ai_response');
          setLastEventLabel('Response Synthesized');
          const payload = response.data?.data;
          if (response.data?.success && payload && payload.executionSource !== 'none' && (payload.reply || payload.content || payload.executionSource)) {
            const derivedSource =
              payload.executionSource === 'local'
                ? 'local'
                : payload.providerType === 'auralis-cloud'
                ? 'cloud'
                : 'provider';
            setAiConnected(true);
            setAiError(null);
            if (payload.model) {
              setActiveModel(payload.model);
            }
            setReadiness((prev) => ({
              ...(prev || {}),
              activeSource: derivedSource,
              activeProviderName: payload.provider || prev?.activeProviderName || 'NVIDIA NIM',
              activeModelId: payload.model || prev?.activeModelId,
              verificationError: null,
            }));
          }
          setTimeout(() => {
            setCoreState((curr) => (curr === 'ai_response' ? 'idle' : curr));
          }, 2200);
        }
        return response;
      },
      (error) => {
        const url = error.config?.url || '';
        if (
          (url.includes('/api/ai') ||
            url.includes('/api/chat') ||
            url.includes('/api/study') ||
            url.includes('/api/mood/detect')) &&
          !url.includes('/api/ai/initialize') &&
          !url.includes('/api/ai/readiness') &&
          !url.includes('/api/ai/device-assessment')
        ) {
          setCoreState('error');
          setLastEventLabel('Inference Error');
          const serverMsg = error?.response?.data?.message || '';
          const status = error?.response?.status;
          if (
            status === 401 ||
            status === 403 ||
            /api key|credential|no ai provider|not configured/i.test(serverMsg)
          ) {
            setAiConnected(false);
            setAiError(serverMsg || 'Provider credentials are missing or invalid.');
          }
          setTimeout(() => {
            setCoreState((curr) => (curr === 'error' ? 'idle' : curr));
          }, 3000);
        }
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.request.eject(reqInterceptor);
      axios.interceptors.response.eject(resInterceptor);
    };
  }, [refreshAiStatus]);

  return (
    <NeuralContext.Provider
      value={{
        coreState,
        setCoreState,
        activeModel,
        setActiveModel,
        aiConnected,
        aiChecking,
        aiError,
        lastEventLabel,
        setLastEventLabel,
        readiness,
        setupOpen,
        setSetupOpen,
        refreshAiStatus,
        initializeAiWorkspace,
        runDeviceAssessment,
        switchAiMode,
        deleteDeviceProfile,
      }}
    >
      {children}
    </NeuralContext.Provider>
  );
};
