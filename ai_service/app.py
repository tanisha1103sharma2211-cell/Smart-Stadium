import time
import json
import random
import threading
from urllib import request, error

BACKEND_URL = "http://localhost:3001"

# Bounding box animation states for 4 feeds
camera_feeds = {
    "feed_A": [{"id": i, "x": random.randint(50, 500), "y": random.randint(50, 400), "w": 40, "h": 80, "vx": random.choice([-2, -1, 1, 2]), "vy": random.choice([-2, -1, 1, 2])} for i in range(12)],
    "feed_B": [{"id": i+20, "x": random.randint(50, 500), "y": random.randint(50, 400), "w": 40, "h": 80, "vx": random.choice([-2, -1, 1, 2]), "vy": random.choice([-2, -1, 1, 2])} for i in range(24)],
    "feed_C": [{"id": i+50, "x": random.randint(50, 500), "y": random.randint(50, 400), "w": 40, "h": 80, "vx": random.choice([-2, -1, 1, 2]), "vy": random.choice([-2, -1, 1, 2])} for i in range(10)],
    "feed_D": [{"id": i+80, "x": random.randint(50, 500), "y": random.randint(50, 400), "w": 40, "h": 80, "vx": random.choice([-2, -1, 1, 2]), "vy": random.choice([-2, -1, 1, 2])} for i in range(16)]
}

def update_feed_boxes(feed_name):
    """Animate bounding boxes for a specific feed."""
    boxes = camera_feeds[feed_name]
    for box in boxes:
        box["x"] += box["vx"]
        box["y"] += box["vy"]
        if box["x"] < 25 or box["x"] > 575:
            box["vx"] *= -1
        if box["y"] < 25 or box["y"] > 375:
            box["vy"] *= -1
    return [{"id": b["id"], "class": "person", "box": [b["x"], b["y"], b["w"], b["h"]], "confidence": round(random.uniform(0.78, 0.98), 2)} for b in boxes]

def post_to_backend(endpoint, data):
    """Utility to perform a POST request using built-in urllib."""
    url = f"{BACKEND_URL}{endpoint}"
    req_data = json.dumps(data).encode("utf-8")
    req = request.Request(url, data=req_data, headers={"Content-Type": "application/json"})
    try:
        with request.urlopen(req) as res:
            return res.read()
    except error.URLError as e:
        pass
    return None

def fetch_from_backend(endpoint):
    """Utility to perform a GET request using built-in urllib."""
    url = f"{BACKEND_URL}{endpoint}"
    try:
        with request.urlopen(url) as res:
            return json.loads(res.read().decode("utf-8"))
    except Exception:
        pass
    return None

# Global simulation control variables
gate_d_resolved = False
alert_sent = False
active_incident = None
active_incident_posted = False

def ai_simulation_loop():
    global gate_d_resolved, alert_sent, active_incident, active_incident_posted
    print("AI Simulation Thread Started.")
    
    # Wait for backend to spin up
    time.sleep(5)
    
    while True:
        try:
            # 1. Check if backend resolved the alerts
            backend_alerts = fetch_from_backend("/api/alerts")
            active_alerts = []
            if backend_alerts:
                active_alerts = [a for a in backend_alerts if a.get("status") == "active"]
            
            # Check if default Gate D alert was resolved
            stadium_info = fetch_from_backend("/api/stadium")
            if stadium_info and "zones" in stadium_info:
                gate_d = next((z for z in stadium_info["zones"] if z["zoneName"] == "Gate D"), None)
                if gate_d and gate_d["currentCrowd"] < 5000:
                    gate_d_resolved = True
                else:
                    gate_d_resolved = False

            # Reset custom incident flags if resolved from backend
            if active_incident_posted:
                has_active_custom = False
                for a in active_alerts:
                    if a.get("location") == active_incident.get("location") and a.get("type") == active_incident.get("type"):
                        has_active_custom = True
                        break
                if not has_active_custom:
                    # Incident cleared
                    active_incident = None
                    active_incident_posted = False

            # 2. Inject active custom incident if loaded
            if active_incident and not active_incident_posted:
                post_to_backend("/api/alerts", active_incident)
                active_incident_posted = True
                
                # Make the matching zone show critical behavior
                zone_name = active_incident.get("location")
                if zone_name and stadium_info and "zones" in stadium_info:
                    # Trigger crowd swell on that zone
                    zones_payload = []
                    for z in stadium_info["zones"]:
                        c_count = z["currentCrowd"]
                        c_status = z["status"]
                        if z["zoneName"] == zone_name:
                            c_count = int(z["capacity"] * 0.97)
                            c_status = "critical"
                        zones_payload.append({
                            "zoneName": z["zoneName"],
                            "count": c_count,
                            "density": round((c_count / z["capacity"]) * 100, 2),
                            "status": c_status
                        })
                    post_to_backend("/api/ai-crowd-update", {
                        "stadiumId": "stadium_1",
                        "zones": zones_payload,
                        "cctvData": {
                            "feed_A": update_feed_boxes("feed_A"),
                            "feed_B": update_feed_boxes("feed_B"),
                            "feed_C": update_feed_boxes("feed_C"),
                            "feed_D": update_feed_boxes("feed_D")
                        }
                    })

            # 3. Standard simulation logic
            if gate_d_resolved:
                # Crowd has rerouted to Gates E and F
                crowd_levels = {
                    "Gate A": 1200 + random.randint(-15, 15),
                    "Gate B": 3400 + random.randint(-30, 30),
                    "Gate C": 7200 + random.randint(-40, 40),
                    "Gate D": 3200 + random.randint(-20, 20),
                    "Gate E": min(9000, 5200 + random.randint(80, 150)),
                    "Gate F": min(9000, 6800 + random.randint(90, 160))
                }
                alert_sent = False
            else:
                # Overcrowding scenario active
                crowd_levels = {
                    "Gate A": 1200 + random.randint(-15, 15),
                    "Gate B": 3400 + random.randint(-30, 30),
                    "Gate C": 7200 + random.randint(-40, 40),
                    "Gate D": min(8000, 7860 + random.randint(5, 15)),
                    "Gate E": 2500 + random.randint(-20, 20),
                    "Gate F": 4100 + random.randint(-20, 20)
                }
                
                # Check for triggering overcrowding alerts
                if crowd_levels["Gate D"] >= 7870 and not alert_sent:
                    alert_payload = {
                        "type": "crowd",
                        "message": "AI WARNING: Gate D is experiencing heavy congestion (98.5% capacity). Immediate rerouting to Gate E & F recommended.",
                        "location": "Gate D",
                        "severity": "high"
                    }
                    post_to_backend("/api/alerts", alert_payload)
                    alert_sent = True

            # If a custom incident is forcing a zone, overwrite it
            if active_incident and active_incident_posted:
                target_loc = active_incident.get("location")
                if target_loc in crowd_levels:
                    # Force critical crowd count
                    cap = 9000 if "E" in target_loc or "F" in target_loc else 8000
                    crowd_levels[target_loc] = int(cap * 0.98)

            # 4. Assemble JSON Payload for crowd update
            zones_payload = []
            for zone_name, count in crowd_levels.items():
                capacity = 9000 if "E" in zone_name or "F" in zone_name else 8000
                density = round((count / capacity) * 100, 2)
                status = "safe"
                if density >= 95:
                    status = "critical"
                elif density >= 85:
                    status = "warning"
                    
                zones_payload.append({
                    "zoneName": zone_name,
                    "count": count,
                    "density": density,
                    "status": status
                })

            # Assemble CCTV camera bounding box sets
            cctv_payload = {
                "feed_A": update_feed_boxes("feed_A"),
                "feed_B": update_feed_boxes("feed_B"),
                "feed_C": update_feed_boxes("feed_C"),
                "feed_D": update_feed_boxes("feed_D")
            }

            payload = {
                "stadiumId": "stadium_1",
                "zones": zones_payload,
                "cctvData": cctv_payload
            }

            # 5. POST data to Backend
            post_to_backend("/api/ai-crowd-update", payload)

        except Exception as e:
            print("Simulation Loop Exception:", e)

        time.sleep(1.5)

if __name__ == "__main__":
    # Start the simulation thread
    sim_thread = threading.Thread(target=ai_simulation_loop, daemon=True)
    sim_thread.start()

    # Create a minimal HTTP status server to support incident injection and status requests
    from http.server import HTTPServer, BaseHTTPRequestHandler
    
    class StatusHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/":
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                status_info = {
                    "service": "StadiumOS AI Service",
                    "status": "online",
                    "model": "YOLOv8 + OpenCV Simulation",
                    "simulated_gates": 6,
                    "active_cctv_feeds": 4,
                    "active_incident": active_incident
                }
                self.wfile.write(json.dumps(status_info).encode("utf-8"))
            else:
                self.send_response(404)
                self.end_headers()

        def do_POST(self):
            if self.path == "/inject-incident":
                content_length = int(self.headers['Content-Length'])
                post_data = self.rfile.read(content_length)
                try:
                    payload = json.loads(post_data.decode('utf-8'))
                    global active_incident, active_incident_posted
                    active_incident = {
                        "type": payload.get("type", "security"),
                        "message": payload.get("message", "AI Warning Alert"),
                        "location": payload.get("location", "Gate B"),
                        "severity": payload.get("severity", "high")
                    }
                    active_incident_posted = False  # triggers post in loop
                    
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({"success": True, "incident": active_incident}).encode("utf-8"))
                except Exception as e:
                    self.send_response(400)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({"error": str(e)}).encode("utf-8"))
            else:
                self.send_response(404)
                self.end_headers()

    print("AI Service running on http://localhost:5000")
    server = HTTPServer(("localhost", 5000), StatusHandler)
    server.serve_forever()
