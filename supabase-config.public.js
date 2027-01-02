// IChess Supabase public beta config.
//
// This file is intended for GitHub Pages/public beta builds.
// It contains only the Supabase Project URL and publishable/anon browser key.
// Never put a service_role key, database password, JWT secret, or access token here.
(function () {
  "use strict";

  window.IChessOnlineBackendMode = "supabase";
  window.ICHESS_ONLINE_BACKEND = "supabase";

  window.IChessSupabaseConfig = {
    url: "https://wbdegnlpcetjugkqaszn.supabase.co",
    anonKey: "sb_publishable_d7I7VAPFan7vnhGHV0uN-Q_Oy7yCkAc"
  };

  window.ICHESS_SUPABASE_CONFIG = window.IChessSupabaseConfig;
  window.IChessExtraOnlineConfig = {
    enabled: true,
    url: window.IChessSupabaseConfig.url + "/functions/v1/extra-8x8-online",
    publishableKey: window.IChessSupabaseConfig.anonKey
  };
  window.IChessThreePlayerOnline = {
    released: true,
    endpoint: window.IChessSupabaseConfig.url + "/functions/v1/three-player-online",
    key: window.IChessSupabaseConfig.anonKey,
    bots: false
  };
  window.IChessTwinOnlineConfig = {
    enabled: true,
    url: window.IChessSupabaseConfig.url + "/functions/v1/tk-online",
    publishableKey: window.IChessSupabaseConfig.anonKey
  };
})();
