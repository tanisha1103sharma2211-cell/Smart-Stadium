import time
import json
import random
import threading
from urllib import request, error

BACKEND_URL = "http://localhost:3001"

# Bounding box animation states
cctv_boxes = [
    {"id": i, "x": random.randint(50, 500), "y": random.randint(50, 400), "w": 40, "h": 80, "vx": random.choice([-2, -1, 1, 2]), "vy": random.choice([-2, -1, 1, 2])}
    for i in range(12)
]

def update_bounding_boxes():
    """Animate the mock YOLO bounding boxes inside a 640x480 frame."""
    for box in cctv_boxes:
        box["x"] += box["vx"]
        box["y"] += box["vy"]
        
        # Bounce off boundaries
        if box["x"] < 20 or box["x"] > 580:
            box["vx"] *= -1
        if box["y"] < 20 or box["y"] > 380:
            box["vy"] *= -1
            
    return [{"id": b["id"], "class": "person", "box": [b["x"], b["y"], b["w"], b["h"]], "confidence": round(random.uniform(0.75, 0.98), 2)} for b in cctv_boxes]

def post_to_backend(endpoint, data):
    """Utility to perform a POST request using built-in urllib to avoid external dependencies."""
    url = f"{BACKEND_URL}{endpoint}"
    req_data = json.dumps(data).encode("utf-8")
    req = request.Request(url, data=req_data, headers={"Content-Type": "application/json"})
    try:
        with request.urlopen(req) as res:
            return res.read()
    except error.URLError as e:
        # Gracefully handle server offline states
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

# Simulation variables
gate_d_resolved = False
alert_sent = False

def ai_simulation_loop():
    global gate_d_resolved, alert_sent
    print("AI Simulation Thread Started.")
    
    # Wait for backend to spin up
    time.sleep(5)
    
    while True:
        try:
            # 1. Fetch current status of Gates to check if Admin took reroute actions
            stadium_info = fetch_from_backend("/api/stadium")
            
            gate_d_count = 7850
            if stadium_info and "zones" in stadium_info:
                gate_d = next((z for z in stadium_info["zones"] if z["zoneName"] == "Gate D"), None)
                if gate_d:
                    if gate_d["currentCrowd"] < 5000:
                        gate_d_resolved = True
                    else:
                        gate_d_resolved = False
                        
            # 2. Compute crowd levels based on simulation status
            if gate_d_resolved:
                # Crowd has rerouted to Gates E and F
                crowd_levels = {
                    "Gate A": 1200 + random.randint(-15, 15),
                    "Gate B": 3400 + random.randint(-30, 30),
                    "Gate C": 7200 + random.randint(-40, 40),
                    "Gate D": 3200 + random.randint(-20, 20),
                    "Gate E": 4900 + random.randint(80, 150),
                    "Gate F": 6300 + random.randint(90, 160)
                }
                alert_sent = False # reset alert trigger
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
                
                # Check for triggering overcrowding alerts (Gate D limit is 8000, threshold at 7900)
                if crowd_levels["Gate D"] >= 7870 and not alert_sent:
                    alert_payload = {
                        "type": "crowd",
                        "message": "AI WARNING: Gate D is experiencing heavy congestion (98.5% capacity). Immediate rerouting to Gate E & F recommended.",
                        "location": "Gate D",
                        "severity": "high"
                    }
                    post_to_backend("/api/alerts", alert_payload)
                    alert_sent = True

            # 3. Assemble JSON Payload for crowd update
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

            # 4. Generate Animated bounding boxes for live CCTV stream feeds
            cctv_data = {
                "feed_A": update_bounding_boxes(),
                "feed_B": [{"id": i+100, "class": "person", "box": [random.randint(50,550), random.randint(50,380), 35, 75], "confidence": 0.9} for i in range(5)]
            }

            payload = {
                "stadiumId": "stadium_1",
                "zones": zones_payload,
                "cctvData": cctv_data
            }

            # 5. POST data to Backend
            post_to_backend("/api/ai-crowd-update", payload)

        except Exception as e:
            print("Simulation Loop Exception:", e)

        time.sleep(1.5) # Update frequency 1.5 seconds

if __name__ == "__main__":
    # Start the simulation thread
    sim_thread = threading.Thread(target=ai_simulation_loop, daemon=True)
    sim_thread.start()

    # Create a minimal HTTP status server to satisfy the AI Service requirement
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
                    "active_cctv_feeds": 2
                }
                self.wfile.write(json.dumps(status_info).encode("utf-8"))
            else:
                self.send_response(404)
                self.end_headers()

    print("AI Service running on http://localhost:5000")
    server = HTTPServer(("localhost", 5000), StatusHandler)
    server.serve_forever()
