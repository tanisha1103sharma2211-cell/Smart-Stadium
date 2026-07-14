import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { 
  Shield, Users, Bell, MapPin, Compass, Tv, Ticket, Calendar, AlertTriangle, CheckCircle, 
  ArrowRight, LogOut, Check, ChevronRight, Activity, Plus, RefreshCw, Smartphone, Navigation
} from 'lucide-react';

const API_BASE = 'http://localhost:3001/api';
const SOCKET_URL = 'http://localhost:3001';

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [role, setRole] = useState(localStorage.getItem('role') || '');
  const [view, setView] = useState('login'); // login, roleChoice, admin, fan, organizer
  
  // Login states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [authError, setAuthError] = useState('');

  // App data states
  const [stadium, setStadium] = useState({
    stadiumId: 'stadium_1',
    name: 'Metropolis Arena',
    location: 'Downtown Metro',
    totalCapacity: 50000,
    zones: []
  });
  const [alerts, setAlerts] = useState([]);
  const [matches, setMatches] = useState([]);
  const [selectedGate, setSelectedGate] = useState(null);
  const [cctvFeeds, setCctvFeeds] = useState({ feed_A: [], feed_B: [] });
  const [cctvActiveFeed, setCctvActiveFeed] = useState('feed_A');

  // Fan Seat Finder & ticket states
  const [fanTicket, setFanTicket] = useState(null);
  const [seatSection, setSeatSection] = useState('102');
  const [navigationRoute, setNavigationRoute] = useState(null);
  const [queueTimes, setQueueTimes] = useState({
    concessions: 15,
    restrooms: 8,
    gateC: 18
  });

  // Organizer Match addition states
  const [matchTeamA, setMatchTeamA] = useState('');
  const [matchTeamB, setMatchTeamB] = useState('');
  const [matchDate, setMatchDate] = useState('');
  const [matchAudience, setMatchAudience] = useState(45000);

  // References for Canvas CCTV rendering
  const canvasRef = useRef(null);
  const socketRef = useRef(null);

  // Sync token and role to local storage
  useEffect(() => {
    if (token) {
      localStorage.setItem('token', token);
      localStorage.setItem('role', role);
    } else {
      localStorage.removeItem('token');
      localStorage.removeItem('role');
    }
  }, [token, role]);

  // Handle Socket.io and initial HTTP fetches
  useEffect(() => {
    if (token) {
      // 1. Initial REST Fetches
      fetchStadiumData();
      fetchAlerts();
      fetchMatches();
      if (role === 'fan') {
        fetchFanTicket();
      }

      // 2. Establish Socket Connection
      socketRef.current = io(SOCKET_URL);
      
      socketRef.current.on('connect', () => {
        console.log('⚡ Socket connected to backend.');
      });

      socketRef.current.on('stadium-update', (data) => {
        if (data) setStadium(data);
      });

      socketRef.current.on('live-cctv-analysis', (data) => {
        if (data) setCctvFeeds(data);
      });

      socketRef.current.on('new-alert', (data) => {
        setAlerts((prev) => [data, ...prev]);
      });

      socketRef.current.on('alert-resolved', (alertId) => {
        setAlerts((prev) => 
          prev.map((a) => (a.alertId === alertId ? { ...a, status: 'resolved' } : a))
        );
      });

      socketRef.current.on('new-match', (data) => {
        setMatches((prev) => [...prev, data]);
      });

      return () => {
        if (socketRef.current) socketRef.current.disconnect();
      };
    }
  }, [token, role]);

  // Render bounding boxes on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Mock CCTV Camera Feed Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid lines for surveillance look
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i < canvas.width; i += 40) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, canvas.height);
      ctx.stroke();
    }
    for (let j = 0; j < canvas.height; j += 40) {
      ctx.beginPath();
      ctx.moveTo(0, j);
      ctx.lineTo(canvas.width, j);
      ctx.stroke();
    }

    // Draw active feed bounding boxes
    const currentFeed = cctvFeeds[cctvActiveFeed] || [];
    currentFeed.forEach((obj) => {
      const [x, y, w, h] = obj.box;

      // Box border
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);

      // Label background
      ctx.fillStyle = '#10b981';
      ctx.fillRect(x, y - 18, 70, 18);

      // Label text
      ctx.fillStyle = '#000000';
      ctx.font = 'bold 10px Courier New';
      ctx.fillText(`Person: ${Math.round(obj.confidence * 100)}%`, x + 4, y - 5);
    });

    // Scanner Overlay line
    const scannerY = (Date.now() / 15) % canvas.height;
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.5)';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, scannerY);
    ctx.lineTo(canvas.width, scannerY);
    ctx.stroke();

    // Camera stats watermarks
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '12px Courier New';
    ctx.fillText(`LIVE_CCTV_CAM_${cctvActiveFeed === 'feed_A' ? '01' : '02'} - GATE VIEW`, 15, 25);
    ctx.fillText(`COUNT: ${currentFeed.length}`, 15, 45);
    ctx.fillText(new Date().toISOString(), canvas.width - 210, 25);

  }, [cctvFeeds, cctvActiveFeed, view]);

  // REST API Actions
  const fetchStadiumData = async () => {
    try {
      const res = await fetch(`${API_BASE}/stadium`);
      const data = await res.json();
      setStadium(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAlerts = async () => {
    try {
      const res = await fetch(`${API_BASE}/alerts`);
      const data = await res.json();
      setAlerts(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchMatches = async () => {
    try {
      const res = await fetch(`${API_BASE}/matches`);
      const data = await res.json();
      setMatches(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchFanTicket = async () => {
    try {
      const res = await fetch(`${API_BASE}/tickets/mock_fan_id`);
      const data = await res.json();
      if (data && data.length > 0) {
        setFanTicket(data[0]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Auth Operations
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    const endpoint = isRegistering ? '/auth/register' : '/auth/login';
    const payload = isRegistering 
      ? { name, email, password, role: 'fan' } 
      : { email, password };

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.error) {
        setAuthError(data.error);
        return;
      }
      setToken(data.token);
      setRole(data.user.role);
      setUser(data.user);
      setView('roleChoice');
    } catch (err) {
      setAuthError('Server is currently offline or unreachable.');
    }
  };

  const handleDemoLogin = (selectedRole) => {
    const defaultCredentials = {
      admin: { email: 'admin@stadiumos.ai', password: 'admin123' },
      fan: { email: 'fan@stadiumos.ai', password: 'fan123' },
      organizer: { email: 'organizer@stadiumos.ai', password: 'org123' }
    };
    const creds = defaultCredentials[selectedRole];
    
    fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds)
    })
    .then((res) => res.json())
    .then((data) => {
      if (data.error) {
        setAuthError(data.error);
        return;
      }
      setToken(data.token);
      setRole(selectedRole);
      setUser(data.user);
      setView(selectedRole);
    })
    .catch(() => {
      // Local fallback if server fails
      setToken('demo_token');
      setRole(selectedRole);
      setUser({ name: `Demo ${selectedRole}`, email: `${selectedRole}@stadiumos.ai`, role: selectedRole });
      setView(selectedRole);
    });
  };

  const handleLogout = () => {
    setToken('');
    setRole('');
    setUser(null);
    setView('login');
    localStorage.clear();
  };

  const handleResolveAlert = async (alertId) => {
    try {
      const res = await fetch(`${API_BASE}/alerts/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId })
      });
      const data = await res.json();
      if (data.success) {
        setAlerts((prev) => 
          prev.map((a) => (a.alertId === alertId ? { ...a, status: 'resolved' } : a))
        );
        fetchStadiumData(); // Refresh occupancy densities
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSimulateOvercrowd = async () => {
    try {
      await fetch(`${API_BASE}/alerts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'crowd',
          message: 'AI WARNING: Gate D is experiencing heavy congestion (98.5% capacity). Immediate rerouting to Gate E & F recommended.',
          location: 'Gate D',
          severity: 'high'
        })
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddMatch = async (e) => {
    e.preventDefault();
    if (!matchTeamA || !matchTeamB || !matchDate) return;
    try {
      const res = await fetch(`${API_BASE}/matches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamA: matchTeamA,
          teamB: matchTeamB,
          date: matchDate,
          venue: 'Metropolis Arena',
          expectedAudience: matchAudience
        })
      });
      if (res.ok) {
        setMatchTeamA('');
        setMatchTeamB('');
        setMatchDate('');
        fetchMatches();
        alert('Match Scheduled successfully!');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleFindSeat = () => {
    // Generate route mapping based on input seat section
    const sec = parseInt(seatSection);
    if (!sec || isNaN(sec)) return;
    let gate = 'Gate C';
    let path = 'Gate C ➔ Ingress Corridor ➔ Stand Sector 100 ➔ Seat Row G';
    if (sec >= 200 && sec < 300) {
      gate = 'Gate D';
      path = 'Gate D ➔ Escalator 2 ➔ Level 2 Deck ➔ Seat Row L';
    } else if (sec >= 300) {
      gate = 'Gate E';
      path = 'Gate E ➔ Upper Lift B ➔ Top Tier Corridor ➔ Seat Row AA';
    }
    setNavigationRoute({ gate, path });
  };

  // Helper colors
  const getSeverityColor = (sev) => {
    if (sev === 'high') return 'text-neonRose border-neonRose bg-red-950/40';
    if (sev === 'medium') return 'text-neonAmber border-neonAmber bg-amber-950/30';
    return 'text-neonCyan border-neonCyan bg-cyan-950/20';
  };

  const getStatusIndicator = (status) => {
    if (status === 'critical') return 'bg-neonRose text-black';
    if (status === 'warning') return 'bg-neonAmber text-black';
    return 'bg-neonEmerald text-black';
  };

  return (
    <div className="min-h-screen bg-darkBg text-gray-100 flex flex-col font-sans">
      
      {/* Top Navbar */}
      <header className="border-b border-gray-800 bg-slate-950/80 backdrop-blur px-6 py-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-cyan-500/20">
            <Shield className="w-5 h-5 text-darkBg stroke-[2.5]" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-emerald-400">
              StadiumOS <span className="text-white font-medium text-sm px-1.5 py-0.5 rounded bg-gray-800 ml-1">AI</span>
            </h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">Smart Stadium Command Center</p>
          </div>
        </div>

        {token && (
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-800">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 pulse-glow"></div>
              <span className="text-xs text-gray-400 capitalize">Role: <strong className="text-white">{role}</strong></span>
            </div>
            
            <button 
              onClick={() => setView('roleChoice')} 
              className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold transition"
            >
              Switch Flow
            </button>

            <button 
              onClick={handleLogout} 
              className="flex items-center space-x-1.5 text-xs text-gray-400 hover:text-white px-2.5 py-1.5 rounded-lg border border-gray-800 hover:border-gray-700 transition bg-slate-900"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log out</span>
            </button>
          </div>
        )}
      </header>

      {/* Main Workspace */}
      <main className="flex-1 flex flex-col p-6">
        
        {/* VIEW: LOGIN/REGISTER */}
        {view === 'login' && (
          <div className="flex-1 flex items-center justify-center">
            <div className="w-full max-w-md glass-panel p-8 rounded-2xl shadow-glass flex flex-col">
              <div className="text-center mb-8">
                <h2 className="text-2xl font-bold">Welcome to StadiumOS AI</h2>
                <p className="text-gray-400 text-sm mt-1">AI-driven crowd operations and event control</p>
              </div>

              {authError && (
                <div className="mb-6 p-4 rounded-xl border border-red-500/30 bg-red-950/20 text-red-400 text-xs flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={handleAuth} className="space-y-4">
                {isRegistering && (
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Full Name</label>
                    <input 
                      type="text" 
                      value={name} 
                      onChange={(e) => setName(e.target.value)} 
                      placeholder="Admin User / Fan"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-800 bg-slate-950 text-white text-sm focus:outline-none focus:border-cyan-500 transition" 
                      required 
                    />
                  </div>
                )}
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Email address</label>
                  <input 
                    type="email" 
                    value={email} 
                    onChange={(e) => setEmail(e.target.value)} 
                    placeholder="user@stadiumos.ai" 
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-800 bg-slate-950 text-white text-sm focus:outline-none focus:border-cyan-500 transition" 
                    required 
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Password</label>
                  <input 
                    type="password" 
                    value={password} 
                    onChange={(e) => setPassword(e.target.value)} 
                    placeholder="••••••••" 
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-800 bg-slate-950 text-white text-sm focus:outline-none focus:border-cyan-500 transition" 
                    required 
                  />
                </div>

                <button 
                  type="submit" 
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-darkBg font-bold transition flex items-center justify-center space-x-1.5 shadow-lg shadow-cyan-500/10"
                >
                  <span>{isRegistering ? 'Create Account' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="relative flex py-5 items-center">
                <div className="flex-grow border-t border-gray-800"></div>
                <span className="flex-shrink mx-4 text-gray-500 text-xs font-semibold uppercase tracking-wider">Demo Access</span>
                <div className="flex-grow border-t border-gray-800"></div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button 
                  onClick={() => handleDemoLogin('admin')}
                  className="py-2.5 px-1 rounded-xl border border-gray-800 bg-slate-900/60 hover:bg-slate-900 hover:border-cyan-500/50 text-xs font-bold text-cyan-400 transition"
                >
                  Admin Flow
                </button>
                <button 
                  onClick={() => handleDemoLogin('fan')}
                  className="py-2.5 px-1 rounded-xl border border-gray-800 bg-slate-900/60 hover:bg-slate-900 hover:border-emerald-400/50 text-xs font-bold text-emerald-400 transition"
                >
                  Fan Flow
                </button>
                <button 
                  onClick={() => handleDemoLogin('organizer')}
                  className="py-2.5 px-1 rounded-xl border border-gray-800 bg-slate-900/60 hover:bg-slate-900 hover:border-amber-500/50 text-xs font-bold text-amber-500 transition"
                >
                  Organizer
                </button>
              </div>

              <div className="text-center mt-6">
                <button 
                  onClick={() => setIsRegistering(!isRegistering)} 
                  className="text-xs text-gray-400 hover:text-white transition"
                >
                  {isRegistering ? 'Already have an account? Sign in' : "Don't have an account? Register"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: ROLE CHOICE SCREEN */}
        {view === 'roleChoice' && (
          <div className="flex-grow flex flex-col items-center justify-center max-w-2xl mx-auto w-full">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold tracking-tight">Select Operating Pipeline</h2>
              <p className="text-gray-400 mt-2">Pick a mock dashboard simulation flow based on the targeting user roles</p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full">
              <div 
                onClick={() => setView('admin')}
                className="glass-panel glass-panel-hover p-6 rounded-2xl shadow-glass flex flex-col justify-between cursor-pointer group"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition">
                    <Activity className="w-6 h-6 text-cyan-400" />
                  </div>
                  <h3 className="text-lg font-bold">Admin Panel</h3>
                  <p className="text-xs text-gray-400 mt-2 leading-relaxed">
                    Access Live Stadium Maps, simulated CCTV AI Object detection overlay grids, emergency warning generation, and recommendation actions.
                  </p>
                </div>
                <div className="mt-8 flex items-center text-xs text-cyan-400 font-semibold group-hover:translate-x-1.5 transition duration-300">
                  <span>Enter Command Center</span>
                  <ChevronRight className="w-4 h-4 ml-1" />
                </div>
              </div>

              <div 
                onClick={() => setView('fan')}
                className="glass-panel glass-panel-hover p-6 rounded-2xl shadow-glass flex flex-col justify-between cursor-pointer group"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition">
                    <Ticket className="w-6 h-6 text-emerald-400" />
                  </div>
                  <h3 className="text-lg font-bold">Fan Mobile Application</h3>
                  <p className="text-xs text-gray-400 mt-2 leading-relaxed">
                    Interact with Digital QR tickets, search matching seats with visual navigation routing, check wait queue delays, and receive push notifications.
                  </p>
                </div>
                <div className="mt-8 flex items-center text-xs text-emerald-400 font-semibold group-hover:translate-x-1.5 transition duration-300">
                  <span>Open Smartphone App</span>
                  <ChevronRight className="w-4 h-4 ml-1" />
                </div>
              </div>

              <div 
                onClick={() => setView('organizer')}
                className="glass-panel glass-panel-hover p-6 rounded-2xl shadow-glass flex flex-col justify-between cursor-pointer group"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition">
                    <Calendar className="w-6 h-6 text-amber-400" />
                  </div>
                  <h3 className="text-lg font-bold">Tournament Hub</h3>
                  <p className="text-xs text-gray-400 mt-2 leading-relaxed">
                    Manage teams, create future matches schedules, configure venue, and monitor projected attendance distributions.
                  </p>
                </div>
                <div className="mt-8 flex items-center text-xs text-amber-400 font-semibold group-hover:translate-x-1.5 transition duration-300">
                  <span>Manage Tournaments</span>
                  <ChevronRight className="w-4 h-4 ml-1" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: ADMIN FLOW */}
        {view === 'admin' && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* COLUMN 1: LIVE MAP & METRICS */}
            <div className="lg:col-span-2 space-y-6 flex flex-col">
              
              {/* TOP METRICS STRIP */}
              <div className="grid grid-cols-4 gap-4">
                <div className="glass-panel p-4 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Total Attendees</span>
                    <h3 className="text-lg font-bold mt-0.5">
                      {stadium.zones.reduce((acc, z) => acc + z.currentCrowd, 0).toLocaleString()}
                    </h3>
                  </div>
                  <Users className="w-5 h-5 text-cyan-400 opacity-80" />
                </div>
                <div className="glass-panel p-4 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Active Incidents</span>
                    <h3 className={`text-lg font-bold mt-0.5 ${alerts.filter(a => a.status === 'active').length > 0 ? 'text-neonRose' : 'text-neonEmerald'}`}>
                      {alerts.filter(a => a.status === 'active').length}
                    </h3>
                  </div>
                  <Bell className="w-5 h-5 text-neonRose opacity-80" />
                </div>
                <div className="glass-panel p-4 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Average Ingress Rate</span>
                    <h3 className="text-lg font-bold mt-0.5">420/min</h3>
                  </div>
                  <Activity className="w-5 h-5 text-neonEmerald opacity-80" />
                </div>
                <div className="glass-panel p-4 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">AI Scan Status</span>
                    <h3 className="text-lg font-bold mt-0.5 text-neonEmerald">Healthy</h3>
                  </div>
                  <Shield className="w-5 h-5 text-neonEmerald opacity-80" />
                </div>
              </div>

              {/* MAP & HEATMAP PANEL */}
              <div className="glass-panel p-6 rounded-xl flex-1 flex flex-col justify-between">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="font-bold">Live Stadium Density</h3>
                    <p className="text-xs text-gray-400">Click a sector zone to examine AI object logs</p>
                  </div>
                  
                  <div className="flex space-x-2">
                    <button 
                      onClick={handleSimulateOvercrowd}
                      className="px-3 py-1.5 rounded-lg bg-red-950/40 border border-red-500/40 hover:bg-red-900/40 text-xs text-neonRose font-semibold transition"
                    >
                      ⚠️ Simulate Gate overcrowding
                    </button>
                  </div>
                </div>

                {/* SVG Stadium Map Layout */}
                <div className="flex-1 flex items-center justify-center py-4 relative min-h-[300px]">
                  <svg className="w-full max-w-[420px] aspect-square transform" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="45" fill="none" stroke="#1e293b" strokeWidth="1" />
                    <circle cx="50" cy="50" r="35" fill="none" stroke="#334155" strokeWidth="1" strokeDasharray="2,2" />
                    
                    {/* Ring Arena Stand Areas */}
                    <circle cx="50" cy="50" r="25" fill="rgba(15,23,42,0.6)" stroke="#475569" strokeWidth="2" />
                    
                    {/* Concentric Stadium Zones (Gates/Sectors A-F) */}
                    {stadium.zones.map((zone, idx) => {
                      const angleStep = 360 / stadium.zones.length;
                      const angle = angleStep * idx - 90;
                      const rad = (angle * Math.PI) / 180;
                      const rx = 50 + 34 * Math.cos(rad);
                      const ry = 50 + 34 * Math.sin(rad);

                      // Determine color base on status
                      let color = '#10b981'; // safe
                      if (zone.status === 'critical') color = '#ef4444'; // critical
                      if (zone.status === 'warning') color = '#f59e0b'; // warning

                      const isSelected = selectedGate === zone.zoneName;

                      return (
                        <g key={zone.zoneName} onClick={() => setSelectedGate(zone.zoneName)} className="cursor-pointer">
                          {/* Zone circle sector point */}
                          <circle 
                            cx={rx} 
                            cy={ry} 
                            r={isSelected ? '5' : '4'} 
                            fill={color} 
                            className={`transition hover:scale-125 hover:fill-cyan-400 ${zone.status === 'critical' ? 'pulse-red-glow' : ''} ${zone.status === 'warning' ? 'pulse-yellow-glow' : ''}`}
                            style={{ filter: isSelected ? 'drop-shadow(0 0 8px #00f0ff)' : 'none' }}
                          />
                          {/* Label inside circle area */}
                          <text 
                            x={50 + 42 * Math.cos(rad)} 
                            y={50 + 42 * Math.sin(rad)} 
                            fill="#94a3b8" 
                            fontSize="2.5" 
                            textAnchor="middle" 
                            alignmentBaseline="middle"
                            className="font-bold tracking-tight uppercase"
                          >
                            {zone.zoneName.split(' ')[1]}
                          </text>
                        </g>
                      );
                    })}

                    {/* Arena Pitch */}
                    <rect x="42" y="38" width="16" height="24" rx="1.5" fill="#047857" stroke="#10b981" strokeWidth="0.8" />
                    <circle cx="50" cy="50" r="4" fill="none" stroke="#fff" strokeWidth="0.5" />
                    <line x1="42" y1="50" x2="58" y2="50" stroke="#fff" strokeWidth="0.5" />
                  </svg>

                  {/* Absolute Gate Overlay Detail */}
                  {selectedGate && (
                    <div className="absolute bottom-2 left-2 right-2 glass-panel p-4 rounded-xl border border-cyan-500/20 flex justify-between items-center">
                      <div>
                        <h4 className="text-xs text-cyan-400 font-bold uppercase tracking-wider">Gate Insights</h4>
                        <p className="text-sm font-bold text-white mt-1">
                          {selectedGate}: <span className="text-gray-300">{stadium.zones.find(z => z.zoneName === selectedGate)?.currentCrowd}</span> / {stadium.zones.find(z => z.zoneName === selectedGate)?.capacity} (
                          {Math.round((stadium.zones.find(z => z.zoneName === selectedGate)?.currentCrowd / stadium.zones.find(z => z.zoneName === selectedGate)?.capacity) * 100)}% cap)
                        </p>
                      </div>
                      <div className="flex space-x-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${getStatusIndicator(stadium.zones.find(z => z.zoneName === selectedGate)?.status)}`}>
                          {stadium.zones.find(z => z.zoneName === selectedGate)?.status}
                        </span>
                        <button 
                          onClick={() => setSelectedGate(null)} 
                          className="text-[10px] text-gray-500 hover:text-white transition"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* COLUMN 2: CCTV FEED & ALERTS */}
            <div className="space-y-6 flex flex-col">
              
              {/* AI CCTV ANALYTICS FEED */}
              <div className="glass-panel p-6 rounded-xl flex flex-col">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-bold flex items-center space-x-2">
                    <Tv className="w-4 h-4 text-cyan-400" />
                    <span>AI OpenCV YOLO Feed</span>
                  </h3>
                  <div className="flex border border-gray-800 rounded bg-slate-950 overflow-hidden text-[10px] font-bold">
                    <button 
                      onClick={() => setCctvActiveFeed('feed_A')} 
                      className={`px-2 py-1 ${cctvActiveFeed === 'feed_A' ? 'bg-cyan-500 text-black' : 'text-gray-400'}`}
                    >
                      Cam 01
                    </button>
                    <button 
                      onClick={() => setCctvActiveFeed('feed_B')} 
                      className={`px-2 py-1 ${cctvActiveFeed === 'feed_B' ? 'bg-cyan-500 text-black' : 'text-gray-400'}`}
                    >
                      Cam 02
                    </button>
                  </div>
                </div>
                
                {/* Canvas wrapper */}
                <div className="relative rounded-lg overflow-hidden border border-gray-800">
                  <canvas 
                    ref={canvasRef} 
                    width={640} 
                    height={480} 
                    className="w-full aspect-[4/3] bg-slate-950 block"
                  />
                  <div className="cctv-scanline"></div>
                </div>

                <div className="mt-4 p-3 rounded-lg bg-slate-900/60 border border-gray-800 text-[11px] text-gray-400 flex items-start space-x-2">
                  <Shield className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <span>AI module calculates densities in real-time. Objects classified as <strong>person</strong> with high confidence trigger occupancy count updates.</span>
                </div>
              </div>

              {/* LIVE ALERTS AND ADVISORIES */}
              <div className="glass-panel p-6 rounded-xl flex-1 flex flex-col min-h-[300px]">
                <h3 className="font-bold mb-4 flex items-center space-x-2">
                  <Bell className="w-4 h-4 text-neonRose" />
                  <span>AI Real-time Alerts</span>
                </h3>

                <div className="flex-grow overflow-y-auto space-y-3 max-h-[300px] pr-2">
                  {alerts.map((alert) => (
                    <div 
                      key={alert.alertId} 
                      className={`p-4 rounded-xl border flex flex-col justify-between ${getSeverityColor(alert.severity)}`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-1.5">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span className="text-xs uppercase font-bold tracking-wider">{alert.type} Incident</span>
                        </div>
                        <span className="text-[10px] opacity-75">{new Date(alert.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <p className="text-xs text-gray-200 mt-2 font-medium leading-relaxed">{alert.message}</p>
                      
                      {alert.status === 'active' ? (
                        <button 
                          onClick={() => handleResolveAlert(alert.alertId)}
                          className="mt-4 w-full py-1.5 rounded-lg bg-white text-black hover:bg-cyan-400 transition text-[10px] font-bold uppercase tracking-wider flex items-center justify-center space-x-1"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                          <span>Approve recommendation (Reroute)</span>
                        </button>
                      ) : (
                        <div className="mt-3 flex items-center space-x-1 text-neonEmerald text-[10px] font-bold uppercase">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Rerouted / Resolved</span>
                        </div>
                      )}
                    </div>
                  ))}

                  {alerts.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center text-center text-gray-500 py-10">
                      <CheckCircle className="w-8 h-8 text-neonEmerald mb-2 opacity-50" />
                      <p className="text-xs">No active alerts. Operational levels stable.</p>
                    </div>
                  )}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* VIEW: FAN FLOW (SIMULATED MOBILE FRAME) */}
        {view === 'fan' && (
          <div className="flex-grow flex items-center justify-center py-6">
            
            {/* Phone shell container */}
            <div className="w-[360px] h-[720px] rounded-[48px] border-[10px] border-slate-800 bg-darkBg flex flex-col overflow-hidden shadow-2xl relative ring-1 ring-slate-700/50">
              
              {/* Notch */}
              <div className="absolute top-0 left-1/2 transform -translate-x-1/2 w-40 h-6 bg-slate-800 rounded-b-2xl z-40 flex items-center justify-center">
                <div className="w-16 h-1 bg-black rounded-full mb-1"></div>
              </div>

              {/* Status bar */}
              <div className="h-10 pt-6 px-6 bg-slate-950 flex items-center justify-between text-[11px] font-bold text-gray-300 z-30 select-none">
                <span>9:41</span>
                <div className="flex items-center space-x-1">
                  <span className="text-[9px]">5G</span>
                  <div className="w-5 h-2.5 border border-white/50 rounded-sm p-0.5 flex items-center">
                    <div className="w-3 h-full bg-white rounded-xs"></div>
                  </div>
                </div>
              </div>

              {/* Mobile app scrollable viewport */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-950 flex flex-col relative pb-10">
                
                {/* Simulated Real-Time Push Alerts Banner */}
                {alerts.filter(a => a.status === 'active').map((alert) => (
                  <div key={alert.alertId} className="p-3 rounded-xl border border-red-500 bg-red-950/70 text-red-200 text-xs shadow-alert pulse-red-glow flex items-start space-x-2 shrink-0">
                    <AlertTriangle className="w-4 h-4 text-neonRose shrink-0 mt-0.5" />
                    <div>
                      <strong className="font-bold block">SAFETY UPDATE:</strong>
                      <span className="leading-snug">{alert.message}</span>
                    </div>
                  </div>
                ))}

                {/* Digital Ticket QR Card */}
                {fanTicket ? (
                  <div className="rounded-2xl bg-gradient-to-tr from-cyan-500/20 to-emerald-500/20 border border-white/10 p-5 flex flex-col relative overflow-hidden shrink-0">
                    <div className="absolute -right-8 -top-8 w-24 h-24 rounded-full bg-cyan-400/10 blur-xl"></div>
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <span className="text-[10px] text-cyan-400 uppercase tracking-widest font-bold">DIGITAL TICKET</span>
                        <h4 className="font-bold text-white mt-0.5">Strikers FC vs United Giants</h4>
                      </div>
                      <Ticket className="w-5 h-5 text-emerald-400" />
                    </div>

                    <div className="flex justify-between items-center my-4 border-t border-b border-white/10 py-3">
                      <div>
                        <span className="text-[9px] text-gray-500 uppercase block">Seat</span>
                        <strong className="text-white text-xs">{fanTicket.seatNumber}</strong>
                      </div>
                      <div>
                        <span className="text-[9px] text-gray-500 uppercase block">Zone Access</span>
                        <strong className="text-white text-xs">{fanTicket.zone}</strong>
                      </div>
                    </div>

                    {/* QR Code Graphic */}
                    <div className="flex flex-col items-center py-2">
                      <div className="p-3 bg-white rounded-xl mb-2">
                        <svg className="w-24 h-24 text-black" viewBox="0 0 100 100">
                          {/* QR Code grid simulation */}
                          <rect x="0" y="0" width="30" height="30" fill="currentColor" />
                          <rect x="6" y="6" width="18" height="18" fill="#fff" />
                          <rect x="70" y="0" width="30" height="30" fill="currentColor" />
                          <rect x="76" y="6" width="18" height="18" fill="#fff" />
                          <rect x="0" y="70" width="30" height="30" fill="currentColor" />
                          <rect x="6" y="76" width="18" height="18" fill="#fff" />
                          <rect x="35" y="35" width="30" height="30" fill="currentColor" />
                          <rect x="15" y="45" width="10" height="15" fill="currentColor" />
                          <rect x="80" y="45" width="15" height="15" fill="currentColor" />
                          <rect x="45" y="80" width="15" height="10" fill="currentColor" />
                        </svg>
                      </div>
                      <span className="text-[9px] text-gray-500 font-mono tracking-wider">{fanTicket.qrCode}</span>
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl border border-gray-800 bg-slate-900/60 text-center text-xs text-gray-500">
                    Loading ticket parameters...
                  </div>
                )}

                {/* Seat Finder & Routing navigation */}
                <div className="rounded-2xl border border-gray-800 bg-slate-900/60 p-4 shrink-0 flex flex-col">
                  <h4 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center space-x-1.5 text-cyan-400">
                    <Compass className="w-4 h-4" />
                    <span>Stadium Wayfinder</span>
                  </h4>
                  
                  <div className="flex space-x-2 mb-3">
                    <input 
                      type="text" 
                      value={seatSection} 
                      onChange={(e) => setSeatSection(e.target.value)} 
                      placeholder="Enter Section (e.g. 102, 204)" 
                      className="flex-1 px-3 py-1.5 border border-gray-800 bg-slate-950 text-xs text-white rounded-lg focus:outline-none focus:border-cyan-500"
                    />
                    <button 
                      onClick={handleFindSeat}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500 text-black hover:bg-cyan-400 transition text-xs font-bold"
                    >
                      Find
                    </button>
                  </div>

                  {navigationRoute ? (
                    <div className="p-3 rounded-lg border border-cyan-500/20 bg-cyan-950/10 text-[11px] space-y-2">
                      <div className="flex justify-between items-center font-bold">
                        <span className="text-cyan-400">Use entrance:</span>
                        <span className="text-white bg-cyan-950/50 px-2 py-0.5 rounded border border-cyan-500/20">{navigationRoute.gate}</span>
                      </div>
                      <p className="text-gray-300 leading-normal flex items-start space-x-1">
                        <Navigation className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5 transform rotate-45" />
                        <span>{navigationRoute.path}</span>
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px] text-gray-500">Enter a section code to calculate the shortest visual path avoiding high congestion gates.</span>
                  )}
                </div>

                {/* Real-time Wait Queues */}
                <div className="rounded-2xl border border-gray-800 bg-slate-900/60 p-4 shrink-0">
                  <h4 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center space-x-1.5 text-emerald-400">
                    <Activity className="w-4 h-4" />
                    <span>Live Queue Times</span>
                  </h4>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center border-b border-gray-900 pb-2">
                      <span className="text-xs text-gray-400">Food Stalls / Concessions</span>
                      <strong className="text-xs text-white">{queueTimes.concessions} mins</strong>
                    </div>
                    <div className="flex justify-between items-center border-b border-gray-900 pb-2">
                      <span className="text-xs text-gray-400">Restrooms</span>
                      <strong className="text-xs text-white">{queueTimes.restrooms} mins</strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs text-gray-400">Gate C Entrance Ingress</span>
                      <strong className="text-xs text-white">{queueTimes.gateC} mins</strong>
                    </div>
                  </div>
                </div>

              </div>

              {/* Bottom bar indicator */}
              <div className="absolute bottom-1.5 left-1/2 transform -translate-x-1/2 w-32 h-1 bg-white rounded-full z-40"></div>
            </div>
            
          </div>
        )}

        {/* VIEW: TOURNAMENT HUB */}
        {view === 'organizer' && (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* COLUMN 1: SCHEDULER FORM */}
            <div className="glass-panel p-6 rounded-xl h-fit">
              <h3 className="font-bold mb-4 flex items-center space-x-2 text-amber-500">
                <Calendar className="w-4 h-4" />
                <span>Schedule Tournament Match</span>
              </h3>

              <form onSubmit={handleAddMatch} className="space-y-4">
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Team A (Home)</label>
                  <input 
                    type="text" 
                    value={matchTeamA} 
                    onChange={(e) => setMatchTeamA(e.target.value)} 
                    placeholder="e.g. Liverpool FC" 
                    className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500" 
                    required 
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Team B (Away)</label>
                  <input 
                    type="text" 
                    value={matchTeamB} 
                    onChange={(e) => setMatchTeamB(e.target.value)} 
                    placeholder="e.g. Barcelona" 
                    className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500" 
                    required 
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Match Date & Time</label>
                  <input 
                    type="datetime-local" 
                    value={matchDate} 
                    onChange={(e) => setMatchDate(e.target.value)} 
                    className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500" 
                    required 
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 block mb-1">Expected Attendance</label>
                  <input 
                    type="number" 
                    value={matchAudience} 
                    onChange={(e) => setMatchAudience(parseInt(e.target.value))} 
                    className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500" 
                    required 
                  />
                </div>
                <button 
                  type="submit" 
                  className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold transition text-sm flex items-center justify-center space-x-1.5"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>Create Match</span>
                </button>
              </form>
            </div>

            {/* COLUMN 2 & 3: SCHEDULES OVERVIEW */}
            <div className="md:col-span-2 glass-panel p-6 rounded-xl flex flex-col">
              <h3 className="font-bold mb-4">Matches Schedule Overview</h3>
              
              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-800 text-gray-400">
                      <th className="py-3 px-4">Match Teams</th>
                      <th className="py-3 px-4">Schedule Date</th>
                      <th className="py-3 px-4">Venue Arena</th>
                      <th className="py-3 px-4 text-right">Expected Audience</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matches.map((match) => (
                      <tr key={match.matchId} className="border-b border-gray-900 hover:bg-slate-900/40">
                        <td className="py-4 px-4 font-bold text-white">
                          {match.teamA} <span className="text-amber-500 px-1">vs</span> {match.teamB}
                        </td>
                        <td className="py-4 px-4 text-gray-300">
                          {new Date(match.date).toLocaleString()}
                        </td>
                        <td className="py-4 px-4 text-gray-400">
                          {match.venue}
                        </td>
                        <td className="py-4 px-4 text-right font-bold text-cyan-400">
                          {match.expectedAudience.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}

      </main>

      {/* Footer */}
      <footer className="py-4 border-t border-gray-800 text-center text-xs text-gray-500">
        <span>StadiumOS AI Control System — Powered by Computer Vision & Predict Analytics</span>
      </footer>

    </div>
  );
}
