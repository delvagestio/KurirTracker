"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { CheckpointScanView } from "@/components/kurir/CheckpointScanView";
import { ClockActionView } from "@/components/kurir/ClockActionView";
import { CourierAttendanceHistoryView } from "@/components/kurir/CourierAttendanceHistoryView";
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
import { OwnerRouteMonitorView } from "@/components/kurir/OwnerRouteMonitorView";
import { OwnerScheduleView } from "@/components/kurir/OwnerScheduleView";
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
    currentShift,
    serverDate,
    mySchedule,
    lastSyncedAt,
    syncing,
    syncError,
    loadData,
  } = useKurirSession();

  if (!user) return null;

  return (
    <CourierHomeView
      user={user}
      records={records}
      currentShift={currentShift}
      serverDate={serverDate}
      mySchedule={mySchedule}
      lastSyncedAt={lastSyncedAt}
      syncing={syncing}
      syncError={syncError}
      onRefresh={() => void loadData(user)}
      onStartClockIn={() => router.push(KURIR_ROUTES.clockIn)}
      onStartClockOut={() => router.push(KURIR_ROUTES.clockOut)}
      onOpenSchedule={() => router.push(KURIR_ROUTES.jadwal)}
      onOpenLeave={() => router.push(KURIR_ROUTES.timeoff)}
      onOpenCheckpoint={() => router.push(KURIR_ROUTES.checkpoint)}
      onOpenProfile={() => router.push(KURIR_ROUTES.profil)}
      onOpenHistory={() => router.push(KURIR_ROUTES.riwayat)}
    />
  );
}

export function BerandaPageView() {
  return (
    <KurirAppShell allowedRoles={["kurir"]}>
      <BerandaContent />
    </KurirAppShell>
  );
}

function RiwayatContent() {
  const router = useRouter();
  const { user, records, serverDate, upsertAttendanceRecord, loadData } =
    useKurirSession();

  if (!user) return null;

  return (
    <CourierAttendanceHistoryView
      user={user}
      initialRecords={records}
      serverDate={serverDate}
      onBack={() => router.push(KURIR_ROUTES.beranda)}
      onCheckpointDeleted={async (updatedShift) => {
        if (updatedShift) {
          upsertAttendanceRecord(updatedShift);
        }
        await loadData(user, { silent: true });
      }}
    />
  );
}

export function RiwayatPageView() {
  return (
    <KurirAppShell allowedRoles={["kurir"]}>
      <RiwayatContent />
    </KurirAppShell>
  );
}

function CheckpointContent() {
  const router = useRouter();
  const {
    user,
    openShift,
    upsertAttendanceRecord,
    loadData,
    handleSessionExpired,
  } = useKurirSession();

  if (!user) return null;

  return (
    <CheckpointScanView
      user={user}
      openShift={openShift}
      onBack={() => router.push(KURIR_ROUTES.beranda)}
      onGoClockIn={() => router.push(KURIR_ROUTES.clockIn)}
      onCheckpointSaved={async () => {
        await loadData(user);
      }}
      onCheckpointDeleted={async (updatedShift) => {
        if (updatedShift) {
          upsertAttendanceRecord(updatedShift);
        }
        await loadData(user, { silent: true });
      }}
      onSessionExpired={handleSessionExpired}
    />
  );
}

export function CheckpointPageView() {
  return (
    <KurirAppShell allowedRoles={["kurir"]}>
      <CheckpointContent />
    </KurirAppShell>
  );
}

function ClockInContent() {
  const router = useRouter();
  const {
    user,
    openShift,
    mySchedule,
    upsertAttendanceRecord,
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
      onBack={() => router.push(KURIR_ROUTES.beranda)}
      onSessionExpired={handleSessionExpired}
      onSuccess={async (createdRecord) => {
        submittedRef.current = true;
        upsertAttendanceRecord(createdRecord);
        router.push(KURIR_ROUTES.beranda);
        void loadData(user, { silent: true });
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
    upsertAttendanceRecord,
    loadData,
    handleSessionExpired,
  } = useKurirSession();
  const submittedRef = useRef(false);

  useEffect(() => {
    if (!openShift && !submittedRef.current) {
      router.replace(KURIR_ROUTES.beranda);
    }
  }, [openShift, router]);

  if (!user || !openShift) return null;

  return (
    <ClockActionView
      mode="clock-out"
      user={user}
      activeShift={openShift}
      mySchedule={mySchedule}
      onBack={() => router.push(KURIR_ROUTES.beranda)}
      onSessionExpired={handleSessionExpired}
      onSuccess={async (updatedRecord) => {
        submittedRef.current = true;
        upsertAttendanceRecord(updatedRecord);
        router.push(KURIR_ROUTES.beranda);
        void loadData(user, { silent: true });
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
  const router = useRouter();
  const { user, setUser, handleLogout } = useKurirSession();

  if (!user) return null;

  return (
    <ProfileView
      user={user}
      onBack={() => router.push(getDefaultHomeRoute(user.role))}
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
  const { user, couriers, approvedLeavesOverlay, openShift, serverDate } =
    useKurirSession();

  if (!user) return null;

  if (user.role === "administrator") {
    return (
      <OwnerScheduleView
        couriers={couriers}
        extraApprovedLeaves={approvedLeavesOverlay}
        onBack={() => router.push(KURIR_ROUTES.dashboard)}
      />
    );
  }

  return (
    <CourierScheduleView
      user={user}
      hasOpenShift={Boolean(openShift)}
      serverDate={serverDate}
      onBack={() => router.push(KURIR_ROUTES.beranda)}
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
  const router = useRouter();
  const { user, setApprovedLeavesOverlay } = useKurirSession();

  if (!user) return null;

  if (user.role === "administrator") {
    return (
      <OwnerLeaveApprovalView
        onBack={() => router.push(KURIR_ROUTES.dashboard)}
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

  return (
    <CourierLeaveView
      user={user}
      onBack={() => router.push(KURIR_ROUTES.beranda)}
    />
  );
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
    serverDate,
    lastSyncedAt,
    syncing,
    syncError,
    loadData,
    handleSessionExpired,
  } = useKurirSession();

  if (!user) return null;

  return (
    <OwnerDashboardView
      user={user}
      couriers={couriers}
      records={records}
      serverDate={serverDate}
      lastSyncedAt={lastSyncedAt}
      syncing={syncing}
      syncError={syncError}
      onRefresh={() => void loadData(user)}
      onSessionExpired={handleSessionExpired}
      onGoCouriers={() => router.push(KURIR_ROUTES.kurir)}
      onGoSchedule={() => router.push(KURIR_ROUTES.jadwal)}
      onGoTimeOff={() => router.push(KURIR_ROUTES.timeoff)}
      onGoLiveMap={() => router.push(KURIR_ROUTES.rute)}
      onGoExport={() => router.push(KURIR_ROUTES.ekspor)}
      onGoProfile={() => router.push(KURIR_ROUTES.profil)}
    />
  );
}

export function DashboardPageView() {
  return (
    <KurirAppShell allowedRoles={["administrator"]}>
      <DashboardContent />
    </KurirAppShell>
  );
}

function KurirManagementContent() {
  const router = useRouter();
  return (
    <OwnerCourierManagementView
      onBack={() => router.push(KURIR_ROUTES.dashboard)}
      onOpenCourierSchedule={() => router.push(KURIR_ROUTES.jadwal)}
    />
  );
}

export function KurirManagementPageView() {
  return (
    <KurirAppShell allowedRoles={["administrator"]}>
      <KurirManagementContent />
    </KurirAppShell>
  );
}

function EksporContent() {
  const router = useRouter();
  const { couriers, records, handleSessionExpired } = useKurirSession();
  return (
    <ExportReportView
      couriers={couriers}
      records={records}
      onBack={() => router.push(KURIR_ROUTES.dashboard)}
      onSessionExpired={handleSessionExpired}
    />
  );
}

export function EksporPageView() {
  return (
    <KurirAppShell allowedRoles={["administrator"]}>
      <EksporContent />
    </KurirAppShell>
  );
}

function RuteContent() {
  const router = useRouter();
  const { couriers } = useKurirSession();
  return (
    <OwnerRouteMonitorView
      couriers={couriers}
      onBack={() => router.push(KURIR_ROUTES.dashboard)}
    />
  );
}

export function RutePageView() {
  return (
    <KurirAppShell allowedRoles={["administrator"]}>
      <RuteContent />
    </KurirAppShell>
  );
}
