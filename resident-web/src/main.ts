import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import vuetify from './plugins/vuetify';
import './styles/main.css';
import { useAuthStore } from './stores/auth';

const app = createApp(App);
app.use(createPinia());
useAuthStore().init();
app.use(router);
app.use(vuetify);
app.mount('#app');
