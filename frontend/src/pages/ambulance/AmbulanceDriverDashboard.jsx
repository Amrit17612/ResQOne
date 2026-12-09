import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import api from '../../services/api';
import socket from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import {
  ShieldAlert,
  Radio,
  MapPin,
  Clock,
  CheckCircle2,
  Navigation,
  Send,
  Building,
  Activity,
  Hospital
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const driverIcon = L.divIcon({
  className: 'amb-driver-icon',
  html: `<div style="background:#f59e0b;color:white;font-weight:900;font-size:10px;padding:3px 6px;border-radius:6px;border:2px solid white;box-shadow:0 3px 6px rgba(0,0,0,0.4);">🚑 DRIVER AMB</div>`,
  iconSize: [96, 24],
  iconAnchor: [48, 24]
});

const incidentIcon = L.divIcon({
  className: 'driver-inc-icon',
  html: `<div style="background:#dc2626;color:white;font-weight:900;font-size:10px;padding:3px 6px;border-radius:6px;border:2px solid white;box-shadow:0 3px 6px rgba(0,0,0,0.4);">🚨 EMERGENCY</div>`,
  iconSize: [96, 24],
  iconAnchor: [48, 24]
});

const DRIVER_STAGES = [
  { id: 'UNIT_DISPATCHED', label: '1. Start Dispatch' },
  { id: 'ARRIVED_AT_SCENE', label: '2. Arrived at Scene' },
  { id: 'PATIENT_PICKED_UP', label: '3. Patient Picked Up' },
  { id: 'EN_ROUTE_TO_HOSPITAL', label: '4. En Route to Hospital' },
  { id: 'ARRIVED_AT_HOSPITAL', label: '5. Arrived at Hospital' },
  { id: 'PATIENT_HANDOVER_COMPLETED', label: '6. Complete Handover' }
];

export const AmbulanceDriverDashboard = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'active';
  const [assignedIncident, setAssignedIncident] = useState(null);
  const [historyIncidents, setHistoryIncidents] = useState([]);
  const [assignedUnit, setAssignedUnit] = useState(null);
  const [currentStage, setCurrentStage] = useState('UNIT_DISPATCHED');
  const [isGpsStreaming, setIsGpsStreaming] = useState(false);
  const [gpsCoords, setGpsCoords] = useState([31.2487, 75.6988]); // Base Hospital default
  const [routeCoords, setRouteCoords] = useState([]);
  const [routeInfo, setRouteInfo] = useState(null);
  const [timer, setTimer] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [loadingUnit, setLoadingUnit] = useState(true);

  useEffect(() => {
    fetchHospitalBaseCoords();
    fetchActiveAssignment();
    fetchMyUnit();

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [timer]);

  const fetchHospitalBaseCoords = async () => {
    try {
      const { data } = await api.get('/hospitals');
      if (data.success && data.hospitals?.length > 0) {
        const myHosp =
          data.hospitals.find((h) => h._id === user?.organizationId) || data.hospitals[0];
        if (myHosp?.location?.coordinates?.length === 2) {
          const [lng, lat] = myHosp.location.coordinates;
          const isOldDelhiDefault = Math.abs(lat - 28.6139) < 0.1 && Math.abs(lng - 77.209) < 0.1;
          if (isOldDelhiDefault && myHosp.address?.toLowerCase().includes('phagwara')) {
            setGpsCoords([31.2240, 75.7708]); // Phagwara City Care Hospital
          } else {
            setGpsCoords([lat, lng]);
          }
        }
      }
    } catch (e) {}
  };

  const fetchMyUnit = async () => {
    try {
      const { data } = await api.get('/dispatch/my-unit');
      if (data.success && data.unit) {
        setAssignedUnit(data.unit);
        if (data.unit.currentLocation?.coordinates) {
          setGpsCoords([data.unit.currentLocation.coordinates[1], data.unit.currentLocation.coordinates[0]]);
        }
      } else {
        setAssignedUnit(null);
      }
    } catch (e) {
      console.warn('Unit profile fetch note:', e.message);
      setAssignedUnit(null);
    } finally {
      setLoadingUnit(false);
    }
  };

  const fetchActiveAssignment = async () => {
    try {
      const { data: ambData } = await api.get('/ambulances');
      if (ambData.success && ambData.ambulances?.length > 0) {
        const myAmb =
          ambData.ambulances.find(
            (a) =>
              a.activeIncidentId &&
              ((user?.phone && a.driverPhone?.includes(user.phone.slice(-10))) ||
                (user?.name && a.driverName?.toLowerCase() === user.name.toLowerCase()))
          ) || ambData.ambulances.find((a) => a.activeIncidentId);

        if (myAmb?.activeIncidentId) {
          setAssignedIncident(myAmb.activeIncidentId);
          setAssignedUnit(myAmb);
          return;
        }
      }
      const { data } = await api.get('/incidents?status=DISPATCHED');
      if (data.success && data.incidents?.length > 0) {
        setAssignedIncident(data.incidents[0]);
      }

      const { data: histData } = await api.get('/incidents');
      if (histData.success) {
        setHistoryIncidents(
          (histData.incidents || []).filter((i) => i.status === 'RESOLVED' || i.status === 'CLOSED')
        );
      }
    } catch (e) {
      console.warn('Assignment fetch note:', e.message);
    }
  };

  // Fetch real road route via OSRM whenever driver or incident coords change
  useEffect(() => {
    const incCoords = assignedIncident?.location?.coordinates;
    if (!incCoords || incCoords.length < 2) return;
    const [incLng, incLat] = incCoords;
    const [drvLat, drvLng] = gpsCoords;

    fetch(
      `https://router.project-osrm.org/route/v1/driving/${drvLng},${drvLat};${incLng},${incLat}?overview=full&geometries=geojson`
    )
      .then((r) => r.json())
      .then((res) => {
        const route = res?.routes?.[0];
        if (route?.geometry?.coordinates) {
          setRouteCoords(route.geometry.coordinates.map(([lng, lat]) => [lat, lng]));
          setRouteInfo({
            distanceKm: (route.distance / 1000).toFixed(1),
            durationMin: Math.max(1, Math.round(route.duration / 60))
          });
        }
      })
      .catch(() => {});
  }, [gpsCoords[0], gpsCoords[1], assignedIncident?._id]);

  const handleStageUpdate = async (stage) => {
    const activeUnitId = user?.unitId || assignedUnit?._id;
    if (!activeUnitId) {
      setStatusMessage('Action Blocked: No operational unit is assigned to your account.');
      return;
    }

    setCurrentStage(stage);
    setStatusMessage(`Stage advanced to ${stage.replace(/_/g, ' ')}`);

    try {
      await api.post('/dispatch/stage-transition', {
        unitId: activeUnitId,
        stage,
        note: `Paramedic driver updated stage: ${stage}`
      });
    } catch (e) {}

    if (stage === 'PATIENT_HANDOVER_COMPLETED') {
      try {
        if (assignedUnit?._id) {
          await api.patch(`/ambulances/${assignedUnit._id}/status`, { status: 'AVAILABLE' });
        }
        if (assignedIncident?._id) {
          await api.patch(`/incidents/${assignedIncident._id}/status`, {
            status: 'RESOLVED',
            note: 'Patient handed over to hospital. Ambulance now available.'
          });
        }
        setStatusMessage('Handover complete! You are now marked AVAILABLE for the next emergency.');
      } catch (e) {}
    }
  };

  const toggleGpsBroadcast = () => {
    const activeUnitId = user?.unitId || assignedUnit?._id;
    if (!activeUnitId) {
      setStatusMessage('Telemetry Blocked: No operational unit is assigned to your responder profile.');
      return;
    }

    if (isGpsStreaming) {
      clearInterval(timer);
      setIsGpsStreaming(false);
      setStatusMessage('GPS Broadcast paused.');
      return;
    }

    setIsGpsStreaming(true);
    setStatusMessage('Live GPS broadcasting to Central Admin and Citizen tracker...');

    let lat = gpsCoords[0];
    let lng = gpsCoords[1];

    const t = setInterval(async () => {
      lat += (Math.random() - 0.45) * 0.0012;
      lng += (Math.random() - 0.45) * 0.0012;
      setGpsCoords([lat, lng]);

      try {
        await api.post('/dispatch/telemetry', {
          unitId: activeUnitId,
          incidentId: assignedIncident?._id,
          latitude: lat,
          longitude: lng,
          speed: 46,
          heading: 80,
          accuracy: 4,
          isSimulatedGps: true
        });
      } catch (e) {}
    }, 2500);

    setTimer(t);
  };

  return (
    <DashboardLayout
      title="Ambulance Driver Terminal"
      subtitle="Assigned Emergency Route, Real-Time Navigation Telematics & Patient Transport Lifecycle"
    >
      <div className="space-y-6">
        {statusMessage && (
          <div className="bg-amber-950/60 border border-amber-500/50 p-3 rounded-xl text-amber-200 text-xs flex items-center justify-between shadow-lg">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping"></span>
              {statusMessage}
            </span>
            <button onClick={() => setStatusMessage('')} className="text-amber-400 hover:text-white font-bold">
              Dismiss
            </button>
          </div>
        )}

        {!loadingUnit && !user?.unitId && !assignedUnit && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 text-amber-800">
            <ShieldAlert className="w-6 h-6 text-amber-600 flex-shrink-0" />
            <div>
              <p className="font-semibold text-sm">Unit Assignment Pending</p>
              <p className="text-xs text-amber-700">You are logged in as an active ambulance responder, but your organization administrator has not yet assigned a vehicle to your account. Live telemetry broadcast and stage advances remain disabled until a unit is assigned.</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Active Emergency Card */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-100">
                <span className="text-xs font-bold uppercase text-slate-500">Active Incident Assignment</span>
                <span className="bg-red-100 text-red-700 font-bold px-2 py-0.5 rounded text-[10px]">
                  CRITICAL CODE 1
                </span>
              </div>

              {assignedIncident ? (
                <div className="space-y-2 text-xs">
                  <span className="font-mono font-bold text-indigo-700 block">{assignedIncident.referenceId}</span>
                  <h3 className="font-bold text-slate-900 text-sm">{assignedIncident.title}</h3>
                  <p className="text-slate-500">{assignedIncident.location?.address}</p>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-slate-600 space-y-1">
                    <p><strong>Reporter:</strong> {assignedIncident.reporterName} ({assignedIncident.reporterPhone})</p>
                    <p><strong>Description:</strong> {assignedIncident.description}</p>
                  </div>
                </div>
              ) : (
                <div className="text-slate-400 text-xs py-4">No active incident currently assigned.</div>
              )}
            </div>

            {/* Stage Transition Stepper */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="text-xs font-bold uppercase text-slate-700">Patient Transport Lifecycle</h4>
                <button
                  onClick={toggleGpsBroadcast}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow cursor-pointer ${
                    isGpsStreaming ? 'bg-red-600 text-white animate-pulse' : 'bg-emerald-600 text-white'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>{isGpsStreaming ? 'Pause GPS Telemetry' : 'Start GPS Broadcast'}</span>
                </button>
              </div>

              <div className="space-y-2 pt-2">
                {DRIVER_STAGES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleStageUpdate(s.id)}
                    className={`w-full p-2.5 rounded-xl text-left text-xs font-bold transition flex items-center justify-between border ${
                      currentStage === s.id
                        ? 'bg-amber-500 text-white border-amber-600 shadow-md'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{s.label}</span>
                    {currentStage === s.id && <CheckCircle2 className="w-4 h-4 text-white" />}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Real-Time Route Map */}
          <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl h-[560px] relative">
            {routeInfo && (
              <div className="absolute top-3 right-3 z-[1000] bg-slate-900/90 text-white px-3.5 py-2 rounded-xl border border-slate-700 shadow-lg text-xs font-bold flex items-center space-x-3">
                <span>🛣️ {routeInfo.distanceKm} km</span>
                <span className="text-emerald-400">⏱️ ETA: {routeInfo.durationMin} min</span>
              </div>
            )}
            <MapContainer
              key={`${gpsCoords[0].toFixed(3)}-${gpsCoords[1].toFixed(3)}`}
              center={gpsCoords}
              zoom={13}
              scrollWheelZoom={true}
              className="h-full w-full"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <Marker position={gpsCoords} icon={driverIcon}>
                <Popup>
                  <div className="text-xs">
                    <strong>My Ambulance Position</strong>
                    <p>Status: {currentStage.replace(/_/g, ' ')}</p>
                  </div>
                </Popup>
              </Marker>

              {assignedIncident?.location?.coordinates && (
                <Marker
                  position={[assignedIncident.location.coordinates[1], assignedIncident.location.coordinates[0]]}
                  icon={incidentIcon}
                >
                  <Popup>
                    <div className="text-xs">
                      <strong>Incident Destination</strong>
                      <p>{assignedIncident.location.address}</p>
                    </div>
                  </Popup>
                </Marker>
              )}

              {assignedIncident?.location?.coordinates && (
                <Polyline
                  positions={
                    routeCoords.length > 0
                      ? routeCoords
                      : [
                          gpsCoords,
                          [assignedIncident.location.coordinates[1], assignedIncident.location.coordinates[0]]
                        ]
                  }
                  color="#2563eb"
                  weight={5}
                />
              )}
            </MapContainer>
          </div>
        </div>
        {activeTab === 'history' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-800 border-b border-slate-100 pb-3">
              Completed Assignments History ({historyIncidents.length})
            </h3>
            {historyIncidents.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                No completed trips recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {historyIncidents.map((inc) => (
                  <div key={inc._id} className="py-3 flex justify-between items-center text-xs">
                    <div>
                      <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded mr-2">
                        {inc.referenceId}
                      </span>
                      <span className="font-bold text-slate-900">{inc.title}</span>
                      <p className="text-slate-500 mt-0.5">
                        📍 {inc.location?.address || 'GPS Location'} • {new Date(inc.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                      {inc.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

