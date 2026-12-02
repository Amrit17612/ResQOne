import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyAiKIGxQv-Jur_iPB7Lzb6Pyu30BGnQPWA',
  authDomain: 'resqone-65503.firebaseapp.com',
  projectId: 'resqone-65503',
  storageBucket: 'resqone-65503.firebasestorage.app',
  messagingSenderId: '680965557482',
  appId: '1:680965557482:web:c24b447482d38bb8149b93'
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
