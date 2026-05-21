// Copy this file to supabase-config.js and replace values with your Supabase project settings.
// Do not commit supabase-config.js unless the team intentionally accepts exposing the anon key.
(function () {
  "use strict";

  window.IChessOnlineBackendMode = "supabase";
  window.ICHESS_ONLINE_BACKEND = "supabase";

  window.IChessSupabaseConfig = {
    url: "YOUR_SUPABASE_PROJECT_URL",
    anonKey: "YOUR_SUPABASE_ANON_KEY"
  };

  window.ICHESS_SUPABASE_CONFIG = window.IChessSupabaseConfig;
})();
