// Copy this file to firebase-config.js and replace values with your Firebase web app config.
// Do not load firebase-config.js in production until Firestore security rules are reviewed.
(function () {
  "use strict";

  window.IChessOnlineBackendMode = "firebase";
  window.ICHESS_ONLINE_BACKEND = "firebase";

  window.IChessFirebaseConfig = {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_PROJECT.firebaseapp.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT.appspot.com",
    messagingSenderId: "YOUR_SENDER_ID",
    appId: "YOUR_APP_ID"
  };

  window.ICHESS_FIREBASE_CONFIG = window.IChessFirebaseConfig;
})();
