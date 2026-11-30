<script setup>
// แผนที่ OpenStreetMap: คลิกเพื่อปักหมุดบ้าน แสดงวงรัศมี Geofence และตำแหน่งสมาชิก
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const props = defineProps({ lat: Number, lng: Number, radius: { type: Number, default: 150 }, editable: Boolean, height: { type: Number, default: 380 }, markers: { type: Array, default: () => [] } });
const emit = defineEmits(['pick']);
const el = ref(null);
let map; let pin; let circle; let layer;

const pinIcon = L.divIcon({ className: '', html: '<div class="map-pin"><i class="mdi mdi-home"></i></div>', iconSize: [34, 34], iconAnchor: [17, 34] });
function draw() {
  if (!map || props.lat == null) return;
  const ll = [props.lat, props.lng];
  if (!pin) pin = L.marker(ll, { icon: pinIcon }).addTo(map); else pin.setLatLng(ll);
  if (!circle) circle = L.circle(ll, { radius: props.radius, color: '#ff6a3d', weight: 2, fillOpacity: 0.12 }).addTo(map);
  else { circle.setLatLng(ll); circle.setRadius(props.radius); }
  layer.clearLayers();
  for (const m of props.markers) L.circleMarker([m.lat, m.lng], { radius: 7, color: '#6cb6ff', fillOpacity: 0.9 }).bindTooltip(m.label).addTo(layer);
}
onMounted(() => {
  const c = props.lat != null ? [props.lat, props.lng] : [13.7563, 100.5018];
  map = L.map(el.value, { zoomControl: true }).setView(c, props.lat != null ? 16 : 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  layer = L.layerGroup().addTo(map);
  if (props.editable) map.on('click', (e) => emit('pick', { lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) }));
  draw();
});
watch(() => [props.lat, props.lng, props.radius, props.markers], () => { draw(); if (props.lat != null && map) map.panTo([props.lat, props.lng]); }, { deep: true });
onBeforeUnmount(() => map?.remove());
</script>
<template><div ref="el" :style="{ height: `${height}px`, borderRadius: '14px', overflow: 'hidden', zIndex: 0 }" /></template>
