<script setup>
// แผนที่ OpenStreetMap: คลิกเพื่อปักหมุด (ลากหมุดเพื่อขยับได้) แสดงวงรัศมี Geofence และตำแหน่งสมาชิก
// radius = 0 = ไม่แสดงวงรัศมี (เช่น ตำแหน่งโครงการ)
// locked = แผนที่ดูอย่างเดียว: ลาก/ซูม/คลิกไม่ได้ (ใช้เป็นภาพตัวอย่างตำแหน่ง)
// gmaps = เปิด Google Maps ที่ตำแหน่งหมุด: แก้ไม่ได้ → คลิกตรงไหนของแผนที่ก็เปิด · แก้ได้ → มีปุ่มมุมขวาบน (คลิกแผนที่ยังใช้ปักหมุด)
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const props = defineProps({
  lat: Number, lng: Number,
  radius: { type: Number, default: 150 },
  editable: Boolean,
  locked: Boolean,
  height: { type: Number, default: 380 },
  markers: { type: Array, default: () => [] },
  gmaps: Boolean,
  zoom: { type: Number, default: 16 }, // ระดับซูมตอนเปิด (มีตำแหน่งแล้ว)
});
const emit = defineEmits(['pick']);
const el = ref(null);
let map; let pin; let circle; let layer; let resizeObs;

const pinIcon = L.divIcon({ className: '', html: '<div class="map-pin"><i class="mdi mdi-home"></i></div>', iconSize: [34, 34], iconAnchor: [17, 34] });
const round6 = (n) => +Number(n).toFixed(6);
const canEdit = () => props.editable && !props.locked;
const pick = (lat, lng) => emit('pick', { lat: round6(lat), lng: round6(lng) });
function openGmaps() {
  if (props.lat == null || props.lng == null) return;
  window.open(`https://www.google.com/maps/search/?api=1&query=${props.lat},${props.lng}`, '_blank', 'noopener');
}

function draw() {
  if (!map) return;
  if (props.lat == null || props.lng == null) { // ไม่มีตำแหน่ง: เอาหมุดออก
    pin?.remove(); pin = null; circle?.remove(); circle = null;
  } else {
    const ll = [props.lat, props.lng];
    if (!pin) {
      pin = L.marker(ll, { icon: pinIcon, draggable: canEdit(), interactive: !props.locked }).addTo(map);
      pin.on('dragend', () => { const p = pin.getLatLng(); pick(p.lat, p.lng); });
    } else pin.setLatLng(ll);
    if (props.radius > 0) {
      if (!circle) circle = L.circle(ll, { radius: props.radius, color: '#ff6a3d', weight: 2, fillOpacity: 0.12, interactive: !props.locked }).addTo(map);
      else { circle.setLatLng(ll); circle.setRadius(props.radius); }
    } else { circle?.remove(); circle = null; }
  }
  layer.clearLayers();
  for (const m of props.markers) L.circleMarker([m.lat, m.lng], { radius: 7, color: '#6cb6ff', fillOpacity: 0.9 }).bindTooltip(m.label).addTo(layer);
}

onMounted(() => {
  const c = props.lat != null ? [props.lat, props.lng] : [13.7563, 100.5018];
  const lockOpts = props.locked
    ? { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false, tap: false }
    : { zoomControl: true };
  map = L.map(el.value, lockOpts).setView(c, props.lat != null ? props.zoom : 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  layer = L.layerGroup().addTo(map);
  if (canEdit()) map.on('click', (e) => pick(e.latlng.lat, e.latlng.lng));
  else if (props.gmaps) { map.on('click', openGmaps); el.value.style.cursor = 'pointer'; el.value.title = 'กดเพื่อเปิดใน Google Maps'; }
  draw();
  // อยู่ใน dialog/แท็บที่ขนาดเปลี่ยนตอนเปิด: ให้ Leaflet คำนวณขนาดใหม่ ไม่งั้นแผนที่จะแสดงไม่เต็มกรอบ
  resizeObs = new ResizeObserver(() => map?.invalidateSize());
  resizeObs.observe(el.value);
});
watch(() => [props.lat, props.lng, props.radius, props.markers], () => {
  draw();
  if (props.lat != null && map) props.locked ? map.setView([props.lat, props.lng], props.zoom) : map.panTo([props.lat, props.lng]);
}, { deep: true });
onBeforeUnmount(() => { resizeObs?.disconnect(); map?.remove(); });
</script>

<template>
  <div style="position: relative">
    <div ref="el" :style="{ height: `${height}px`, borderRadius: '14px', overflow: 'hidden', zIndex: 0 }" />
    <v-btn v-if="gmaps && lat != null" class="gmaps-btn" size="small" variant="elevated" color="surface" prepend-icon="mdi-google-maps" @click.stop="openGmaps">เปิดใน Google Maps</v-btn>
  </div>
</template>
<style scoped>
.gmaps-btn { position: absolute; top: 10px; right: 10px; z-index: 500; }
</style>
