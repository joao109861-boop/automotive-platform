import { redirect } from "next/navigation";
import {
  GarageWorkspace,
  type AppointmentItem,
  type MaintenancePlanPayload,
  type PassportPayload,
  type ServiceRequestItem
} from "@/components/garage/garage-workspace";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function GaragePage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const [vehiclesRes, reqRes, apptRes] = await Promise.all([
    callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<ServiceRequestItem[]>("/api/v1/service-requests?scope=mine", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<AppointmentItem[]>("/api/v1/appointments", {
      method: "GET",
      token: session.token
    })
  ]);

  if (vehiclesRes.status === 401) {
    redirect("/auth/login");
  }

  const vehicles = vehiclesRes.data ?? [];
  const firstVehicleId = vehicles[0]?.id;

  let initialPassport: PassportPayload | null = null;
  let initialPlan: MaintenancePlanPayload | null = null;
  if (firstVehicleId) {
    const [passRes, planRes] = await Promise.all([
      callFastApiAuthenticated<PassportPayload>(
        `/api/v1/passport/vehicles/${encodeURIComponent(firstVehicleId)}`,
        { method: "GET", token: session.token }
      ),
      callFastApiAuthenticated<MaintenancePlanPayload>(
        `/api/v1/garage/vehicles/${encodeURIComponent(firstVehicleId)}/maintenance-plan?monthlyKm=1500&severeUsage=false`,
        { method: "GET", token: session.token }
      )
    ]);
    initialPassport = passRes.data;
    initialPlan = planRes.data;
  }

  return (
    <GarageWorkspace
      vehicles={vehicles}
      initialPassport={initialPassport}
      initialPlan={initialPlan}
      initialRequests={reqRes.data ?? []}
      initialAppointments={apptRes.data ?? []}
    />
  );
}
