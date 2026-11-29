import { useCallback, useEffect, useState } from 'react';
import { Clock, LayoutDashboard, FileSpreadsheet, User } from 'lucide-react';
import { api, getToken, setToken } from './api';
import { getTodayYmd } from './utils/format';
import LoginView from './views/LoginView';
import CourierHomeView from './views/CourierHomeView';
import ClockActionView from './views/ClockActionView';
import OwnerDashboardView from './views/OwnerDashboardView';
import ExportReportView from './views/ExportReportView';
import ProfileView from './views/ProfileView';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [view, setView] = useState('home'); // 'home' | 'clock-in' | 'clock-out' | 'export' | 'profile'
  const [records, setRecords] = useState([]);
  const [couriers, setCouriers] = useState([]);

  const loadData = useCallback(async (currentUser) => {
    if (!currentUser) return;
    try {
      const attRes = await api.getAttendance();
      setRecords(attRes.records || []);
      if (currentUser.role === 'owner') {
        const courRes = await api.getCouriers();
        setCouriers(courRes.couriers || []);
      }
    } catch {
      // Handled gracefully
    }
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api
      .me()
      .then((res) => {
        setUser(res.user);
        return loadData(res.user);
      })
      .catch(() => {
        setToken(null);
      })
      .finally(() => setBooting(false));
  }, [loadData]);

  const handleLogin = async (loggedUser) => {
    setUser(loggedUser);
    setView('home');
    await loadData(loggedUser);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setToken(null);
    setUser(null);
    setRecords([]);
    setCouriers([]);
    setView('home');
  };

  if (booting) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-[430px] items-center justify-center bg-[#F8FAFC]">
        <p className="text-sm font-medium text-slate-500">Memuat KurirTrack...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto min-h-dvh max-w-[430px] border-x border-slate-200 bg-[#F8FAFC]">
        <LoginView onLogin={handleLogin} />
      </div>
    );
  }

  const todayYmd = getTodayYmd();
  const activeShift = records.find((r) => r.date === todayYmd && !r.clockOutAt) || null;
  const isOwner = user.role === 'owner';

  const showBottomNav = view !== 'clock-in' && view !== 'clock-out';

  const navItems = isOwner
    ? [
        { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'export', label: 'Export', icon: FileSpreadsheet },
        { id: 'profile', label: 'Profil', icon: User },
      ]
    : [
        { id: 'home', label: 'Absensi', icon: Clock },
        { id: 'profile', label: 'Profil', icon: User },
      ];

  return (
    <div className="print-only-full relative mx-auto min-h-dvh max-w-[430px] border-x border-slate-200 bg-[#F8FAFC]">
      {view === 'home' && !isOwner && (
        <CourierHomeView user={user} records={records} onNavigate={setView} />
      )}

      {view === 'home' && isOwner && (
        <OwnerDashboardView
          user={user}
          records={records}
          couriers={couriers}
          onNavigateExport={() => setView('export')}
        />
      )}

      {(view === 'clock-in' || view === 'clock-out') && !isOwner && (
        <ClockActionView
          mode={view === 'clock-out' ? 'out' : 'in'}
          user={user}
          activeShift={activeShift}
          onBack={() => setView('home')}
          onSuccess={async () => {
            await loadData(user);
            setView('home');
          }}
        />
      )}

      {view === 'export' && isOwner && (
        <ExportReportView records={records} couriers={couriers} />
      )}

      {view === 'profile' && <ProfileView user={user} onLogout={handleLogout} />}

      {showBottomNav && (
        <nav className="no-print fixed bottom-0 left-1/2 z-40 flex w-full max-w-[430px] -translate-x-1/2 border-t border-slate-200 bg-white">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold transition-colors ${
                  active ? 'text-[#0F766E]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.25 : 1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
