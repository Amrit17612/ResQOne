import React, { useState, useEffect } from 'react';
import { DashboardLayout } from '../layout/DashboardLayout';
import api from '../../services/api';
import {
  Users,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Search,
  ChevronDown,
  ChevronUp,
  Award,
  AlertTriangle
} from 'lucide-react';

export const CitizenGovernanceView = () => {
  const [citizens, setCitizens] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCitizenId, setExpandedCitizenId] = useState(null);

  useEffect(() => {
    fetchGovernanceData();
  }, []);

  const fetchGovernanceData = async () => {
    try {
      const [usersRes, incRes] = await Promise.all([
        api.get('/operations/users'),
        api.get('/incidents')
      ]);

      if (usersRes.data.success) {
        const onlyCitizens = (usersRes.data.users || []).filter((u) => u.role === 'CITIZEN');
        setCitizens(onlyCitizens);
      }

      if (incRes.data.success) {
        setIncidents(incRes.data.incidents || []);
      }
    } catch (err) {
      console.error('Error loading citizen governance data:', err);
    } finally {
      setLoading(false);
    }
  };

  // Compute per-citizen stats
  const citizenStats = citizens.map((cit) => {
    const citPhone10 = cit.phone ? cit.phone.replace(/\D/g, '').slice(-10) : '';
    const userIncidents = incidents.filter((inc) => {
      const incPhone10 = inc.reporterPhone ? inc.reporterPhone.replace(/\D/g, '').slice(-10) : '';
      return (
        inc.reporterId === cit._id ||
        inc.reporterId?._id === cit._id ||
        (cit.email && inc.reporterEmail === cit.email) ||
        (citPhone10 && incPhone10 && citPhone10 === incPhone10)
      );
    });
    const total = userIncidents.length;
    const verifiedOrResolved = userIncidents.filter((i) =>
      ['VERIFIED', 'ASSIGNED', 'DISPATCHED', 'TEAM_ON_THE_WAY', 'ON_SCENE', 'ASSISTANCE_IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(
        i.status
      )
    ).length;
    const rejected = userIncidents.filter((i) => i.status === 'REJECTED').length;
    const pending = total - verifiedOrResolved - rejected;

    // Accuracy % = Verified/Resolved out of decided (non-pending) reports, or 100% if no decided reports yet
    const decided = verifiedOrResolved + rejected;
    const accuracy = decided > 0 ? Math.round((verifiedOrResolved / decided) * 100) : 100;

    return {
      ...cit,
      reports: userIncidents,
      total,
      verifiedOrResolved,
      rejected,
      pending,
      accuracy
    };
  });

  const filteredCitizens = citizenStats.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q)
    );
  });

  const totalReports = citizenStats.reduce((sum, c) => sum + c.total, 0);
  const totalRejected = citizenStats.reduce((sum, c) => sum + c.rejected, 0);
  const avgAccuracy =
    citizenStats.length > 0
      ? Math.round(citizenStats.reduce((sum, c) => sum + c.accuracy, 0) / citizenStats.length)
      : 100;

  return (
    <DashboardLayout
      title="Citizen Governance & Credibility Directory"
      subtitle="Registered Citizen Accounts, Incident Reporting History & AI/Admin Accuracy Analytics"
    >
      <div className="space-y-6">
        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                Registered Citizens
              </span>
              <div className="text-2xl font-black text-slate-900">{citizens.length}</div>
            </div>
            <Users className="w-7 h-7 text-resq-blue" />
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                Total Citizen Reports
              </span>
              <div className="text-2xl font-black text-slate-900">{totalReports}</div>
            </div>
            <AlertTriangle className="w-7 h-7 text-amber-500" />
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                Avg. Reporting Accuracy
              </span>
              <div className="text-2xl font-black text-emerald-600">{avgAccuracy}%</div>
            </div>
            <Award className="w-7 h-7 text-emerald-600" />
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                Rejected / Fake Reports
              </span>
              <div className="text-2xl font-black text-red-600">{totalRejected}</div>
            </div>
            <XCircle className="w-7 h-7 text-red-500" />
          </div>
        </div>

        {/* Search & Directory */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-5 h-5 text-resq-blue" />
              <h2 className="text-base font-bold text-slate-800">
                Registered Citizens & Reporting History ({filteredCitizens.length})
              </h2>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name, email, or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-resq-blue outline-none"
              />
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center text-xs text-slate-400">
              Loading citizen directory & reporting analytics...
            </div>
          ) : filteredCitizens.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              No registered citizens found matching your search.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredCitizens.map((cit) => {
                const isExpanded = expandedCitizenId === cit._id;
                const accuracyColor =
                  cit.accuracy >= 80
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : cit.accuracy >= 50
                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                    : 'bg-red-100 text-red-800 border-red-200';

                return (
                  <div key={cit._id} className="p-5 hover:bg-slate-50/60 transition">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-sm text-slate-900">{cit.name}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {cit.status || 'ACTIVE'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                          <span>📧 {cit.email}</span>
                          <span>📞 {cit.phone || 'N/A'}</span>
                          <span>
                            🗓️ Joined: {new Date(cit.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-center px-3 py-1.5 bg-slate-100 rounded-xl border border-slate-200">
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">
                            Reports
                          </span>
                          <span className="text-xs font-black text-slate-800">{cit.total}</span>
                        </div>

                        <div className="text-center px-3 py-1.5 bg-emerald-50 rounded-xl border border-emerald-200">
                          <span className="block text-[10px] font-bold text-emerald-600 uppercase">
                            Verified
                          </span>
                          <span className="text-xs font-black text-emerald-800">
                            {cit.verifiedOrResolved}
                          </span>
                        </div>

                        <div className="text-center px-3 py-1.5 bg-red-50 rounded-xl border border-red-200">
                          <span className="block text-[10px] font-bold text-red-600 uppercase">
                            Rejected
                          </span>
                          <span className="text-xs font-black text-red-800">{cit.rejected}</span>
                        </div>

                        <div className={`px-3 py-1.5 rounded-xl border text-center ${accuracyColor}`}>
                          <span className="block text-[10px] font-bold uppercase">Accuracy</span>
                          <span className="text-xs font-black">{cit.accuracy}%</span>
                        </div>

                        <button
                          onClick={() =>
                            setExpandedCitizenId(isExpanded ? null : cit._id)
                          }
                          className="inline-flex items-center space-x-1 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 transition"
                        >
                          <span>History ({cit.total})</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Expandable Incident History */}
                    {isExpanded && (
                      <div className="mt-4 pt-4 border-t border-slate-200">
                        {cit.reports.length === 0 ? (
                          <p className="text-xs text-slate-400 italic">
                            This citizen has not submitted any emergency reports yet.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {cit.reports.map((rep) => (
                              <div
                                key={rep._id}
                                className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center space-x-2">
                                    <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                                      {rep.referenceId}
                                    </span>
                                    <span className="font-bold text-slate-900">{rep.title}</span>
                                    <span className="text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                                      {rep.category}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500">
                                    {new Date(rep.createdAt).toLocaleString()} • Priority:{' '}
                                    <strong>{rep.priority}</strong>
                                  </p>
                                </div>

                                <span
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold self-start sm:self-center ${
                                    rep.status === 'REJECTED'
                                      ? 'bg-red-100 text-red-800'
                                      : rep.status === 'PENDING_VERIFICATION'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {rep.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
};
