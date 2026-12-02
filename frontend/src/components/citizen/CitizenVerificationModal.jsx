import React, { useState, useEffect, useRef } from 'react';
import { RecaptchaVerifier, signInWithPhoneNumber, signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../../services/firebase';
import api from '../../services/api';
import { ShieldCheck, Phone, Mail, X, CheckCircle2, Loader2 } from 'lucide-react';

export const CitizenVerificationModal = ({
  isOpen,
  onClose,
  initialName = '',
  initialPhone = '',
  onVerified
}) => {
  const [mode, setMode] = useState('PHONE_OTP'); // 'PHONE_OTP' | 'GOOGLE'
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [otp, setOtp] = useState('');
  const [confirmationResult, setConfirmationResult] = useState(null);
  const [demoOtp, setDemoOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const recaptchaRef = useRef(null);

  useEffect(() => {
    setName(initialName);
    setPhone(initialPhone);
  }, [initialName, initialPhone]);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch (e) {}
        recaptchaRef.current = null;
      }
    };
  }, []);

  if (!isOpen) return null;

  const setupRecaptcha = () => {
    const container = document.getElementById('recaptcha-container');
    if (container) container.innerHTML = '';
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch (e) {}
      recaptchaRef.current = null;
    }
    recaptchaRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
      size: 'invisible'
    });
    return recaptchaRef.current;
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setLoading(true);
    try {
      const appVerifier = setupRecaptcha();
      const formattedPhone = `+91${phone}`;
      const result = await signInWithPhoneNumber(auth, formattedPhone, appVerifier);
      setConfirmationResult(result);
    } catch (err) {
      console.error('Firebase Phone OTP Error:', err);
      if (
        err.code === 'auth/billing-not-enabled' ||
        err.message?.includes('billing-not-enabled')
      ) {
        const generated = String(Math.floor(100000 + Math.random() * 900000));
        setDemoOtp(generated);
        setConfirmationResult({ isDemo: true });
        setError('');
      } else {
        setError(
          err.message ||
            'Failed to send OTP. Ensure Phone Auth is enabled and domain is authorized in Firebase.'
        );
      }
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch (e) {}
        recaptchaRef.current = null;
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    if (!otp || otp.length < 6) {
      setError('Please enter the 6-digit OTP sent to your mobile.');
      return;
    }

    setLoading(true);
    try {
      if (confirmationResult?.isDemo) {
        if (otp.trim() !== demoOtp) {
          setError('Invalid OTP. Please enter the 6-digit OTP shown above.');
          setLoading(false);
          return;
        }
      } else {
        await confirmationResult.confirm(otp);
      }
      onVerified({
        name: name.trim(),
        phone: `+91 ${phone}`,
        email: ''
      });
    } catch (err) {
      setError('Invalid OTP. Please check and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    if (phone && phone.length !== 10) {
      setError('If providing a phone number, it must be 10 digits.');
      return;
    }

    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;

      // Sync with backend citizen account
      let backendToken = null;
      try {
        const { data } = await api.post('/auth/citizen/firebase', {
          email: fbUser.email,
          name: fbUser.displayName || name || fbUser.email?.split('@')[0],
          firebaseUid: fbUser.uid,
          phone: phone || '9999999999'
        });
        if (data.success && data.token) {
          backendToken = data.token;
          localStorage.setItem('resqone_token', data.token);
        }
      } catch (syncErr) {
        console.warn('Backend Firebase sync note:', syncErr.message);
      }

      onVerified({
        name: fbUser.displayName || name || 'Verified Citizen',
        email: fbUser.email || '',
        phone: phone ? `+91 ${phone}` : fbUser.phoneNumber || 'Verified via Google',
        token: backendToken
      });
    } catch (err) {
      console.error('Google Sign-In Error:', err);
      setError(err.message || 'Google Sign-In failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h3 className="text-base font-black text-slate-900">
              Verify Identity to Submit Report
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          To prevent fake alerts, please verify your identity via <strong>Mobile OTP</strong> or{' '}
          <strong>Google Sign-In</strong> before transmitting this emergency report.
        </p>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('PHONE_OTP');
              setError('');
            }}
            className={`py-2 rounded-lg text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
              mode === 'PHONE_OTP'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Mobile OTP</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('GOOGLE');
              setError('');
            }}
            className={`py-2 rounded-lg text-xs font-bold transition flex items-center justify-center space-x-1.5 ${
              mode === 'GOOGLE'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Sign in with Google</span>
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border-l-4 border-red-500 p-3 rounded text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {mode === 'PHONE_OTP' ? (
          !confirmationResult ? (
            <form onSubmit={handleSendOtp} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Your Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z\s'.]/g, ''))}
                  className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Mobile Number (10 Digits)
                </label>
                <div className="flex items-center">
                  <span className="bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg px-3 py-2.5 font-bold text-slate-600">
                    +91
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    placeholder="9876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full border border-slate-300 rounded-r-lg p-2.5 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl transition shadow-md flex items-center justify-center space-x-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Phone className="w-4 h-4" />}
                <span>{loading ? 'Sending Real SMS OTP...' : 'Send OTP & Verify'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-3 text-xs">
              <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-lg text-emerald-800 space-y-1">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>
                    {demoOtp
                      ? `Test Mode OTP generated for +91 ${phone}:`
                      : `OTP sent to +91 ${phone}. Please enter it below:`}
                  </span>
                </div>
                {demoOtp && (
                  <div className="font-mono font-black text-sm text-emerald-900 bg-white px-2.5 py-1 rounded border border-emerald-300 inline-block">
                    OTP: {demoOtp}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Enter 6-Digit OTP
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-center font-mono text-base tracking-widest outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl transition shadow-md flex items-center justify-center space-x-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{loading ? 'Verifying & Submitting...' : 'Verify OTP & Submit Report'}</span>
              </button>
            </form>
          )
        ) : (
          <div className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">
                Contact Mobile Number (Optional, 10 Digits)
              </label>
              <input
                type="tel"
                maxLength={10}
                placeholder="9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:ring-2 focus:ring-resq-blue"
              />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold py-3 rounded-xl transition shadow-sm flex items-center justify-center space-x-2"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-resq-blue" />
              ) : (
                <img
                  src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
                  alt="Google"
                  className="w-4 h-4"
                />
              )}
              <span>{loading ? 'Signing in with Google...' : 'Continue with Google & Submit'}</span>
            </button>
          </div>
        )}

        {/* Invisible Recaptcha Container */}
        <div id="recaptcha-container"></div>
      </div>
    </div>
  );
};
