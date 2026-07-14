import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  ArcElement
} from 'chart.js';
import { Bar, Line, Doughnut } from 'react-chartjs-2';
import { 
  Shield, Users, Bell, MapPin, Compass, Tv, Ticket, Calendar, AlertTriangle, CheckCircle, 
  ArrowRight, LogOut, Check, ChevronRight, Activity, Plus, RefreshCw, Smartphone, Navigation,
  MessageSquare, Send, Eye, ShieldAlert, Cpu, TrendingUp, Info, HelpCircle
} from 'lucide-react';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const API_BASE = 'http://localhost:3001/api';
const SOCKET_URL = 'http://localhost:3001';
const AI_SERVICE_URL = 'http://localhost:5000';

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
    zones: [
      { zoneName: 'Gate A', capacity: 8000, currentCrowd: 1200, status: 'safe' },
      { zoneName: 'Gate B', capacity: 8000, currentCrowd: 3400, status: 'safe' },
      { zoneName: 'Gate C', capacity: 8000, currentCrowd: 7200, status: 'warning' },
      { zoneName: 'Gate D', capacity: 8000, currentCrowd: 7900, status: 'critical' },
      { zoneName: 'Gate E', capacity: 9000, currentCrowd: 2500, status: 'safe' },
      { zoneName: 'Gate F', capacity: 9000, currentCrowd: 4100, status: 'safe' }
    ]
  });
  const [alerts, setAlerts] = useState([]);
  const [matches, setMatches] = useState([]);
  const [selectedGate, setSelectedGate] = useState(null);
  const [mapViewMode, setMapViewMode] = useState('density'); // density, heatmap, flow
  
  // CCTV Feeds Simulation State
  const [cctvFeeds, setCctvFeeds] = useState({ feed_A: [], feed_B: [], feed_C: [], feed_D: [] });
  const [cctvActiveFeed, setCctvActiveFeed] = useState('feed_A');
  const [cctvFilter, setCctvFilter] = useState('optical'); // optical, thermal, flow
  const [simulationLogs, setSimulationLogs] = useState([]);

  // Analytics Chart State
  const [predictionData, setPredictionData] = useState({
    actualFlow: [120, 180, 240, 310, 390, 450, 520, 580, 610, 590, 420, 310],
    predictedFlow: [130, 175, 250, 300, 380, 460, 510, 570, 630, 600, 450, 350],
    labels: ['-60m', '-50m', '-40m', '-30m', '-20m', '-10m', 'Now', '+10m', '+20m', '+30m', '+40m', '+50m']
  });

  // Fan Seat Finder & ticket states
  const [fanTicket, setFanTicket] = useState(null);
  const [seatSection, setSeatSection] = useState('102');
  const [navigationRoute, setNavigationRoute] = useState(null);
  const [queueTimes, setQueueTimes] = useState({
    concessions: 15,
    restrooms: 8,
    gateC: 18
  });
  
  // Fan Chatbot
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([
    { sender: 'bot', text: 'Hi! I am StadiumOS Assistant. Ask me about gates, seat wayfinding, concessions, or safety alerts!' }
  ]);

  // Organizer Match addition & Predictive Analytics
  const [matchTeamA, setMatchTeamA] = useState('');
  const [matchTeamB, setMatchTeamB] = useState('');
  const [matchDate, setMatchDate] = useState('');
  const [matchAudience, setMatchAudience] = useState(42000);
  const [capacityWarning, setCapacityWarning] = useState(null);

  // References for Canvas CCTV rendering
  const canvasRef = useRef(null);
  const socketRef = useRef(null);
  const logTerminalEndRef = useRef(null);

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
      fetchPredictions();
      if (role === 'fan') {
        fetchFanTicket();
      }

      // 2. Establish Socket Connection
      socketRef.current = io(SOCKET_URL);
      
      socketRef.current.on('connect', () => {
        console.log('⚡ Socket connected to backend.');
        addTerminalLog('SYSTEM', 'Connected to real-time socket server.');
      });

      socketRef.current.on('stadium-update', (data) => {
        if (data) {
          setStadium(data);
          addTerminalLog('AI_ENGINE', `Stadium zones telemetry sync: ${data.zones.length} zones updated.`);
        }
      });

      socketRef.current.on('live-cctv-analysis', (data) => {
        if (data) {
          setCctvFeeds(data);
        }
      });

      socketRef.current.on('new-alert', (data) => {
        setAlerts((prev) => [data, ...prev]);
        addTerminalLog('ALERT_DETECTOR', `⚠️ INCIDENT TRIGGERED: ${data.message}`);
      });

      socketRef.current.on('alert-resolved', (alertId) => {
        setAlerts((prev) => 
          prev.map((a) => (a.alertId === alertId ? { ...a, status: 'resolved' } : a))
        );
        addTerminalLog('COMMAND_CENTER', `✅ Incident resolved: Alert ID ${alertId.slice(-6).toUpperCase()}`);
        fetchStadiumData(); // Refresh occupancy densities
      });

      socketRef.current.on('new-match', (data) => {
        setMatches((prev) => [...prev, data]);
        addTerminalLog('TOURNAMENT', `New match scheduled: ${data.teamA} vs ${data.teamB}`);
      });

      return () => {
        if (socketRef.current) socketRef.current.disconnect();
      };
    }
  }, [token, role]);

  // Scroll terminal logs to bottom
  useEffect(() => {
    logTerminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [simulationLogs]);

  // Canvas CCTV Feed Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Mock CCTV Camera Feed Background based on Filter Mode
    if (cctvFilter === 'thermal') {
      ctx.fillStyle = '#020617';
    } else {
      ctx.fillStyle = '#0f172a';
    }
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid lines for surveillance look
    ctx.strokeStyle = cctvFilter === 'thermal' ? 'rgba(30, 58, 138, 0.15)' : 'rgba(255, 255, 255, 0.05)';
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

    // Get current feed coordinates
    const currentFeed = cctvFeeds[cctvActiveFeed] || [];

    // Render bounding boxes & special views
    currentFeed.forEach((obj) => {
      const [x, y, w, h] = obj.box;

      if (cctvFilter === 'thermal') {
        // Thermal heat circle overlay
        const gradient = ctx.createRadialGradient(
          x + w/2, y + h/2, 2, 
          x + w/2, y + h/2, Math.max(w, h)/1.2
        );
        gradient.addColorStop(0, 'rgba(239, 68, 68, 0.8)'); // Hot center (red)
        gradient.addColorStop(0.3, 'rgba(245, 158, 11, 0.6)'); // Amber
        gradient.addColorStop(0.6, 'rgba(59, 130, 246, 0.3)'); // Cool (blue)
        gradient.addColorStop(1, 'rgba(59, 130, 246, 0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x + w/2, y + h/2, Math.max(w, h)/1.2, 0, 2*Math.PI);
        ctx.fill();

        // Bounding boxes in yellow overlay
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, w, h);
      } 
      else if (cctvFilter === 'flow') {
        // Ingress Optical flow direction arrow lines
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + w/2, y + h/2);
        // Draw simulated movement direction vector
        const dx = (obj.id % 2 === 0 ? 15 : -15) + (Math.sin(Date.now() / 200 + obj.id) * 5);
        const dy = 20 + (Math.cos(Date.now() / 300 + obj.id) * 3);
        ctx.lineTo(x + w/2 + dx, y + h/2 + dy);
        ctx.stroke();

        // Arrow head
        ctx.fillStyle = '#00f0ff';
        ctx.beginPath();
        ctx.arc(x + w/2 + dx, y + h/2 + dy, 3, 0, 2*Math.PI);
        ctx.fill();

        // Bounding Box
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
        ctx.strokeRect(x, y, w, h);
      } 
      else {
        // Standard YOLO Object Detection mode (emerald boxes)
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, w, h);

        // Label background
        ctx.fillStyle = '#10b981';
        ctx.fillRect(x, y - 18, 85, 18);

        // Label text
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 9px Courier New';
        ctx.fillText(`person:${Math.round(obj.confidence * 100)}%`, x + 4, y - 5);
      }
    });

    // Scanner Overlay line
    const scannerY = (Date.now() / 15) % canvas.height;
    ctx.strokeStyle = cctvFilter === 'thermal' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(0, 240, 255, 0.4)';
    ctx.shadowColor = cctvFilter === 'thermal' ? '#ef4444' : '#00f0ff';
    ctx.shadowBlur = cctvFilter === 'thermal' ? 4 : 8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, scannerY);
    ctx.lineTo(canvas.width, scannerY);
    ctx.stroke();

    // Camera stats watermarks
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '11px Courier New';
    const cameraNames = {
      feed_A: 'GATE_A_SURVEILLANCE_01',
      feed_B: 'GATE_C_CONCOURSE_03',
      feed_C: 'SECTOR_102_STANDS_08',
      feed_D: 'FOOD_COURT_CONCOURSE_B'
    };
    ctx.fillText(`LIVE_CCTV: ${cameraNames[cctvActiveFeed] || 'CAM_UNKNOWN'}`, 15, 25);
    ctx.fillText(`FILTER_MODE: ${cctvFilter.toUpperCase()}`, 15, 42);
    ctx.fillText(`COUNT: ${currentFeed.length} PERS_DET`, 15, 59);
    ctx.fillText(new Date().toISOString(), canvas.width - 225, 25);

  }, [cctvFeeds, cctvActiveFeed, cctvFilter, view]);

  // Handle predictions fetch
  const fetchPredictions = async () => {
    try {
      const res = await fetch(`${API_BASE}/predictions`);
      if (res.ok) {
        const data = await res.json();
        setPredictionData(data);
      }
    } catch (e) {
      console.error("Error fetching predictions", e);
    }
  };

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

  // Add system logs in command center
  const addTerminalLog = (subsystem, message) => {
    setSimulationLogs((prev) => [
      ...prev,
      { timestamp: new Date().toLocaleTimeString(), subsystem, message }
    ]);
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
      setAuthError('Server offline. Launching fallback local session.');
      // Local fallback for offline mode
      const defaultRoles = {
        'admin@stadiumos.ai': 'admin',
        'fan@stadiumos.ai': 'fan',
        'organizer@stadiumos.ai': 'organizer'
      };
      const resolvedRole = defaultRoles[email] || 'fan';
      setToken('demo_token');
      setRole(resolvedRole);
      setUser({ name: name || 'Demo User', email, role: resolvedRole });
      setView('roleChoice');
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
        fetchStadiumData();
      }
    } catch (e) {
      console.error(e);
      // Fallback local resolution
      setAlerts((prev) => 
        prev.map((a) => (a.alertId === alertId ? { ...a, status: 'resolved' } : a))
      );
      // Shift crowd levels locally
      setStadium((prev) => {
        const copy = { ...prev };
        const activeAlert = alerts.find(a => a.alertId === alertId);
        if (activeAlert) {
          const zone = copy.zones.find(z => z.zoneName === activeAlert.location);
          if (zone) {
            const shifted = Math.floor(zone.currentCrowd * 0.55);
            zone.currentCrowd = Math.max(1000, zone.currentCrowd - shifted);
            zone.status = 'safe';
            
            const gateE = copy.zones.find(z => z.zoneName === 'Gate E');
            const gateF = copy.zones.find(z => z.zoneName === 'Gate F');
            if (gateE) gateE.currentCrowd = Math.min(gateE.capacity, gateE.currentCrowd + Math.floor(shifted * 0.5));
            if (gateF) gateF.currentCrowd = Math.min(gateF.capacity, gateF.currentCrowd + Math.floor(shifted * 0.5));
          }
        }
        return copy;
      });
    }
  };

  // Inject a custom incident into the Python simulator (or directly onto the backend fallback)
  const handleInjectIncident = async (type, location, severity, message) => {
    const payload = { type, location, severity, message };
    try {
      const res = await fetch(`${AI_SERVICE_URL}/inject-incident`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        addTerminalLog('COMMAND_CENTER', `Injected simulated alert to AI Engine for ${location}.`);
      } else {
        throw new Error('Failed to reach AI service');
      }
    } catch (e) {
      console.warn("AI Service offline. Injecting incident directly to backend...");
      // Backend direct fallback
      try {
        await fetch(`${API_BASE}/alerts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } catch (err) {
        // Pure front-end fallback
        const mockAlert = {
          alertId: 'alert_mock_' + Date.now(),
          type,
          message,
          location,
          severity,
          status: 'active',
          createdAt: new Date().toISOString()
        };
        setAlerts((prev) => [mockAlert, ...prev]);
        setStadium((prev) => {
          const copy = { ...prev };
          const zone = copy.zones.find(z => z.zoneName === location);
          if (zone) {
            zone.currentCrowd = Math.floor(zone.capacity * 0.98);
            zone.status = severity === 'high' ? 'critical' : 'warning';
          }
          return copy;
        });
      }
    }
  };

  const handleAddMatch = async (e) => {
    e.preventDefault();
    if (!matchTeamA || !matchTeamB || !matchDate) return;
    
    const payload = {
      teamA: matchTeamA,
      teamB: matchTeamB,
      date: matchDate,
      venue: 'Metropolis Arena',
      expectedAudience: Number(matchAudience)
    };

    try {
      const res = await fetch(`${API_BASE}/matches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        setMatchTeamA('');
        setMatchTeamB('');
        setMatchDate('');
        fetchMatches();
      }
    } catch (e) {
      console.error(e);
      // Front-end local update if backend fail
      const mockMatch = {
        matchId: 'match_mock_' + Date.now(),
        ...payload,
        status: 'upcoming'
      };
      setMatches((prev) => [...prev, mockMatch]);
      setMatchTeamA('');
      setMatchTeamB('');
      setMatchDate('');
    }
  };

  const handleFindSeat = () => {
    const sec = parseInt(seatSection);
    if (!sec || isNaN(sec)) return;
    
    // Check if there is an active overcrowding alert at Gate D
    const isGateDOvercrowded = alerts.some(a => a.location === 'Gate D' && a.status === 'active');
    
    let gate = 'Gate C';
    let path = 'Gate C ➔ Ingress Corridor ➔ Stand Sector 100 ➔ Seat Row G';
    let detour = false;

    if (sec >= 200 && sec < 300) {
      if (isGateDOvercrowded) {
        gate = 'Gate E';
        path = '⚠️ DETOUR: Gate D closed due to overcrowding. Route adjusted via Gate E ➔ Escalator 3 ➔ Upper Deck Level 2 ➔ Row L';
        detour = true;
      } else {
        gate = 'Gate D';
        path = 'Gate D ➔ Escalator 2 ➔ Level 2 Deck ➔ Seat Row L';
      }
    } else if (sec >= 300) {
      gate = 'Gate E';
      path = 'Gate E ➔ Upper Lift B ➔ Top Tier Corridor ➔ Seat Row AA';
    }
    setNavigationRoute({ gate, path, detour });
  };

  // AI Assistant Chat Response Engine (Local NLP mockup)
  const handleSendChatMessage = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userMsg = { sender: 'user', text: chatInput };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');

    const text = chatInput.toLowerCase();
    let reply = "I'm not sure about that. Try asking 'Is Gate D crowded?', 'Where is section 204?', or 'What is the restroom delay?'.";

    // restock replies based on keywords
    if (text.includes('gate d') || text.includes('gate_d')) {
      const isOvercrowded = alerts.some(a => a.location === 'Gate D' && a.status === 'active');
      reply = isOvercrowded 
        ? "⚠️ Gate D is currently reporting CRITICAL congestion (98.5% capacity). Please detour and enter via Gate E or Gate F."
        : "Gate D is currently at stable capacity levels. Average queue wait is 5 minutes.";
    } 
    else if (text.includes('gate c') || text.includes('gate_c')) {
      reply = "Gate C has moderate queue activity. Expected wait time is approximately 18 minutes.";
    }
    else if (text.includes('gate') || text.includes('entrance')) {
      reply = "Stadium entrance gates include Gates A through F. You can find your assigned gate on your digital ticket above.";
    }
    else if (text.includes('section 102') || text.includes('sec 102')) {
      reply = "Section 102 is on the ground level. We recommend entering through Gate C. Follow the green Floor Corridor marked Stands 100.";
    }
    else if (text.includes('section 204') || text.includes('sec 204')) {
      const isOvercrowded = alerts.some(a => a.location === 'Gate D' && a.status === 'active');
      reply = isOvercrowded
        ? "Section 204 is on Tier 2. Normally reached via Gate D, but due to overcrowding at Gate D, please enter via Gate E, take Escalator 3 to Level 2."
        : "Section 204 is on Tier 2. Best entrance is Gate D, take Escalator 2 up to Level 2 deck.";
    }
    else if (text.includes('food') || text.includes('concessions') || text.includes('beer') || text.includes('hot dog')) {
      reply = "Food courts are located on Concourse B (behind Stands 110) and Level 2 Central Deck. Food queue wait time is currently 15 minutes.";
    }
    else if (text.includes('restroom') || text.includes('toilet') || text.includes('bathroom')) {
      reply = "Restrooms are located adjacent to all concourse exits. Current average restroom wait time is 8 minutes.";
    }
    else if (text.includes('emergency') || text.includes('alert') || text.includes('safe')) {
      const activeCount = alerts.filter(a => a.status === 'active').length;
      reply = activeCount > 0 
        ? `⚠️ ALERT ACTIVE: There are currently ${activeCount} active safety advisories. Please review the safety banner at the top of your app.`
        : "All operations are currently normal and stable. Enjoy the match!";
    }

    setTimeout(() => {
      setChatMessages((prev) => [...prev, { sender: 'bot', text: reply }]);
    }, 600);
  };

  // Run predictions analysis for organizer
  useEffect(() => {
    if (matchAudience > 45000) {
      setCapacityWarning({
        severity: 'high',
        advice: '⚠️ CRITICAL: Ingress loads for >45k spectators will overload Gate D and Gate C. AI recommends staffing all gates (6 positions) and opening Gates E & F 30 mins early.'
      });
    } else if (matchAudience > 35000) {
      setCapacityWarning({
        severity: 'medium',
        advice: '💡 ADVISORY: Staffing adjustment of +2 personnel recommended at Gate C to prevent ingress backups.'
      });
    } else {
      setCapacityWarning(null);
    }
  }, [matchAudience]);

  // Helper styling mapping functions
  const getSeverityStyle = (sev) => {
    if (sev === 'high') return 'border-red-500 bg-red-950/20 text-red-400';
    if (sev === 'medium') return 'border-amber-500 bg-amber-950/20 text-amber-400';
    return 'border-cyan-500 bg-cyan-950/20 text-cyan-400';
  };

  const getStatusBadgeClass = (status) => {
    if (status === 'critical') return 'bg-red-500 text-black shadow-[0_0_8px_rgba(239,68,68,0.5)]';
    if (status === 'warning') return 'bg-amber-500 text-black shadow-[0_0_8px_rgba(245,158,11,0.5)]';
    return 'bg-emerald-500 text-black shadow-[0_0_8px_rgba(16,185,129,0.5)]';
  };

  // Chart Data definitions
  const ingressChartData = {
    labels: predictionData.labels,
    datasets: [
      {
        label: 'Actual Flow (fans/min)',
        data: predictionData.actualFlow,
        borderColor: '#00f0ff',
        backgroundColor: 'rgba(0, 240, 255, 0.1)',
        fill: true,
        tension: 0.4,
        pointBackgroundColor: '#00f0ff',
        pointHoverRadius: 6
      },
      {
        label: 'AI Projected Flow',
        data: predictionData.predictedFlow,
        borderColor: '#a855f7',
        borderDash: [5, 5],
        backgroundColor: 'transparent',
        tension: 0.4,
        pointBackgroundColor: '#a855f7'
      }
    ]
  };

  const densityChartData = {
    labels: stadium.zones.map(z => z.zoneName),
    datasets: [
      {
        label: 'Capacity Occupancy %',
        data: stadium.zones.map(z => Math.round((z.currentCrowd / z.capacity) * 100)),
        backgroundColor: stadium.zones.map(z => {
          if (z.status === 'critical') return 'rgba(239, 68, 68, 0.85)';
          if (z.status === 'warning') return 'rgba(245, 158, 11, 0.85)';
          return 'rgba(16, 185, 129, 0.75)';
        }),
        borderColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderRadius: 4
      }
    ]
  };

  const attendanceDoughnutData = {
    labels: ['Stands Tier 1 (100s)', 'Stands Tier 2 (200s)', 'Stands Tier 3 (300s)'],
    datasets: [
      {
        data: [25000, 15000, 10000],
        backgroundColor: ['#00f0ff', '#10b981', '#f59e0b'],
        borderWidth: 1,
        borderColor: '#070b13'
      }
    ]
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: { color: '#94a3b8', font: { size: 9, family: 'Outfit' } }
      }
    },
    scales: {
      x: { grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { color: '#64748b', font: { size: 9 } } },
      y: { grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { color: '#64748b', font: { size: 9 } } }
    }
  };

  const barChartOptions = {
    ...chartOptions,
    indexAxis: 'y',
    scales: {
      x: { max: 100, grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { color: '#64748b', font: { size: 9 } } },
      y: { grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { color: '#64748b', font: { size: 9 } } }
    }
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
              StadiumOS <span className="text-white font-medium text-xs px-1.5 py-0.5 rounded bg-gray-800 ml-1">AI</span>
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
                <h2 className="text-2.5xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-emerald-400">StadiumOS AI Login</h2>
                <p className="text-gray-400 text-sm mt-1">Real-time Computer Vision & Stadium Analytics</p>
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
                      placeholder="e.g., John Doe"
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
                <span className="flex-shrink mx-4 text-gray-500 text-xs font-semibold uppercase tracking-wider">Quick Demo Flow Access</span>
                <div className="flex-grow border-t border-gray-800"></div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button 
                  onClick={() => handleDemoLogin('admin')}
                  className="py-2.5 px-1 rounded-xl border border-gray-800 bg-slate-900/60 hover:bg-slate-900 hover:border-cyan-500/50 text-xs font-bold text-cyan-400 transition"
                >
                  Admin Hub
                </button>
                <button 
                  onClick={() => handleDemoLogin('fan')}
                  className="py-2.5 px-1 rounded-xl border border-gray-800 bg-slate-900/60 hover:bg-slate-900 hover:border-emerald-400/50 text-xs font-bold text-emerald-400 transition"
                >
                  Fan Mobile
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
              <p className="text-gray-400 mt-2">Choose the view option conforming to the target flows</p>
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
                  <h3 className="text-lg font-bold">Admin Dashboard</h3>
                  <p className="text-xs text-gray-400 mt-2 leading-relaxed">
                    Live Density Map, multi-mode YOLO video streams, AI emergency alerts recommendation and manual incident injection.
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
                  <h3 className="text-lg font-bold">Fan Mobile App</h3>
                  <p className="text-xs text-gray-400 mt-2 leading-relaxed">
                    3D Digital Hologram Ticket, Dynamic wayfinder seat pathing, emergency detour notifications, queue trackers, and AI chatbot support.
                  </p>
                </div>
                <div className="mt-8 flex items-center text-xs text-emerald-400 font-semibold group-hover:translate-x-1.5 transition duration-300">
                  <span>Launch Mobile App</span>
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
                    Schedule team matches, expected attendance planning, and predictive AI staffing & facility delay calculators.
                  </p>
                </div>
                <div className="mt-8 flex items-center text-xs text-amber-400 font-semibold group-hover:translate-x-1.5 transition duration-300">
                  <span>Manage Match Hub</span>
                  <ChevronRight className="w-4 h-4 ml-1" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW: ADMIN FLOW */}
        {view === 'admin' && (
          <div className="flex-1 space-y-6">
            
            {/* TOP METRICS STRIP */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-panel p-4 rounded-xl flex items-center justify-between border-l-4 border-l-cyan-500">
                <div>
                  <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Total Ingress Attendance</span>
                  <h3 className="text-xl font-bold mt-0.5">
                    {stadium.zones.reduce((acc, z) => acc + z.currentCrowd, 0).toLocaleString()} / {stadium.totalCapacity.toLocaleString()}
                  </h3>
                </div>
                <Users className="w-5 h-5 text-cyan-400 opacity-80" />
              </div>
              <div className="glass-panel p-4 rounded-xl flex items-center justify-between border-l-4 border-l-red-500">
                <div>
                  <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Active Hazards / Alerts</span>
                  <h3 className={`text-xl font-bold mt-0.5 ${alerts.filter(a => a.status === 'active').length > 0 ? 'text-red-500' : 'text-emerald-500'}`}>
                    {alerts.filter(a => a.status === 'active').length} Active
                  </h3>
                </div>
                <Bell className="w-5 h-5 text-red-500 opacity-80" />
              </div>
              <div className="glass-panel p-4 rounded-xl flex items-center justify-between border-l-4 border-l-emerald-500">
                <div>
                  <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Average Gate Wait</span>
                  <h3 className="text-xl font-bold mt-0.5 text-emerald-400">12.5 Mins</h3>
                </div>
                <Activity className="w-5 h-5 text-emerald-400 opacity-80" />
              </div>
              <div className="glass-panel p-4 rounded-xl flex items-center justify-between border-l-4 border-l-purple-500">
                <div>
                  <span className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">AI Scan Feeds</span>
                  <h3 className="text-xl font-bold mt-0.5 text-purple-400">4 Active YOLOv8</h3>
                </div>
                <Cpu className="w-5 h-5 text-purple-400 opacity-80" />
              </div>
            </div>

            {/* DASHBOARD MIDDLE ROW: MAP AND CCTV */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* INTERACTIVE STADIUM MAP */}
              <div className="lg:col-span-2 glass-panel p-6 rounded-xl flex flex-col">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-6">
                  <div>
                    <h3 className="font-bold text-lg flex items-center space-x-2">
                      <MapPin className="w-5 h-5 text-cyan-400" />
                      <span>Stadium Density Heatmap Map</span>
                    </h3>
                    <p className="text-xs text-gray-400">Select sector circles to view instant computer vision statistics</p>
                  </div>
                  
                  {/* Map Mode selector buttons */}
                  <div className="flex border border-gray-800 rounded bg-slate-950 overflow-hidden text-xs font-semibold">
                    <button 
                      onClick={() => setMapViewMode('density')} 
                      className={`px-3 py-1.5 ${mapViewMode === 'density' ? 'bg-cyan-500 text-black font-bold' : 'text-gray-400'}`}
                    >
                      Gate Capacity
                    </button>
                    <button 
                      onClick={() => setMapViewMode('heatmap')} 
                      className={`px-3 py-1.5 ${mapViewMode === 'heatmap' ? 'bg-cyan-500 text-black font-bold' : 'text-gray-400'}`}
                    >
                      AI Heatmap
                    </button>
                  </div>
                </div>

                <div className="flex-1 flex flex-col md:flex-row items-center justify-around gap-6 py-4">
                  {/* High Fidelity Interactive SVG Stadium Map */}
                  <div className="w-full max-w-[340px] aspect-square relative">
                    <svg className="w-full h-full transform" viewBox="0 0 100 100">
                      <defs>
                        <radialGradient id="heatRadial" cx="50%" cy="50%" r="50%">
                          <stop offset="0%" stopColor="rgba(239, 68, 68, 0.45)" />
                          <stop offset="60%" stopColor="rgba(245, 158, 11, 0.25)" />
                          <stop offset="100%" stopColor="rgba(16, 185, 129, 0)" />
                        </radialGradient>
                      </defs>

                      {/* Stadium Outer Ring Structure */}
                      <circle cx="50" cy="50" r="46" fill="rgba(15, 23, 42, 0.5)" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                      <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="1.5" strokeDasharray="3,3" />

                      {/* Stand Sector Sections */}
                      <circle cx="50" cy="50" r="28" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="4" />
                      
                      {/* Active Heatmap Overlay circles (rendered when Heatmap mode active) */}
                      {mapViewMode === 'heatmap' && stadium.zones.map((zone, idx) => {
                        const angleStep = 360 / stadium.zones.length;
                        const angle = angleStep * idx - 90;
                        const rad = (angle * Math.PI) / 180;
                        const rx = 50 + 26 * Math.cos(rad);
                        const ry = 50 + 26 * Math.sin(rad);
                        if (zone.status === 'safe') return null;
                        return (
                          <circle key={`heat-${idx}`} cx={rx} cy={ry} r="14" fill="url(#heatRadial)" className="animate-pulse" />
                        );
                      })}

                      {/* Concentric Stadium Zones (Gates/Sectors A-F) */}
                      {stadium.zones.map((zone, idx) => {
                        const angleStep = 360 / stadium.zones.length;
                        const angle = angleStep * idx - 90;
                        const rad = (angle * Math.PI) / 180;
                        const rx = 50 + 34 * Math.cos(rad);
                        const ry = 50 + 34 * Math.sin(rad);

                        // Determine color base on status
                        let color = '#10b981'; // safe (emerald)
                        let glowClass = '';
                        if (zone.status === 'critical') {
                          color = '#ef4444'; // critical (rose)
                          glowClass = 'pulse-red-glow';
                        } else if (zone.status === 'warning') {
                          color = '#f59e0b'; // warning (amber)
                          glowClass = 'pulse-yellow-glow';
                        }

                        const isSelected = selectedGate === zone.zoneName;

                        return (
                          <g key={zone.zoneName} onClick={() => setSelectedGate(zone.zoneName)} className="cursor-pointer">
                            {/* Inner path line indicator for gates */}
                            <line 
                              x1="50" y1="50" x2={rx} y2={ry} 
                              stroke={isSelected ? '#00f0ff' : 'rgba(255, 255, 255, 0.08)'} 
                              strokeWidth={isSelected ? '1.5' : '0.5'}
                              className={isSelected ? 'flow-line' : ''}
                            />
                            
                            {/* Ingress flow vector arrows */}
                            <path 
                              d={`M ${50 + 22 * Math.cos(rad)} ${50 + 22 * Math.sin(rad)} L ${50 + 17 * Math.cos(rad)} ${50 + 17 * Math.sin(rad)}`}
                              stroke={color} strokeWidth="1" markerEnd="url(#arrow)"
                            />

                            {/* Zone Node circle */}
                            <circle 
                              cx={rx} 
                              cy={ry} 
                              r={isSelected ? '6.5' : '5'} 
                              fill={color} 
                              className={`transition hover:scale-125 duration-300 ${glowClass}`}
                              style={{ filter: isSelected ? 'drop-shadow(0 0 10px #00f0ff)' : 'none', stroke: '#070b13', strokeWidth: 1.5 }}
                            />
                            {/* Label inside circle area */}
                            <text 
                              x={50 + 42 * Math.cos(rad)} 
                              y={50 + 42 * Math.sin(rad)} 
                              fill={isSelected ? '#00f0ff' : '#94a3b8'} 
                              fontSize="3" 
                              textAnchor="middle" 
                              alignmentBaseline="middle"
                              className="font-bold tracking-wider"
                            >
                              {zone.zoneName.split(' ')[1]}
                            </text>
                          </g>
                        );
                      })}

                      {/* Arena Pitch */}
                      <rect x="42" y="38" width="16" height="24" rx="1.5" fill="#047857" stroke="#10b981" strokeWidth="0.8" />
                      <circle cx="50" cy="50" r="4.5" fill="none" stroke="#fff" strokeWidth="0.4" />
                      <line x1="42" y1="50" x2="58" y2="50" stroke="#fff" strokeWidth="0.4" />
                    </svg>
                  </div>

                  {/* Zone Details Panel */}
                  <div className="w-full md:w-60 space-y-4">
                    {selectedGate ? (
                      <div className="p-4 rounded-xl border border-cyan-500/20 bg-slate-900/60 shadow-lg relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-16 h-16 bg-cyan-500/5 rounded-bl-full pointer-events-none"></div>
                        <h4 className="text-xs text-cyan-400 font-bold uppercase tracking-wider">Sector Telemetry</h4>
                        <h5 className="text-md font-bold mt-1 text-white">{selectedGate}</h5>

                        {(() => {
                          const currentZone = stadium.zones.find(z => z.zoneName === selectedGate);
                          if (!currentZone) return null;
                          const percent = Math.round((currentZone.currentCrowd / currentZone.capacity) * 100);
                          return (
                            <div className="mt-3 space-y-3">
                              <div className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                  <span className="text-gray-400 block">Occupancy</span>
                                  <strong className="text-white font-semibold text-sm">{currentZone.currentCrowd.toLocaleString()} fans</strong>
                                </div>
                                <div>
                                  <span className="text-gray-400 block">Capacity</span>
                                  <strong className="text-white font-semibold text-sm">{currentZone.capacity.toLocaleString()}</strong>
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-xs mb-1">
                                  <span className="text-gray-400">Scan Density</span>
                                  <strong className={percent > 90 ? 'text-red-400 font-bold' : (percent > 80 ? 'text-amber-400' : 'text-emerald-400')}>{percent}%</strong>
                                </div>
                                <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden">
                                  <div 
                                    className={`h-full rounded-full transition-all duration-500 ${currentZone.status === 'critical' ? 'bg-red-500' : (currentZone.status === 'warning' ? 'bg-amber-500' : 'bg-emerald-500')}`}
                                    style={{ width: `${Math.min(100, percent)}%` }}
                                  ></div>
                                </div>
                              </div>
                              <div className="flex items-center space-x-1.5 text-xs mt-1">
                                <span className={`w-2.5 h-2.5 rounded-full ${currentZone.status === 'critical' ? 'bg-red-500 animate-ping' : (currentZone.status === 'warning' ? 'bg-amber-500' : 'bg-emerald-500')}`}></span>
                                <span className="text-gray-300 uppercase font-bold text-[10px]">Zone Status: {currentZone.status}</span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="p-5 rounded-xl border border-gray-800 bg-slate-900/20 text-center text-xs text-gray-500 flex flex-col items-center py-8">
                        <Info className="w-6 h-6 text-gray-600 mb-2" />
                        <span>Select a Gate node on the stadium layout to inspect AI CCTV telemetry feeds</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* OPENCV CCTV ANALYSIS */}
              <div className="glass-panel p-6 rounded-xl flex flex-col">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-bold flex items-center space-x-2 text-md">
                    <Tv className="w-4 h-4 text-cyan-400" />
                    <span>Computer Vision feed</span>
                  </h3>
                  
                  {/* CCTV View Selector */}
                  <div className="flex border border-gray-800 rounded bg-slate-950 overflow-hidden text-[10px] font-bold">
                    {['feed_A', 'feed_B', 'feed_C', 'feed_D'].map((f, idx) => (
                      <button 
                        key={f}
                        onClick={() => setCctvActiveFeed(f)} 
                        className={`px-2 py-1 ${cctvActiveFeed === f ? 'bg-cyan-500 text-black' : 'text-gray-400'}`}
                      >
                        Cam 0{idx+1}
                      </button>
                    ))}
                  </div>
                </div>

                {/* CCTV Frame Wrapper */}
                <div className="relative rounded-lg overflow-hidden border border-gray-800">
                  <canvas 
                    ref={canvasRef} 
                    width={640} 
                    height={480} 
                    className="w-full aspect-[4/3] bg-slate-950 block"
                  />
                  <div className="cctv-scanline"></div>
                </div>

                {/* Filter Selector Row */}
                <div className="grid grid-cols-3 gap-2 mt-3 text-xs font-semibold">
                  <button 
                    onClick={() => setCctvFilter('optical')}
                    className={`py-1.5 rounded border ${cctvFilter === 'optical' ? 'border-emerald-500 bg-emerald-950/20 text-emerald-400 font-bold' : 'border-gray-800 text-gray-400'}`}
                  >
                    YOLO Boxes
                  </button>
                  <button 
                    onClick={() => setCctvFilter('thermal')}
                    className={`py-1.5 rounded border ${cctvFilter === 'thermal' ? 'border-red-500 bg-red-950/20 text-red-400 font-bold' : 'border-gray-800 text-gray-400'}`}
                  >
                    Thermal IR
                  </button>
                  <button 
                    onClick={() => setCctvFilter('flow')}
                    className={`py-1.5 rounded border ${cctvFilter === 'flow' ? 'border-cyan-500 bg-cyan-950/20 text-cyan-400 font-bold' : 'border-gray-800 text-gray-400'}`}
                  >
                    Optical Flow
                  </button>
                </div>

                {/* Ingress AI Description details */}
                <div className="mt-4 p-3 rounded-lg bg-slate-900/60 border border-gray-800 text-[11px] text-gray-400 flex items-start space-x-2">
                  <Shield className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <span>
                    {cctvFilter === 'optical' && "YOLOv8 detects heads & torso bounding boxes. Confidence thresholds set to 0.78 for ingress validation."}
                    {cctvFilter === 'thermal' && "Thermal camera captures heat signatures. Highlighted areas indicate dense, stationary spectator blocks."}
                    {cctvFilter === 'flow' && "Optical flow vectors compute movement velocities. Downward vectors denote steady ingress flow rates."}
                  </span>
                </div>
              </div>
            </div>

            {/* DASHBOARD BOTTOM ROW: ANALYTICS CHARTS, ALERTS & SIMULATOR INJECTOR */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* ANALYTICS CHARTS */}
              <div className="glass-panel p-6 rounded-xl flex flex-col min-h-[300px]">
                <h3 className="font-bold mb-4 flex items-center space-x-2 text-md">
                  <TrendingUp className="w-4 h-4 text-cyan-400" />
                  <span>Real-time Ingress Flow Analytics</span>
                </h3>
                <div className="flex-1 min-h-[220px]">
                  <Line data={ingressChartData} options={chartOptions} />
                </div>
              </div>

              {/* ACTIVE ALERTS & RECOMMENDATIONS */}
              <div className="glass-panel p-6 rounded-xl flex flex-col min-h-[300px]">
                <h3 className="font-bold mb-4 flex items-center space-x-2 text-md">
                  <Bell className="w-4 h-4 text-red-500" />
                  <span>AI Real-time Incident Alerts</span>
                </h3>

                <div className="flex-grow overflow-y-auto space-y-3 max-h-[220px] pr-2">
                  {alerts.map((alert) => (
                    <div 
                      key={alert.alertId} 
                      className={`p-4 rounded-xl border flex flex-col justify-between ${getSeverityStyle(alert.severity)}`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-1.5">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span className="text-xs uppercase font-bold tracking-wider">{alert.type} Incident</span>
                        </div>
                        <span className="text-[10px] opacity-75">{new Date(alert.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <p className="text-xs text-gray-200 mt-2 font-medium leading-normal">{alert.message}</p>
                      
                      {/* Recommendation advisories */}
                      <div className="mt-3 p-2 bg-slate-950/50 rounded border border-white/5 text-[10px] text-gray-300">
                        <strong>Recommendation:</strong>{' '}
                        {alert.location === 'Gate D' && "Reroute ingress traffic to adjacent Gate E and Gate F. Disseminate detours to local Fan apps."}
                        {alert.location === 'Gate B' && "Dispatch security patrol units to Gate B concourse bag lockers."}
                        {alert.location === 'Gate C' && "Staff auxiliary lanes at Gate C to counter crowd accumulation."}
                        {alert.location.includes('Sector 102') && "Dispatch medical team to Sector 102 concourse booth."}
                      </div>

                      {alert.status === 'active' ? (
                        <button 
                          onClick={() => handleResolveAlert(alert.alertId)}
                          className="mt-3.5 w-full py-1.5 rounded bg-white text-black hover:bg-cyan-400 transition text-[10px] font-bold uppercase tracking-wider flex items-center justify-center space-x-1"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                          <span>Approve Recommended Action</span>
                        </button>
                      ) : (
                        <div className="mt-3.5 flex items-center space-x-1 text-emerald-400 text-[10px] font-bold uppercase">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Action Resolved / Broadcast Completed</span>
                        </div>
                      )}
                    </div>
                  ))}

                  {alerts.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center text-center text-gray-500 py-10">
                      <CheckCircle className="w-8 h-8 text-emerald-500 mb-2 opacity-50" />
                      <p className="text-xs">No active alerts. Ingress parameters stable.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* SYSTEM SIMULATION INJECTOR PANEL */}
              <div className="glass-panel p-6 rounded-xl flex flex-col min-h-[300px]">
                <h3 className="font-bold mb-4 flex items-center space-x-2 text-md">
                  <ShieldAlert className="w-4 h-4 text-purple-400" />
                  <span>AI Simulation Incident Injector</span>
                </h3>

                <div className="space-y-2 flex-grow overflow-y-auto max-h-[220px] text-xs">
                  <span className="text-[10px] text-gray-400 block mb-2 leading-relaxed">
                    Trigger custom stadium emergencies to test real-time Socket communication, routing adjustments, and Fan App notifications.
                  </span>
                  
                  <button 
                    onClick={() => handleInjectIncident(
                      'crowd', 'Gate D', 'high', 
                      'AI WARNING: Gate D is experiencing heavy congestion (98.5% capacity). Immediate rerouting to Gate E & F recommended.'
                    )}
                    className="w-full text-left py-2 px-3 rounded bg-red-950/20 border border-red-500/20 hover:border-red-500 text-red-400 font-medium transition"
                  >
                    ⚠️ Overcrowding Gate D (Trigger Ingress Detour)
                  </button>

                  <button 
                    onClick={() => handleInjectIncident(
                      'security', 'Gate B', 'medium', 
                      'AI NOTICE: Unusual activity / suspected bag unattended reported in lobby area. Security team advised.'
                    )}
                    className="w-full text-left py-2 px-3 rounded bg-amber-950/20 border border-amber-500/20 hover:border-amber-500 text-amber-400 font-medium transition"
                  >
                    🔒 Security: Unattended bag at Gate B
                  </button>

                  <button 
                    onClick={() => handleInjectIncident(
                      'emergency', 'Sector 102', 'high', 
                      'AI ALERT: Medical distress signal triggered in Stand Sector 102 concourse exit. Dispatching first response.'
                    )}
                    className="w-full text-left py-2 px-3 rounded bg-red-950/20 border border-red-500/20 hover:border-red-500 text-red-400 font-medium transition"
                  >
                    🚨 Medical distress at Section 102
                  </button>

                  <button 
                    onClick={() => handleInjectIncident(
                      'crowd', 'Gate C', 'low', 
                      'AI NOTICE: Gate C lines extending past queue lane thresholds. Ingress bottleneck predicted.'
                    )}
                    className="w-full text-left py-2 px-3 rounded bg-cyan-950/20 border border-cyan-500/20 hover:border-cyan-500 text-cyan-400 font-medium transition"
                  >
                    📈 Crowd: Bottleneck predicted at Gate C
                  </button>
                </div>
              </div>

            </div>

            {/* LIVE SYSTEM TERMINAL LOG PANEL */}
            <div className="glass-panel p-4 rounded-xl flex flex-col">
              <span className="text-[10px] text-gray-500 uppercase tracking-widest font-semibold block mb-2">AI Agent System Logging stdout</span>
              <div className="terminal-widget h-36 rounded-lg p-3 overflow-y-auto space-y-1.5 text-[10px] leading-relaxed text-emerald-400 font-mono select-none">
                {simulationLogs.map((log, idx) => (
                  <div key={idx} className="flex space-x-1.5">
                    <span className="text-gray-600">[{log.timestamp}]</span>
                    <span className="text-purple-400 font-bold">[{log.subsystem}]</span>
                    <span className="text-gray-300">{log.message}</span>
                  </div>
                ))}
                {simulationLogs.length === 0 && (
                  <div className="text-gray-600">Initializing logs... Standby.</div>
                )}
                <div ref={logTerminalEndRef} />
              </div>
            </div>

          </div>
        )}

        {/* VIEW: FAN FLOW (SIMULATED MOBILE FRAME) */}
        {view === 'fan' && (
          <div className="flex-grow flex items-center justify-center py-6">
            
            {/* Phone Shell frame */}
            <div className="w-[360px] h-[720px] rounded-[48px] border-[10px] border-slate-800 bg-slate-950 flex flex-col overflow-hidden shadow-2xl relative ring-1 ring-slate-700/50">
              
              {/* Notch */}
              <div className="absolute top-0 left-1/2 transform -translate-x-1/2 w-40 h-6 bg-slate-800 rounded-b-2xl z-40 flex items-center justify-center">
                <div className="w-16 h-1 bg-black rounded-full mb-1"></div>
              </div>

              {/* Status Bar */}
              <div className="h-10 pt-6 px-6 bg-slate-950 flex items-center justify-between text-[11px] font-bold text-gray-300 z-30 select-none">
                <span>9:41</span>
                <div className="flex items-center space-x-1">
                  <span className="text-[9px]">5G</span>
                  <div className="w-5 h-2.5 border border-white/50 rounded-sm p-0.5 flex items-center">
                    <div className="w-3 h-full bg-white rounded-xs"></div>
                  </div>
                </div>
              </div>

              {/* Mobile Scrollable Viewport */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-950 flex flex-col relative pb-10">
                
                {/* Real-Time Push Alerts Banner inside Phone */}
                {alerts.filter(a => a.status === 'active').map((alert) => (
                  <div key={alert.alertId} className="p-3 rounded-xl border border-red-500 bg-red-950/70 text-red-200 text-xs shadow-alert pulse-red-glow flex items-start space-x-2 shrink-0 animate-bounce">
                    <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                    <div>
                      <strong className="font-bold block">SAFETY UPDATE:</strong>
                      <span className="leading-normal block">{alert.message}</span>
                      {alert.location === 'Gate D' && (
                        <span className="text-[10px] text-cyan-400 font-bold block mt-1">Wayfinder detour routes activated automatically.</span>
                      )}
                    </div>
                  </div>
                ))}

                {/* Digital Ticket QR Card with hologram reflections */}
                {fanTicket ? (
                  <div className="hologram-card rounded-2xl bg-gradient-to-tr from-cyan-500/20 to-emerald-500/20 border border-white/10 p-5 flex flex-col relative overflow-hidden shrink-0 shadow-lg">
                    <div className="absolute -right-8 -top-8 w-24 h-24 rounded-full bg-cyan-400/10 blur-xl"></div>
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <span className="text-[10px] text-cyan-400 uppercase tracking-widest font-bold">DIGITAL WALLET</span>
                        <h4 className="font-bold text-white mt-0.5">Strikers FC vs United Giants</h4>
                      </div>
                      <Ticket className="w-5 h-5 text-emerald-400" />
                    </div>

                    <div className="flex justify-between items-center my-4 border-t border-b border-white/10 py-3">
                      <div>
                        <span className="text-[9px] text-gray-500 uppercase block">Seat Assigned</span>
                        <strong className="text-white text-xs">{fanTicket.seatNumber}</strong>
                      </div>
                      <div>
                        <span className="text-[9px] text-gray-500 uppercase block">Best Entrance</span>
                        <strong className="text-white text-xs">{fanTicket.zone}</strong>
                      </div>
                    </div>

                    {/* QR Code Graphic */}
                    <div className="flex flex-col items-center py-2">
                      <div className="p-3 bg-white rounded-xl mb-2">
                        <svg className="w-24 h-24 text-black" viewBox="0 0 100 100">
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

                {/* Seat Finder & Routing wayfinder */}
                <div className="rounded-2xl border border-gray-800 bg-slate-900/60 p-4 shrink-0 flex flex-col">
                  <h4 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center space-x-1.5 text-cyan-400">
                    <Compass className="w-4 h-4" />
                    <span>Stadium Shortest-Path Wayfinder</span>
                  </h4>
                  
                  <div className="flex space-x-2 mb-3">
                    <input 
                      type="text" 
                      value={seatSection} 
                      onChange={(e) => setSeatSection(e.target.value)} 
                      placeholder="Seat Section (e.g. 102, 204)" 
                      className="flex-1 px-3 py-1.5 border border-gray-800 bg-slate-950 text-xs text-white rounded-lg focus:outline-none focus:border-cyan-500"
                    />
                    <button 
                      onClick={handleFindSeat}
                      className="px-3.5 py-1.5 rounded bg-cyan-500 text-black hover:bg-cyan-400 transition text-xs font-bold"
                    >
                      Find Seat
                    </button>
                  </div>

                  {navigationRoute ? (
                    <div className={`p-3 rounded-lg border text-[11px] space-y-2 ${navigationRoute.detour ? 'border-red-500 bg-red-950/20 text-red-200' : 'border-cyan-500/20 bg-cyan-950/10 text-gray-300'}`}>
                      <div className="flex justify-between items-center font-bold">
                        <span>Use entrance:</span>
                        <span className={`px-2 py-0.5 rounded border font-bold ${navigationRoute.detour ? 'bg-red-950 text-red-400 border-red-500' : 'bg-cyan-950 text-white border-cyan-500/20'}`}>
                          {navigationRoute.gate}
                        </span>
                      </div>
                      <p className="leading-relaxed flex items-start space-x-1">
                        <Navigation className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5 transform rotate-45" />
                        <span>{navigationRoute.path}</span>
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px] text-gray-500 leading-normal">Enter a section code to calculate the shortest visual path avoiding high congestion gates.</span>
                  )}
                </div>

                {/* Real-time Wait Queues */}
                <div className="rounded-2xl border border-gray-800 bg-slate-900/60 p-4 shrink-0">
                  <h4 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center space-x-1.5 text-emerald-400">
                    <Activity className="w-4 h-4" />
                    <span>Live facilities Queue Tracker</span>
                  </h4>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-center border-b border-gray-900 pb-2">
                      <span className="text-gray-400">Concessions (Hot Dogs & Beer)</span>
                      <strong className="text-white">{queueTimes.concessions} mins</strong>
                    </div>
                    <div className="flex justify-between items-center border-b border-gray-900 pb-2">
                      <span className="text-gray-400">Restrooms concourse B</span>
                      <strong className="text-white">{queueTimes.restrooms} mins</strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-400">Gate C Ingress Delay</span>
                      <strong className="text-white">{queueTimes.gateC} mins</strong>
                    </div>
                  </div>
                </div>

                {/* Support chatbot agent */}
                <div className="rounded-2xl border border-gray-800 bg-slate-900/60 p-4 shrink-0 flex flex-col h-60">
                  <h4 className="text-xs font-bold uppercase tracking-wider mb-2 flex items-center space-x-1.5 text-purple-400">
                    <MessageSquare className="w-4 h-4" />
                    <span>AI Assistant chatbot</span>
                  </h4>

                  {/* Chat messages list */}
                  <div className="flex-1 overflow-y-auto pr-1 space-y-2 mb-2 p-1 bg-slate-950 rounded-lg text-[10px]">
                    {chatMessages.map((m, idx) => (
                      <div key={idx} className={`p-2 rounded-lg max-w-[85%] leading-normal ${m.sender === 'user' ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/20 ml-auto' : 'bg-slate-900 text-gray-300 border border-gray-800'}`}>
                        {m.text}
                      </div>
                    ))}
                  </div>

                  {/* Chat input form */}
                  <form onSubmit={handleSendChatMessage} className="flex space-x-1.5 shrink-0">
                    <input 
                      type="text" 
                      value={chatInput} 
                      onChange={(e) => setChatInput(e.target.value)} 
                      placeholder="Ask helper chatbot..."
                      className="flex-1 px-3 py-1 border border-gray-800 bg-slate-950 text-[10px] text-white rounded-lg focus:outline-none focus:border-purple-500"
                    />
                    <button 
                      type="submit" 
                      className="px-2.5 py-1 rounded bg-purple-500 text-white hover:bg-purple-400 transition"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>

              </div>

              {/* Bottom bar indicator */}
              <div className="absolute bottom-1.5 left-1/2 transform -translate-x-1/2 w-32 h-1 bg-white rounded-full z-40"></div>
            </div>
            
          </div>
        )}

        {/* VIEW: TOURNAMENT HUB */}
        {view === 'organizer' && (
          <div className="flex-grow grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* COLUMN 1: SCHEDULER & PREDICTIVE ANALYTICS */}
            <div className="space-y-6 flex flex-col">
              
              {/* SCHEDULER FORM */}
              <div className="glass-panel p-6 rounded-xl h-fit">
                <h3 className="font-bold mb-4 flex items-center space-x-2 text-md text-amber-500">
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
                      placeholder="e.g. Strikers FC" 
                      className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500 transition" 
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
                      className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500 transition" 
                      required 
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Match Date & Time</label>
                    <input 
                      type="datetime-local" 
                      value={matchDate} 
                      onChange={(e) => setMatchDate(e.target.value)} 
                      className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500 transition" 
                      required 
                    />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 block mb-1">Expected Attendance</label>
                    <input 
                      type="number" 
                      value={matchAudience} 
                      onChange={(e) => setMatchAudience(Number(e.target.value))} 
                      className="w-full px-4 py-2 border border-gray-800 bg-slate-950 text-sm text-white rounded-lg focus:outline-none focus:border-amber-500 transition" 
                      required 
                    />
                  </div>
                  
                  <button 
                    type="submit" 
                    className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold transition text-sm flex items-center justify-center space-x-1.5"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                    <span>Schedule Match Event</span>
                  </button>
                </form>
              </div>

              {/* CAPACITY PREDICTIVE WARNING */}
              <div className="glass-panel p-6 rounded-xl flex-1 flex flex-col justify-between min-h-[180px]">
                <div>
                  <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-wider mb-2">Predictive Staffing planner</h4>
                  <p className="text-xs text-gray-400 leading-normal">
                    Enter expected attendance counts in scheduling form. StadiumOS predictive analysis calculates bottlenecks.
                  </p>
                </div>
                {capacityWarning ? (
                  <div className={`p-4 rounded-lg border text-xs leading-relaxed mt-4 ${capacityWarning.severity === 'high' ? 'border-red-500 bg-red-950/20 text-red-200' : 'border-cyan-500/20 bg-cyan-950/10 text-cyan-200'}`}>
                    {capacityWarning.advice}
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-gray-800 bg-slate-900/20 text-xs text-gray-500 leading-normal text-center mt-4">
                    Attendance forecasts optimal. Standard operations active.
                  </div>
                )}
              </div>
            </div>

            {/* COLUMN 2 & 3: SCHEDULES OVERVIEW & CHARTS */}
            <div className="lg:col-span-2 space-y-6 flex flex-col">
              
              {/* SCHEDULES OVERVIEW TABLE */}
              <div className="glass-panel p-6 rounded-xl flex-grow flex flex-col max-h-[300px]">
                <h3 className="font-bold mb-4 text-md">Matches Schedule Overview</h3>
                
                <div className="flex-1 overflow-y-auto">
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

              {/* OVERALL STADIUM ANALYTICS CHARTS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 flex-grow">
                
                {/* GATE DENSITY BARS */}
                <div className="glass-panel p-6 rounded-xl flex flex-col min-h-[220px]">
                  <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-wider mb-4">Gate density occupancy comparison</h4>
                  <div className="flex-1">
                    <Bar data={densityChartData} options={barChartOptions} />
                  </div>
                </div>

                {/* ATTENDANCE SHARE DOUGHNUT */}
                <div className="glass-panel p-6 rounded-xl flex flex-col min-h-[220px]">
                  <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-wider mb-4">Stands attendance distribution</h4>
                  <div className="flex-1 flex items-center justify-center">
                    <div className="w-[160px] h-[160px]">
                      <Doughnut data={attendanceDoughnutData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }} />
                    </div>
                    <div className="text-[10px] text-gray-400 space-y-1.5 ml-4">
                      <div className="flex items-center space-x-1">
                        <span className="w-2.5 h-2.5 bg-cyan-400 rounded-full"></span>
                        <span>Tier 1 (50%)</span>
                      </div>
                      <div className="flex items-center space-x-1">
                        <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full"></span>
                        <span>Tier 2 (30%)</span>
                      </div>
                      <div className="flex items-center space-x-1">
                        <span className="w-2.5 h-2.5 bg-amber-500 rounded-full"></span>
                        <span>Tier 3 (20%)</span>
                      </div>
                    </div>
                  </div>
                </div>

              </div>

            </div>

          </div>
        )}

      </main>

      {/* Footer */}
      <footer className="py-4 border-t border-gray-800 text-center text-xs text-gray-500">
        <span>StadiumOS AI Control System — Powered by Computer Vision & Predict Analytics</span>
      </footer>

      {/* Marker Defs for SVG arrows */}
      <svg className="absolute w-0 h-0">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="context-stroke" />
          </marker>
        </defs>
      </svg>

    </div>
  );
}
