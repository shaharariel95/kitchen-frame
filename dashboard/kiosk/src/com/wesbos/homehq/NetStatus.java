package com.wesbos.homehq;

/** The page's /api/status: Wi-Fi, internet and the main forecast's health. Pure Java, no android.* imports. */
final class NetStatus {
  static final long PROBE_EVERY_MS = 60 * 1000L;
  static final String WIFI_OFF = "off";
  static final String WIFI_DISCONNECTED = "disconnected";
  static final String WIFI_CONNECTED = "connected";

  /** One of WIFI_OFF, WIFI_DISCONNECTED or WIFI_CONNECTED. */
  interface Wifi {
    String state();
  }

  /** Whether a plain request reaches the internet (the kiosk's generate_204 probe). Blocks. */
  interface Probe {
    boolean online();
  }

  private final Wifi wifi;
  private final Probe probe;
  private final WeatherService weather;
  private final WeatherService.Clock monotonic;
  private boolean probed;
  private long probedAt;
  private boolean online;

  /** {@code monotonic} only spaces the probes, so it must not jump when network time arrives. */
  NetStatus(Wifi wifi, Probe probe, WeatherService weather, WeatherService.Clock monotonic) {
    this.wifi = wifi;
    this.probe = probe;
    this.weather = weather;
    this.monotonic = monotonic;
  }

  synchronized String json() {
    String state = wifi.state();
    boolean internet = weather.lastFetchOk() || (WIFI_CONNECTED.equals(state) && probeOnline());
    long okAt = weather.okAt();
    String error = weather.lastError();
    return "{\"wifi\":" + Json.str(state) + ",\"internet\":" + internet
        + ",\"weather\":{\"okAt\":" + (okAt > 0 ? String.valueOf(okAt) : "null")
        + ",\"error\":" + (error == null ? "null" : Json.str(error)) + "}}";
  }

  private boolean probeOnline() {
    long now = monotonic.nowMs();
    if (probed && now - probedAt < PROBE_EVERY_MS) {
      return online;
    }
    probed = true;
    probedAt = now;
    online = probe.online();
    return online;
  }
}
