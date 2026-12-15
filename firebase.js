import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyC0XGQHf4OFZKwUxUi-5REczsVkFPmQGT8",
  authDomain: "inter-mission-youth-camp-2026.firebaseapp.com",
  projectId: "inter-mission-youth-camp-2026",
  storageBucket: "inter-mission-youth-camp-2026.firebasestorage.app",
  messagingSenderId: "874747547067",
  appId: "1:874747547067:web:fff4a6937884706800889e"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});
