"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ClockActionView } from "@/components/kurir/ClockActionView";
import { ComplianceBoardView } from "@/components/kurir/ComplianceBoardView";
import { CourierHomeView } from "@/components/kurir/CourierHomeView";
import { CourierLeaveView } from "@/components/kurir/CourierLeaveView";
import { CourierScheduleView } from "@/components/kurir/CourierScheduleView";
import { ExportReportView } from "@/components/kurir/ExportReportView";
import {
  KurirAppShell,
  KurirLoadingScreen,
} from "@/components/kurir/KurirAppShell";
import { useKurirSession } from "@/components/kurir/KurirSessionProvider";
import { LoginView } from "@/components/kurir/LoginView";
import { OwnerCourierManagementView } from "@/components/kurir/OwnerCourierManagementView";
import { OwnerDashboardView } from "@/components/kurir/OwnerDashboardView";
import { OwnerLeaveApprovalView } from "@/components/kurir/OwnerLeaveApprovalView";
import { OwnerScheduleView } from "@/components/kurir/OwnerScheduleView";
import { ProfileCompletenessBanner } from "@/components/kurir/ProfileCompletenessBanner";
import { ProfileView } from "@/components/kurir/ProfileView";
import { getDefaultHomeRoute, KURIR_ROUTES } from "@/lib/kurir-routes";

export function RootRedirectPageView() {
  const router = useRouter();
  const { booting, user } = useKurirSession();

  useEffect(() => {
    if (booting) return;
    router.replace(user ? getDefaultHomeRoute(user.role) : KURIR_ROUTES.login);
  }, [booting, user, router]);

  return <KurirLoadingScreen />;
}

export function LoginPageView() {
  const router = useRouter();
  const { booting, user, sessionMessage, handleLoginSuccess } =
    useKurirSession();

  useEffect(() => {
    if (!booting && user) {
      router.replace(getDefaultHomeRoute(user.role));
    }
  }, [booting, user, router]);

  if (booting || user) {
    return <KurirLoadingScreen />;
  }

  return (
    <LoginView
      onSuccess={handleLoginSuccess}
      sessionMessage={sessionMessage}
    />
  );
}

function BerandaContent() {
  const router = useRouter();
  const {
    user,
    records,
    mySchedule,
    slaConfig,
    lastSyncedAt,
    syncing,
    loadData,
  } = useKurirSession();

  if (!user) return null;

  return (
    <>
      <ProfileCompletenessBanner
        user={user}
        onOpenProfile={() => router.push(KURIR_ROUTES.profil)}
      />
      <CourierHomeView
        user={user}
        records={records}
        mySchedule={mySchedule}
        slaConfig={slaConfig}
        lastSyncedAt={lastSyncedAt}
        syncing={syncing}
        onRefresh={() => void loadData(user)}
        onStartClockIn={() => router.push(KURIR_ROUTES.clockIn)}
        onStartClockOut={() => router.push(KURIR_ROUTES.clockOut)}
        onOpenSchedule={() => router.push(KURIR_ROUTES.jadwal)}
      />
    </>
  );
}

export function BerandaPageView() {
  return (
    <KurirAppShell allowedRoles={["kurir"]}>
      <BerandaContent />
    </KurirAppShell>
  );
}

function ClockInContent() {
  const router = useRouter();
  const {
    user,
    openShift,
    mySchedule,
    slaConfig,
    loadData,
    handleSessionExpired,
  } = useKurirSession();
  const submittedRef = useRef(false);

  useEffect(() => {
    if (openShift && !submittedRef.current) {
      router.replace(KURIR_ROUTES.clockOut);
    }
  }, [openShift, router]);

  if (!user) return null;

  return (
    <ClockActionView
      mode="clock-in"
      user={user}
      activeShift={openShift}
      mySchedule={mySchedule}
      slaConfig={slaConfig}
      onBack={() => router.push(KURIR_ROUTES.beranda)}
      onSessionExpired={handleSessionExpired}
      onSuccess={async () => {
        submittedRef.current = true;
        await loadData(user);
        router.push(KURIR_ROUTES.beranda);
      }}
    />
  );
}

export function ClockInPageView() {
  return (
    <KurirAppShell allowedRoles={["kurir"]}>
      <ClockInContent />
    </KurirAppShell>
  );
}

function ClockOutContent() {
  const router = useRouter();
  const {
    user,
    openShift,
    mySchedule,
    slaConfig,
    loadData,
    handleSessionExpired,
  } = useKurirSession();

  if (!user) return null;

  return (
    <ClockActionView
      mode="clock-out"
      user={user}
      activeShift={openShift}
      mySchedule={mySchedule}
      slaConfig={slaConfig}
      onBack={() => router.push(KURIR_ROUTES.beranda)}
      onSessionExpired={handleSessionExpired}
      onSuccess={async () => {
        await loadData(user);
        router.push(KURIR_ROUTES.beranda);
      }}
    />
  );
}

export function ClockOutPageView() {
  return (
    <KurirAppShell allowedRoles={["kurir"]}>
      <ClockOutContent />
    </KurirAppShell>
  );
}

function ProfilContent() {
  const { user, setUser, handleLogout } = useKurirSession();

  if (!user) return null;

  return (
    <ProfileView
      user={user}
      onLogout={handleLogout}
      onUserUpdated={(updated) => setUser(updated)}
    />
  );
}

export function ProfilPageView() {
  return (
    <KurirAppShell>
      <ProfilContent />
    </KurirAppShell>
  );
}

function JadwalContent() {
  const router = useRouter();
  const { user, couriers, approvedLeavesOverlay, openShift } =
    useKurirSession();

  if (!user) return null;

  if (user.role === "owner") {
    return (
      <OwnerScheduleView
        couriers={couriers}
        extraApprovedLeaves={approvedLeavesOverlay}
      />
    );
  }

  return (
    <CourierScheduleView
      user={user}
      hasOpenShift={Boolean(openShift)}
      onStartClockIn={() => router.push(KURIR_ROUTES.clockIn)}
      onStartClockOut={() => router.push(KURIR_ROUTES.clockOut)}
    />
  );
}

export function JadwalPageView() {
  return (
    <KurirAppShell>
      <JadwalContent />
    </KurirAppShell>
  );
}

function IzinContent() {
  const { user, setApprovedLeavesOverlay } = useKurirSession();

  if (!user) return null;

  if (user.role === "owner") {
    return (
      <OwnerLeaveApprovalView
        onLeaveApproved={(lv) =>
          setApprovedLeavesOverlay((prev) => [
            ...prev.filter((item) => item.id !== lv.id),
            lv,
          ])
        }
        onLeaveRejected={(leaveId) =>
          setApprovedLeavesOverlay((prev) =>
            prev.filter((item) => item.id !== leaveId),
          )
        }
      />
    );
  }

  return <CourierLeaveView user={user} />;
}

export function IzinPageView() {
  return (
    <KurirAppShell>
      <IzinContent />
    </KurirAppShell>
  );
}

function DashboardContent() {
  const router = useRouter();
  const {
    user,
    couriers,
    records,
    slaConfig,
    setSlaConfig,
    dailySummary,
    lastSyncedAt,
    syncing,
    loadData,
    handleSessionExpired,
  } = useKurirSession();

  if (!user) return null;

  return (
    <OwnerDashboardView
      couriers={couriers}
      records={records}
      slaConfig={slaConfig}
      dailySummary={dailySummary}
      lastSyncedAt={lastSyncedAt}
      syncing={syncing}
      onRefresh={() => void loadData(user)}
      onSlaUpdated={async (updated) => {
        setSlaConfig(updated);
        await loadData(user);
      }}
      onSessionExpired={handleSessionExpired}
      onGoExport={() => router.push(KURIR_ROUTES.ekspor)}
    />
  );
}

export function DashboardPageView() {
  return (
    <KurirAppShell allowedRoles={["owner"]}>
      <DashboardContent />
    </KurirAppShell>
  );
}

function KesesuaianContent() {
  const { approvedLeavesOverlay } = useKurirSession();
  return <ComplianceBoardView extraApprovedLeaves={approvedLeavesOverlay} />;
}

export function KesesuaianPageView() {
  return (
    <KurirAppShell allowedRoles={["owner"]}>
      <KesesuaianContent />
    </KurirAppShell>
  );
}

function KurirManagementContent() {
  const router = useRouter();
  return (
    <OwnerCourierManagementView
      onOpenCourierSchedule={() => router.push(KURIR_ROUTES.jadwal)}
      onOpenCourierCompliance={() => router.push(KURIR_ROUTES.kesesuaian)}
    />
  );
}

export function KurirManagementPageView() {
  return (
    <KurirAppShell allowedRoles={["owner"]}>
      <KurirManagementContent />
    </KurirAppShell>
  );
}

function EksporContent() {
  const { couriers, records, handleSessionExpired } = useKurirSession();
  return (
    <ExportReportView
      couriers={couriers}
      records={records}
      onSessionExpired={handleSessionExpired}
    />
  );
}

export function EksporPageView() {
  return (
    <KurirAppShell allowedRoles={["owner"]}>
      <EksporContent />
    </KurirAppShell>
  );
}
