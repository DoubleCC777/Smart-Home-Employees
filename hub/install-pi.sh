#!/usr/bin/env bash
# ติดตั้งกล่องฮับบน Raspberry Pi / มินิพีซี Linux (Debian/Ubuntu/Raspberry Pi OS)
# ใช้: curl -fsSL https://raw.githubusercontent.com/SharkBoys2000/Smarthome/main/hub/install-pi.sh | sudo bash
set -euo pipefail
SERVER="${HUB_SERVER:-https://smarthome-i6hs.onrender.com}"
DIR=/opt/smarthome-hub
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  echo "ติดตั้ง Node.js 20…"
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
mkdir -p "$DIR"
for f in hub.js drivers.js package.json; do
  curl -fsSL "https://raw.githubusercontent.com/SharkBoys2000/Smarthome/main/hub/$f" -o "$DIR/$f"
done
id -u smarthome-hub >/dev/null 2>&1 || useradd --system --home "$DIR" --shell /usr/sbin/nologin smarthome-hub
chown -R smarthome-hub "$DIR"
cat >/etc/systemd/system/smarthome-hub.service <<UNIT
[Unit]
Description=Smart Home hub (ค้นหาอุปกรณ์ใน WiFi บ้าน + รับคำสั่งจากเว็บ)
After=network-online.target
Wants=network-online.target

[Service]
User=smarthome-hub
WorkingDirectory=$DIR
Environment=HUB_SERVER=$SERVER
Environment=HUB_DATA=$DIR/hub-data.json
ExecStart=$(command -v node) $DIR/hub.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now smarthome-hub
sleep 4
IP=$(hostname -I | awk '{print $1}')
echo
echo "✅ ติดตั้งแล้ว — เปิด http://$IP:8780 เพื่อดูรหัสจับคู่ (หรือ: journalctl -u smarthome-hub -n 20)"
