import { useState } from 'react';
import { Eye, EyeOff, MapPin } from 'lucide-react';
import { api, setToken } from '../api';

export default function LoginView({ onLogin }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api.login(identifier, password);
      setToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (role) => {
    setError('');
    if (role === 'kurir') {
      setIdentifier('budi.santoso@kurirtrack.id');
      setPassword('password123');
    } else {
      setIdentifier('owner@kurirtrack.id');
      setPassword('password123');
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-[#F8FAFC] px-5 py-8">
      <div className="mx-auto w-full max-w-sm">
        {/* Minimal Brand Mark */}
        <div className="mb-6 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F766E] text-white">
            <MapPin className="h-5 w-5" strokeWidth={2.25} />
          </div>
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              KurirTrack
            </span>
            <p className="text-xs font-medium text-slate-500">Operasional Absensi Kurir</p>
          </div>
        </div>

        {/* Login Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h1 className="font-display text-xl font-bold text-slate-900">Masuk ke Akun</h1>
          <p className="mt-1 text-sm text-slate-600">
            Catat clock-in &amp; clock-out kurir harian
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="identifier"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Nomor HP atau Email
              </label>
              <input
                id="identifier"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="081234567890 atau nama@kurirtrack.id"
                className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full rounded-xl bg-[#0F766E] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0D5F58] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          {/* Subtle Demo Role Switcher */}
          <div className="mt-6 border-t border-slate-100 pt-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Akses Cepat Demo
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('kurir')}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#0F766E]/40 hover:bg-teal-50/50 hover:text-[#0F766E]"
              >
                Akun Kurir
              </button>
              <button
                type="button"
                onClick={() => fillDemo('owner')}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-100"
              >
                Akun Owner
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
