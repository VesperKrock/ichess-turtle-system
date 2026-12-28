// Website gate. Loopback uses the explicit 4PC QA route.
window.IChessFourPlayerRelease = window.location.hostname === "vesperkrock.github.io" &&
  window.location.pathname.startsWith("/ichess-turtle-system/");
if (window.IChessFourPlayerRelease && window.IChessTwinOnlineConfig?.publishableKey) {
  window.IChessFourPlayerOnlineConfig ??= {
    enabled:true,
    url:"https://wbdegnlpcetjugkqaszn.supabase.co/functions/v1/four-player-online",
    publishableKey:window.IChessTwinOnlineConfig.publishableKey
  };
}
