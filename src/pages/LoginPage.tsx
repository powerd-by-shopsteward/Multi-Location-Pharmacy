import React, { useState } from 'react';
import { Lock, Mail } from 'lucide-react';
import type { LocationCode } from '../types/erp';
import { useErp } from '../store/erpStore';

export const LoginPage: React.FC = () => {
  const { signInWithEmail, signInBranchPreview, settings, locations } = useErp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your branch email and password.');
      return;
    }
    setSubmitting(true);
    const res = await signInWithEmail(email, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Invalid login credentials.');
    }
  };

  const previewButtons: Array<{ code: LocationCode | 'ADMIN'; label: string }> = [
    ...locations
      .filter((l) => l.location_type === 'shop' && l.is_active)
      .map((s) => ({
        code: s.code,
        label: s.name.split('—')[0].trim(),
      })),
    ...locations
      .filter((l) => l.location_type === 'godown')
      .map((g) => ({
        code: g.code,
        label: 'Godown',
      })),
    { code: 'ADMIN', label: 'Owner / Admin' },
  ];

  return (
    <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] space-y-6">
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-8 shadow-sm space-y-6">
          {/* Brand Header */}
          <div className="flex items-center gap-3">
            {settings.logo_data_url ? (
              <img
                src={settings.logo_data_url}
                alt={settings.trade_name}
                className="w-10 h-10 rounded-xl object-contain bg-white border border-[#E9EAF0] p-1 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#1E1E3A] text-white flex items-center justify-center font-bold text-base shrink-0">
                Rx
              </div>
            )}
            <div>
              <h1 className="text-lg font-bold tracking-tight text-[#111827]">
                {settings.trade_name}
              </h1>
              <p className="text-xs text-[#6B7280]">
                Sign in with your assigned branch or owner account
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="shop1@yourpharmacy.com"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#E9EAF0] rounded-xl bg-[#F7F7FB] focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-[#E9EAF0] rounded-xl bg-[#F7F7FB] focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
                />
              </div>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          {/* Discreet Preview Switcher for Branch Testing */}
          <div className="pt-4 border-t border-[#E9EAF0]">
            <div className="text-[11px] font-medium text-[#6B7280] mb-2.5 text-center">
              Quick Workspace Preview (Before Supabase Users Are Added)
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {previewButtons.map((btn) => (
                <button
                  key={btn.code}
                  type="button"
                  onClick={() => signInBranchPreview(btn.code)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F7F7FB] hover:bg-[#EEEEFB] text-[#374151] hover:text-[#5B5BD6] text-xs font-semibold transition-colors"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
