import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthScreen from '../components/AuthScreen';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';

const ForgotPassword = () => {
  const navigate = useNavigate();
  const { forgotPassword, verifyResetOtp, resetPassword } = useAuth();

  const [step, setStep] = useState(1); // 1=email, 2=otp, 3=new password
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    const result = await forgotPassword(trimmedEmail);
    setLoading(false);

    if (result.success) {
      setCooldown(result.cooldown || 60);
      setInfo(result.message);
      setStep(2);
    } else {
      setError(result.message);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const cleanOtp = otp.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setError('Please enter the 6-digit reset code.');
      return;
    }

    setLoading(true);
    const result = await verifyResetOtp(email.trim(), cleanOtp);
    setLoading(false);

    if (result.success && result.resetToken) {
      setResetToken(result.resetToken);
      setInfo(result.message);
      setStep(3);
    } else {
      setError(result.message || 'Invalid or expired reset code.');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('Password must be at least 8 characters and include at least one letter and one number.');
      return;
    }

    setLoading(true);
    const result = await resetPassword(email.trim(), resetToken, newPassword);
    setLoading(false);

    if (result.success) {
      setInfo(result.message);
      setTimeout(() => navigate('/login', { replace: true }), 1200);
    } else {
      setError(result.message);
    }
  };

  return (
    <AuthScreen
      title="Reset your password"
      description={[
        'Enter your email address to receive a 6-digit reset code.',
        'Enter the 6-digit reset code sent to your inbox.',
        'Choose a new password for your Auralis AI account.',
      ][step - 1]}
    >

      {error && (
        <div className="mb-4 p-3.5 bg-rose-950/80 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {info && (
        <div className="mb-4 p-3.5 bg-emerald-950/80 border border-emerald-500/40 rounded-xl text-emerald-300 text-xs flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{info}</span>
        </div>
      )}

      {step === 1 && (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div>
            <label htmlFor="reset-email" className="block text-xs uppercase tracking-wider font-bold text-slate-400 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field pl-10"
                placeholder="name@example.com"
                required
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3 text-sm flex items-center justify-center space-x-2"
          >
            <span>{loading ? 'Sending Code...' : 'Send Reset Code'}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div>
            <label htmlFor="reset-code" className="block text-xs uppercase tracking-wider font-bold text-slate-400 mb-1.5">
              6-Digit Reset Code
            </label>
            <input
              id="reset-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="input-field text-center text-lg font-mono tracking-[0.4em]"
              placeholder="000000"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="btn-primary w-full py-3 text-sm flex items-center justify-center space-x-2 disabled:opacity-50"
          >
            <span>{loading ? 'Verifying...' : 'Verify Reset Code'}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
          <button
            type="button"
            disabled={cooldown > 0 || loading}
            onClick={handleSendOtp}
            className="w-full text-xs text-purple-400 hover:text-purple-300 font-semibold disabled:text-slate-500 cursor-pointer"
          >
            {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend reset code'}
          </button>
        </form>
      )}

      {step === 3 && (
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label htmlFor="reset-password" className="block text-xs uppercase tracking-wider font-bold text-slate-400 mb-1.5">
              New Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                id="reset-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field pl-10"
                placeholder="Min 8 chars, letters & numbers"
                required
                minLength={8}
              />
            </div>
          </div>
          <div>
            <label htmlFor="reset-confirm-password" className="block text-xs uppercase tracking-wider font-bold text-slate-400 mb-1.5">
              Confirm New Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5 pointer-events-none" />
              <input
                id="reset-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input-field pl-10"
                placeholder="••••••••"
                required
                minLength={8}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3 text-sm flex items-center justify-center space-x-2"
          >
            <span>{loading ? 'Updating Password...' : 'Update Password'}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
      )}

      <div className="mt-6 pt-4 border-t border-white/5 flex items-center justify-between text-xs text-slate-400">
        <Link to="/login" className="inline-flex items-center space-x-1 hover:text-white">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </Link>
        <span className="inline-flex items-center space-x-1 text-[10px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>5-min OTP expiry</span>
        </span>
      </div>
    </AuthScreen>
  );
};

export default ForgotPassword;
