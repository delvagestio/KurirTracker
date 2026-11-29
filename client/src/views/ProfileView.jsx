import { Phone, Mail, Briefcase, MapPin, Calendar, Bike, LogOut } from 'lucide-react';
import { formatDateId } from '../utils/format';

export default function ProfileView({ user, onLogout }) {
  const rows = [
    { icon: Phone, label: 'Nomor Handphone', value: user.phone },
    { icon: Mail, label: 'Email', value: user.email },
    { icon: Briefcase, label: 'Posisi / Jabatan', value: user.position },
    { icon: MapPin, label: 'Area Operasional', value: user.area },
    { icon: Bike, label: 'Kendaraan', value: user.vehicle || '-' },
    { icon: Calendar, label: 'Tanggal Bergabung', value: formatDateId(user.joinDate) },
  ];

  return (
    <div className="space-y-4 px-4 pb-24 pt-4">
      <h1 className="font-display text-lg font-bold text-slate-900">Profil Akun</h1>

      {/* Identity Card */}
      <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
        <img
          src={user.avatarUrl}
          alt={user.name}
          className="h-16 w-16 rounded-full border border-slate-200 object-cover"
        />
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-base font-bold text-slate-900">
            {user.name}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
              {user.role === 'owner' ? 'Owner / Admin' : 'Kurir Lapangan'}
            </span>
            <span className="font-mono-tabular text-xs text-slate-500">
              ID: {user.employeeId}
            </span>
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Status Akun: {user.status || 'Aktif'}
          </div>
        </div>
      </div>

      {/* Employee Details Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Informasi Karyawan
        </h3>
        <div className="divide-y divide-slate-100">
          {rows.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-slate-500">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block text-[11px] text-slate-500">{item.label}</span>
                  <span className="block truncate text-sm font-semibold text-slate-800">
                    {item.value}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Logout Button */}
      <button
        type="button"
        onClick={onLogout}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-3 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
      >
        <LogOut className="h-4 w-4" />
        Keluar dari Akun
      </button>
    </div>
  );
}
