import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import AuralisLogo from '../components/AuralisLogo';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

const VerifyOtp = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { verifyOtp, resendOtp } = useAuth();

  const initialEmail = location.state?.email || '';
  const initialCooldown = Number(location.state?.cooldown) || 60;

  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [cooldown, setCooldown] = useState(initialEmail ? initialCooldown : 0);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const inputRefs = useRef([]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const otpCode = digits.join('');

  const handleDigitChange = (index, rawVal) => {
    const cleaned = rawVal.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      pasted.forEach((ch, idx) => {
        next[idx] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(pasted.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your registered email address.');
      return;
    }
    if (!/^\d{6}$/.test(otpCode)) {
      setError('Please enter all 6 digits of your verification code.');
      return;
    }

    setLoading(true);
    const result = await verifyOtp(trimmedEmail, otpCode);
    setLoading(false);

    if (result.success) {
      setSuccessMsg(result.message || 'Email verified! Redirecting to sign in...');
      setTimeout(() => {
        navigate('/login', { replace: true, state: { email: trimmedEmail, verified: true } });
      }, 1200);
    } else {
      setError(result.message || 'Verification failed.');
    }
  };

  const handleResend = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address before requesting a new code.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setResending(true);
    const result = await resendOtp(trimmedEmail, 'email_verification');
    setResending(false);

    if (result.success) {
      setCooldown(result.cooldown || 60);
      setDigits(['', '', '', '', '', '']);
      setSuccessMsg(result.message || 'A new 6-digit verification code has been sent.');
      inputRefs.current[0]?.focus();
    } else {
      if (result.retryAfterSec) {
        setCooldown(result.retryAfterSec);
      }
      setError(result.message || 'Unable to resend verification code.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 relative overflow-hidden bg-[#030712]">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-purple-600/15 blur-[130px] pointer-events-none -z-10" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="glass-panel max-w-md w-full p-6 sm:p-8 border-purple-500/20 shadow-2xl relative"
      >
        <div className="text-center mb-6">
          <AuralisLogo className="w-12 h-12 mx-auto mb-3" />
          <h2 className="text-2xl font-black text-white tracking-tight">Verify Your Email</h2>
          <p className="text-xs text-slate-400 mt-1.5">
            Enter the 6-digit security code sent to your inbox. Codes expire in 5 minutes.
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3.5 bg-rose-950/80 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3.5 bg-emerald-950/80 border border-emerald-500/40 rounded-xl text-emerald-300 text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-5">
          <div>
            <label className="block text-xs uppercase tracking-wider font-bold text-slate-400 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field pl-10"
                placeholder="name@example.com"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider font-bold text-slate-400 mb-2">
              6-Digit Verification Code
            </label>
            <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  maxLength={6}
                  value={digit}
                  onChange={(e) => handleDigitChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  aria-label={`Verification digit ${index + 1}`}
                  className="input-field px-0 py-3 text-center text-lg font-bold font-mono focus:ring-2 focus:ring-violet-500"
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || otpCode.length !== 6}
            className="btn-primary w-full py-3 text-sm flex items-center justify-center space-x-2 disabled:opacity-50"
          >
            {loading ? (
              <span>Verifying Code...</span>
            ) : (
              <>
                <span>Verify Account</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between text-xs">
          <button
            type="button"
            disabled={cooldown > 0 || resending}
            onClick={handleResend}
            className="inline-flex items-center space-x-1.5 text-purple-400 hover:text-purple-300 font-semibold disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
            <span>
              {resending
                ? 'Sending...'
                : cooldown > 0
                ? `Resend code in ${cooldown}s`
                : 'Resend code'}
            </span>
          </button>

          <Link
            to="/signup"
            className="inline-flex items-center space-x-1 text-slate-400 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to signup</span>
          </Link>
        </div>

        <div className="mt-6 pt-4 border-t border-white/5 flex items-center justify-center space-x-2 text-[10px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Single-use encrypted OTP • 5-minute expiry</span>
        </div>
      </motion.div>
    </div>
  );
};

export default VerifyOtp;
