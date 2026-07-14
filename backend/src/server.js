import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'stadiumos_secret_key_12345';

// ==========================================
// DB Connection / Mock Fallback System
// ==========================================
let isMockDb = false;
const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/stadiumos';

mongoose.connect(mongoUri)
  .then(() => console.log('🟢 Connected to MongoDB'))
  .catch((err) => {
    console.warn('⚠️ MongoDB connection failed. Falling back to in-memory Mock Database.', err.message);
    isMockDb = true;
  });

// ==========================================
// In-Memory Data Store (For Fallback)
// ==========================================
const mockDb = {
  users: [],
  stadium: {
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
  },
  crowdAnalytics: [],
  alerts: [
    {
      alertId: 'alert_1',
      type: 'crowd',
      message: 'Gate D capacity approaching critical levels (98%).',
      location: 'Gate D',
      severity: 'high',
      status: 'active',
      createdAt: new Date()
    }
  ],
  matches: [
    {
      matchId: 'match_1',
      teamA: 'Strikers FC',
      teamB: 'United Giants',
      date: new Date(Date.now() + 86400000).toISOString(),
      venue: 'Metropolis Arena',
      expectedAudience: 42000,
      status: 'upcoming'
    },
    {
      matchId: 'match_2',
      teamA: 'Metro Tigers',
      teamB: 'City Panthers',
      date: new Date(Date.now() + 86400000 * 2).toISOString(),
      venue: 'Metropolis Arena',
      expectedAudience: 48000,
      status: 'upcoming'
    }
  ],
  tickets: [
    {
      ticketId: 'ticket_1',
      userId: 'mock_fan_id',
      matchId: 'match_1',
      seatNumber: 'Sec 102, Row G, Seat 12',
      zone: 'Gate C',
      qrCode: 'STADIUMOS-TICKET-SEC102-ROWG-SEAT12',
      status: 'active'
    }
  ]
};

// ==========================================
// Mongoose Models
// ==========================================
const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['admin', 'fan', 'organizer'], default: 'fan' },
  createdAt: { type: Date, default: Date.now }
});

const StadiumSchema = new mongoose.Schema({
  stadiumId: { type: String, required: true, unique: true },
  name: String,
  location: String,
  totalCapacity: Number,
  zones: [{
    zoneName: String,
    capacity: Number,
    currentCrowd: Number,
    status: { type: String, enum: ['safe', 'warning', 'critical'], default: 'safe' }
  }]
});

const CrowdAnalyticsSchema = new mongoose.Schema({
  analyticsId: String,
  stadiumId: String,
  zone: String,
  peopleCount: Number,
  densityPercentage: Number,
  status: String,
  timestamp: { type: Date, default: Date.now }
});

const AlertSchema = new mongoose.Schema({
  alertId: String,
  type: { type: String, enum: ['crowd', 'security', 'emergency'] },
  message: String,
  location: String,
  severity: { type: String, enum: ['low', 'medium', 'high'] },
  status: { type: String, enum: ['active', 'resolved'], default: 'active' },
  createdAt: { type: Date, default: Date.now }
});

const MatchSchema = new mongoose.Schema({
  matchId: String,
  teamA: String,
  teamB: String,
  date: Date,
  venue: String,
  expectedAudience: Number,
  status: { type: String, enum: ['upcoming', 'ongoing', 'completed'], default: 'upcoming' }
});

const TicketSchema = new mongoose.Schema({
  ticketId: String,
  userId: String,
  matchId: String,
  seatNumber: String,
  zone: String,
  qrCode: String,
  status: { type: String, enum: ['active', 'used', 'cancelled'], default: 'active' }
});

const User = mongoose.models.User || mongoose.model('User', UserSchema);
const Stadium = mongoose.models.Stadium || mongoose.model('Stadium', StadiumSchema);
const CrowdAnalytics = mongoose.models.CrowdAnalytics || mongoose.model('CrowdAnalytics', CrowdAnalyticsSchema);
const Alert = mongoose.models.Alert || mongoose.model('Alert', AlertSchema);
const Match = mongoose.models.Match || mongoose.model('Match', MatchSchema);
const Ticket = mongoose.models.Ticket || mongoose.model('Ticket', TicketSchema);

// Seed Initial Stadium Data if MongoDB is used
async function seedDatabase() {
  if (!isMockDb) {
    try {
      const count = await Stadium.countDocuments();
      if (count === 0) {
        await Stadium.create(mockDb.stadium);
        await Match.create(mockDb.matches);
        await Alert.create(mockDb.alerts);
        await Ticket.create(mockDb.tickets);
        console.log('🌱 Seeded default data to MongoDB.');
      }
    } catch (e) {
      console.error('Error seeding data', e);
    }
  }
}
setTimeout(seedDatabase, 2000);

// ==========================================
// Authentication Middleware
// ==========================================
const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ error: 'Access denied. No token provided.' });
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (ex) {
    res.status(400).json({ error: 'Invalid token.' });
  }
};

// ==========================================
// REST API ENDPOINTS
// ==========================================

// Auth Routes
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  if (isMockDb) {
    const existing = mockDb.users.find(u => u.email === email);
    if (existing) return res.status(400).json({ error: 'Email already exists' });
    const newUser = { _id: 'user_' + Date.now(), name, email, password: hashedPassword, role, createdAt: new Date() };
    mockDb.users.push(newUser);
    const token = jwt.sign({ id: newUser._id, role: newUser.role }, JWT_SECRET);
    return res.json({ token, user: { name, email, role } });
  } else {
    try {
      const existing = await User.findOne({ email });
      if (existing) return res.status(400).json({ error: 'Email already exists' });
      const newUser = await User.create({ name, email, password: hashedPassword, role });
      const token = jwt.sign({ id: newUser._id, role: newUser.role }, JWT_SECRET);
      return res.json({ token, user: { name, email, role } });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }

  if (isMockDb) {
    const user = mockDb.users.find(u => u.email === email);
    // Add default logins for test ease
    if (email === 'admin@stadiumos.ai' && password === 'admin123') {
      const token = jwt.sign({ id: 'admin_1', role: 'admin' }, JWT_SECRET);
      return res.json({ token, user: { name: 'Super Admin', email: 'admin@stadiumos.ai', role: 'admin' } });
    }
    if (email === 'fan@stadiumos.ai' && password === 'fan123') {
      const token = jwt.sign({ id: 'mock_fan_id', role: 'fan' }, JWT_SECRET);
      return res.json({ token, user: { name: 'John Doe', email: 'fan@stadiumos.ai', role: 'fan' } });
    }
    if (email === 'organizer@stadiumos.ai' && password === 'org123') {
      const token = jwt.sign({ id: 'org_1', role: 'organizer' }, JWT_SECRET);
      return res.json({ token, user: { name: 'Event Planner', email: 'organizer@stadiumos.ai', role: 'organizer' } });
    }

    if (!user) return res.status(400).json({ error: 'Invalid email or password' });
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.status(400).json({ error: 'Invalid email or password' });
    const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET);
    return res.json({ token, user: { name: user.name, email: user.email, role: user.role } });
  } else {
    try {
      const user = await User.findOne({ email });
      if (!user) {
        // Create defaults on the fly if needed for easy testing even with real Mongo
        if (email === 'admin@stadiumos.ai' && password === 'admin123') {
          const pass = await bcrypt.hash('admin123', 10);
          const u = await User.create({ name: 'Super Admin', email, password: pass, role: 'admin' });
          const token = jwt.sign({ id: u._id, role: u.role }, JWT_SECRET);
          return res.json({ token, user: { name: u.name, email, role: 'admin' } });
        }
        if (email === 'fan@stadiumos.ai' && password === 'fan123') {
          const pass = await bcrypt.hash('fan123', 10);
          const u = await User.create({ name: 'John Doe', email, password: pass, role: 'fan' });
          const token = jwt.sign({ id: u._id, role: u.role }, JWT_SECRET);
          return res.json({ token, user: { name: u.name, email, role: 'fan' } });
        }
        if (email === 'organizer@stadiumos.ai' && password === 'org123') {
          const pass = await bcrypt.hash('org123', 10);
          const u = await User.create({ name: 'Event Planner', email, password: pass, role: 'organizer' });
          const token = jwt.sign({ id: u._id, role: u.role }, JWT_SECRET);
          return res.json({ token, user: { name: u.name, email, role: 'organizer' } });
        }
        return res.status(400).json({ error: 'Invalid email or password' });
      }
      const isValid = await bcrypt.compare(password, user.password);
      if (!isValid) return res.status(400).json({ error: 'Invalid email or password' });
      const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET);
      return res.json({ token, user: { name: user.name, email: user.email, role: user.role } });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
});

// Stadium & Zones Routes
app.get('/api/stadium', async (req, res) => {
  if (isMockDb) {
    return res.json(mockDb.stadium);
  } else {
    try {
      const stadium = await Stadium.findOne({ stadiumId: 'stadium_1' });
      return res.json(stadium || mockDb.stadium);
    } catch (e) {
      return res.json(mockDb.stadium);
    }
  }
});

// Alerts Routes
app.get('/api/alerts', async (req, res) => {
  if (isMockDb) {
    return res.json(mockDb.alerts);
  } else {
    try {
      const alerts = await Alert.find().sort({ createdAt: -1 });
      return res.json(alerts);
    } catch (e) {
      return res.json(mockDb.alerts);
    }
  }
});

app.post('/api/alerts', async (req, res) => {
  const alertData = {
    alertId: 'alert_' + Date.now(),
    type: req.body.type || 'crowd',
    message: req.body.message,
    location: req.body.location,
    severity: req.body.severity || 'low',
    status: 'active',
    createdAt: new Date()
  };

  if (isMockDb) {
    mockDb.alerts.unshift(alertData);
  } else {
    try {
      await Alert.create(alertData);
    } catch (e) {
      mockDb.alerts.unshift(alertData);
    }
  }
  io.emit('new-alert', alertData);
  res.json(alertData);
});

app.post('/api/alerts/resolve', async (req, res) => {
  const { alertId } = req.body;
  if (isMockDb) {
    const alert = mockDb.alerts.find(a => a.alertId === alertId);
    if (alert) {
      alert.status = 'resolved';
      // Reroute simulation: reduce target gate crowd, increase nearby gates (E and F)
      const gateName = alert.location;
      const zone = mockDb.stadium.zones.find(z => z.zoneName === gateName);
      if (zone) {
        const shifted = Math.floor(zone.currentCrowd * 0.55);
        zone.currentCrowd = Math.max(1000, zone.currentCrowd - shifted);
        zone.status = 'safe';

        // Distribute to Gate E and F
        const gateE = mockDb.stadium.zones.find(z => z.zoneName === 'Gate E');
        const gateF = mockDb.stadium.zones.find(z => z.zoneName === 'Gate F');
        if (gateE) gateE.currentCrowd = Math.min(gateE.capacity, gateE.currentCrowd + Math.floor(shifted * 0.5));
        if (gateF) gateF.currentCrowd = Math.min(gateF.capacity, gateF.currentCrowd + Math.floor(shifted * 0.5));
      }
      io.emit('stadium-update', mockDb.stadium);
      io.emit('alert-resolved', alertId);
    }
    return res.json({ success: true, alerts: mockDb.alerts });
  } else {
    try {
      const alert = await Alert.findOne({ alertId });
      if (alert) {
        alert.status = 'resolved';
        await alert.save();

        const stadium = await Stadium.findOne({ stadiumId: 'stadium_1' });
        if (stadium) {
          const zone = stadium.zones.find(z => z.zoneName === alert.location);
          if (zone) {
            const shifted = Math.floor(zone.currentCrowd * 0.55);
            zone.currentCrowd = Math.max(1000, zone.currentCrowd - shifted);
            zone.status = 'safe';

            const gateE = stadium.zones.find(z => z.zoneName === 'Gate E');
            const gateF = stadium.zones.find(z => z.zoneName === 'Gate F');
            if (gateE) gateE.currentCrowd = Math.min(gateE.capacity, gateE.currentCrowd + Math.floor(shifted * 0.5));
            if (gateF) gateF.currentCrowd = Math.min(gateF.capacity, gateF.currentCrowd + Math.floor(shifted * 0.5));

            await stadium.save();
            io.emit('stadium-update', stadium);
          }
        }
        io.emit('alert-resolved', alertId);
      }
      const alerts = await Alert.find().sort({ createdAt: -1 });
      return res.json({ success: true, alerts });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }
});

// Tournament / Match Routes
app.get('/api/matches', async (req, res) => {
  if (isMockDb) {
    return res.json(mockDb.matches);
  } else {
    try {
      const matches = await Match.find().sort({ date: 1 });
      return res.json(matches);
    } catch (e) {
      return res.json(mockDb.matches);
    }
  }
});

app.post('/api/matches', async (req, res) => {
  const { teamA, teamB, date, venue, expectedAudience } = req.body;
  const matchData = {
    matchId: 'match_' + Date.now(),
    teamA,
    teamB,
    date,
    venue,
    expectedAudience: Number(expectedAudience),
    status: 'upcoming'
  };

  if (isMockDb) {
    mockDb.matches.push(matchData);
  } else {
    try {
      await Match.create(matchData);
    } catch (e) {
      mockDb.matches.push(matchData);
    }
  }
  io.emit('new-match', matchData);
  res.json(matchData);
});

app.post('/api/matches/status', async (req, res) => {
  const { matchId, status } = req.body;
  if (isMockDb) {
    const match = mockDb.matches.find(m => m.matchId === matchId);
    if (match) {
      match.status = status;
      io.emit('match-status-updated', { matchId, status });
      
      // If status is 'ongoing', simulate crowd increase
      if (status === 'ongoing') {
        mockDb.stadium.zones.forEach(z => {
          z.currentCrowd = Math.floor(z.capacity * (0.65 + Math.random() * 0.28));
          z.status = z.currentCrowd > z.capacity * 0.95 ? 'critical' : (z.currentCrowd > z.capacity * 0.85 ? 'warning' : 'safe');
        });
        io.emit('stadium-update', mockDb.stadium);
      } else if (status === 'completed') {
        // Empty stadium
        mockDb.stadium.zones.forEach(z => {
          z.currentCrowd = Math.floor(z.capacity * (0.05 + Math.random() * 0.1));
          z.status = 'safe';
        });
        io.emit('stadium-update', mockDb.stadium);
      }
      return res.json({ success: true, match });
    }
    return res.status(404).json({ error: 'Match not found' });
  } else {
    try {
      const match = await Match.findOne({ matchId });
      if (match) {
        match.status = status;
        await match.save();
        io.emit('match-status-updated', { matchId, status });

        if (status === 'ongoing') {
          const stadium = await Stadium.findOne({ stadiumId: 'stadium_1' });
          if (stadium) {
            stadium.zones.forEach(z => {
              z.currentCrowd = Math.floor(z.capacity * (0.65 + Math.random() * 0.28));
              z.status = z.currentCrowd > z.capacity * 0.95 ? 'critical' : (z.currentCrowd > z.capacity * 0.85 ? 'warning' : 'safe');
            });
            await stadium.save();
            io.emit('stadium-update', stadium);
          }
        } else if (status === 'completed') {
          const stadium = await Stadium.findOne({ stadiumId: 'stadium_1' });
          if (stadium) {
            stadium.zones.forEach(z => {
              z.currentCrowd = Math.floor(z.capacity * (0.05 + Math.random() * 0.1));
              z.status = 'safe';
            });
            await stadium.save();
            io.emit('stadium-update', stadium);
          }
        }
        return res.json({ success: true, match });
      }
      return res.status(404).json({ error: 'Match not found' });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }
});

// Tickets Routing
app.get('/api/tickets/:userId', async (req, res) => {
  const { userId } = req.params;
  if (isMockDb) {
    const userTickets = mockDb.tickets.filter(t => t.userId === userId);
    return res.json(userTickets);
  } else {
    try {
      const userTickets = await Ticket.find({ userId });
      return res.json(userTickets.length > 0 ? userTickets : mockDb.tickets);
    } catch (e) {
      return res.json(mockDb.tickets);
    }
  }
});

app.post('/api/tickets', async (req, res) => {
  const { userId, matchId, seatNumber, zone } = req.body;
  const ticketData = {
    ticketId: 'ticket_' + Date.now(),
    userId,
    matchId,
    seatNumber,
    zone,
    qrCode: `STADIUMOS-TICKET-${matchId}-${seatNumber.replace(/[^a-zA-Z0-9]/g, '')}`,
    status: 'active'
  };

  if (isMockDb) {
    mockDb.tickets.push(ticketData);
  } else {
    try {
      await Ticket.create(ticketData);
    } catch (e) {
      mockDb.tickets.push(ticketData);
    }
  }
  res.json(ticketData);
});

// Predictions Ingress Route
app.get('/api/predictions', (req, res) => {
  const actualFlow = [120, 180, 240, 310, 390, 450, 520, 580, 610, 590, 420, 310];
  const predictedFlow = [130, 175, 250, 300, 380, 460, 510, 570, 630, 600, 450, 350];
  const labels = ['-60m', '-50m', '-40m', '-30m', '-20m', '-10m', 'Now', '+10m', '+20m', '+30m', '+40m', '+50m'];
  res.json({ actualFlow, predictedFlow, labels });
});

// AI Simulation POST route
app.post('/api/ai-crowd-update', async (req, res) => {
  const data = req.body;
  if (!data || !data.zones) {
    return res.status(400).json({ error: 'Invalid payload' });
  }

  if (isMockDb) {
    data.zones.forEach(zoneUpdate => {
      const zone = mockDb.stadium.zones.find(z => z.zoneName === zoneUpdate.zoneName);
      if (zone) {
        zone.currentCrowd = zoneUpdate.count;
        zone.status = zoneUpdate.status;
      }
    });
    io.emit('stadium-update', mockDb.stadium);
  } else {
    try {
      const stadium = await Stadium.findOne({ stadiumId: 'stadium_1' });
      if (stadium) {
        data.zones.forEach(zoneUpdate => {
          const zone = stadium.zones.find(z => z.zoneName === zoneUpdate.zoneName);
          if (zone) {
            zone.currentCrowd = zoneUpdate.count;
            zone.status = zoneUpdate.status;
          }
        });
        await stadium.save();
        io.emit('stadium-update', stadium);
      }
    } catch (e) {
      console.error('REST AI update DB error:', e.message);
    }
  }

  io.emit('live-cctv-analysis', data.cctvData);
  res.json({ success: true });
});

// ==========================================
// SOCKET.IO REAL-TIME ROUTING
// ==========================================
io.on('connection', (socket) => {
  console.log('⚡ Client connected:', socket.id);

  // Send current state
  socket.emit('stadium-update', isMockDb ? mockDb.stadium : null);

  // AI feed coordinate mapping listener
  socket.on('ai-crowd-update', async (data) => {
    // data shape: { stadiumId, zones: { zoneName, count, density, status } }
    console.log('🤖 AI Update Received:', data.zones.length, 'zones');

    if (isMockDb) {
      data.zones.forEach(zoneUpdate => {
        const zone = mockDb.stadium.zones.find(z => z.zoneName === zoneUpdate.zoneName);
        if (zone) {
          zone.currentCrowd = zoneUpdate.count;
          zone.status = zoneUpdate.status;
        }
      });
      io.emit('stadium-update', mockDb.stadium);
    } else {
      try {
        const stadium = await Stadium.findOne({ stadiumId: 'stadium_1' });
        if (stadium) {
          data.zones.forEach(zoneUpdate => {
            const zone = stadium.zones.find(z => z.zoneName === zoneUpdate.zoneName);
            if (zone) {
              zone.currentCrowd = zoneUpdate.count;
              zone.status = zoneUpdate.status;
            }
          });
          await stadium.save();
          io.emit('stadium-update', stadium);
        }
      } catch (e) {
        console.error('Socket DB update error:', e.message);
      }
    }

    // Broadcast CCTV frame bounding box coordinates
    io.emit('live-cctv-analysis', data.cctvData);
  });

  socket.on('disconnect', () => {
    console.log('❌ Client disconnected:', socket.id);
  });
});

httpServer.listen(PORT, () => {
  console.log(`🚀 StadiumOS AI Backend running on http://localhost:${PORT}`);
});
