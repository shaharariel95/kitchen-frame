package com.wesbos.homehq;

/**
 * Rejoins Wi-Fi that stays down. Checked once a minute: when Wi-Fi is on but has not been
 * connected for 2 minutes, every saved network is enabled and Android is asked to reconnect.
 * Wi-Fi that is switched off stays off. Pure Java, no android.* imports.
 */
final class WifiReconnect {
  static final long CHECK_MS = 60 * 1000L;
  static final long AFTER_MS = 2 * 60 * 1000L;

  interface Radio {
    boolean enabled();

    boolean connected();

    /** Ids of the saved networks. */
    int[] saved();

    /** WifiManager.enableNetwork(id, false); false when Android refuses. */
    boolean enable(int id);

    boolean reconnect();
  }

  interface Log {
    void info(String message);

    void warn(String message);
  }

  private final Radio radio;
  private final Log log;
  private long downSince = -1;

  WifiReconnect(Radio radio, Log log) {
    this.radio = radio;
    this.log = log;
  }

  /** Forgets how long Wi-Fi has been down, e.g. while the kiosk is not on screen. */
  void reset() {
    downSince = -1;
  }

  /** Returns whether it asked Android to reconnect. {@code nowMs} must not jump (elapsed time). */
  boolean check(long nowMs) {
    if (!radio.enabled() || radio.connected()) {
      downSince = -1;
      return false;
    }
    if (downSince < 0) {
      downSince = nowMs;
      return false;
    }
    if (nowMs - downSince < AFTER_MS) {
      return false;
    }
    StringBuilder refused = new StringBuilder();
    for (int id : radio.saved()) {
      String problem;
      try {
        problem = radio.enable(id) ? null : "refused";
      } catch (RuntimeException e) {
        problem = e.toString();
      }
      if (problem != null) {
        refused.append(refused.length() == 0 ? "" : "; ").append(id).append(": ").append(problem);
      }
    }
    boolean asked;
    try {
      asked = radio.reconnect();
    } catch (RuntimeException e) {
      asked = false;
      log.warn("reconnect() failed: " + e);
    }
    log.info("Wi-Fi disconnected 2+ min; enabled saved networks and reconnected");
    if (refused.length() > 0) {
      log.warn("enableNetwork failed for network " + refused);
    }
    if (!asked) {
      log.warn("reconnect() returned false");
    }
    return true;
  }
}
