// IChess Supabase public config example.
//
// Local/private QA:
// 1. Copy this file to supabase-config.js.
// 2. Replace the placeholders with your Supabase Project URL and publishable/anon key.
// 3. Do not commit supabase-config.js.
//
// Public/GitHub Pages:
// A publishable/anon key can be used in browser code only with correct RLS policies.
// Never put a service_role key or any secret key in this file or in client code.
(function () {
  "use strict";

  // This lets the app use Supabase automatically when this config file is loaded.
  // Without this file, the app falls back safely.
  window.IChessOnlineBackendMode = "supabase";
  window.ICHESS_ONLINE_BACKEND = "supabase";

  window.IChessSupabaseConfig = {
    url: "YOUR_SUPABASE_PROJECT_URL",
    anonKey: "YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY"
  };

  // Backward-compatible alias used by older helpers/docs.
  window.ICHESS_SUPABASE_CONFIG = window.IChessSupabaseConfig;
})();
