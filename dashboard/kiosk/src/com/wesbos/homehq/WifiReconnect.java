package com.wesbos.homehq;

/**
 * Rejoins Wi-Fi that stays down. Checked once a minute: when Wi-Fi is on but has not been
 * connected for 2 minutes, the first saved network is selected and Android is asked to reconnect.
 * Only enabling it is not enough: Android 6's own auto-join may not run.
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

    /** WifiManager.enableNetwork(id, true): selects it and disables the others. */
    boolean select(int id);

    boolean reconnect();
  }

  interface Log {
    void info(String message);

    void warn(String message);
  }

  static final long REMIND_MS = 30 * 60 * 1000L;

  private final Radio radio;
  private final Log log;
  private long downSince = -1;
  // The current outage: attempts made, the last attempt's problems ("" when none), last log time.
  private int attempts;
  private String lastOutcome;
  private long lastReminder;

  WifiReconnect(Radio radio, Log log) {
    this.radio = radio;
    this.log = log;
  }

  /** Forgets how long Wi-Fi has been down, e.g. while the kiosk is not on screen. */
  void reset() {
    downSince = -1;
    attempts = 0;
  }

  /**
   * Returns whether it asked Android to reconnect. {@code nowMs} must not jump (elapsed time).
   * Logs the first attempt of an outage, a change in its outcome, a reminder every 30 minutes
   * and the end of the outage, so a long outage can't push other evidence out of logcat.
   */
  boolean check(long nowMs) {
    if (!radio.enabled() || radio.connected()) {
      if (attempts > 0 && radio.connected()) {
        log.info("Wi-Fi back after " + minutes(nowMs - downSince) + " min");
      }
      reset();
      return false;
    }
    if (downSince < 0) {
      downSince = nowMs;
      return false;
    }
    if (nowMs - downSince < AFTER_MS) {
      return false;
    }
    String outcome = attempt();
    attempts++;
    if (attempts == 1) {
      log.info("Wi-Fi disconnected 2+ min; selected saved network and reconnected");
      if (!outcome.isEmpty()) {
        log.warn(outcome);
      }
      lastReminder = nowMs;
    } else if (!outcome.equals(lastOutcome)) {
      if (outcome.isEmpty()) {
        log.info("Reconnect attempt " + attempts + ": select and reconnect() now accepted");
      } else {
        log.warn("Reconnect attempt " + attempts + ": " + outcome);
      }
    }
    lastOutcome = outcome;
    if (nowMs - lastReminder >= REMIND_MS) {
      lastReminder = nowMs;
      log.info("Wi-Fi still down after " + minutes(nowMs - downSince) + " min; " + attempts + " reconnect attempts");
    }
    return true;
  }

  /**
   * Once at startup while Wi-Fi is connected: whether Android lets the kiosk enable each saved
   * network. Enabling one that is already enabled changes nothing; no reconnect.
   */
  void startupCheck() {
    if (!radio.enabled() || !radio.connected()) {
      return;
    }
    for (int id : radio.saved()) {
      String problem = enable(id);
      if (problem == null) {
        log.info("Startup check: enableNetwork(" + id + ") ok");
      } else {
        log.warn("Startup check: enableNetwork(" + id + ") " + problem);
      }
    }
  }

  /** Selects the first saved network and reconnects; returns the problems, or "" when there were none. */
  private String attempt() {
    int[] saved = radio.saved();
    String select;
    if (saved.length == 0) {
      select = "no saved network";
    } else {
      String problem = call(saved[0], true);
      select = problem == null ? null : "select network " + saved[0] + " failed: " + problem;
    }
    String reconnect;
    try {
      reconnect = radio.reconnect() ? null : "reconnect() returned false";
    } catch (RuntimeException e) {
      reconnect = "reconnect() failed: " + e;
    }
    if (select == null) {
      return reconnect == null ? "" : reconnect;
    }
    return reconnect == null ? select : select + "; " + reconnect;
  }

  private String enable(int id) {
    return call(id, false);
  }

  /** select or enable; null when Android accepted, else "refused" or the exception. */
  private String call(int id, boolean select) {
    try {
      return (select ? radio.select(id) : radio.enable(id)) ? null : "refused";
    } catch (RuntimeException e) {
      return e.toString();
    }
  }

  private static long minutes(long ms) {
    return Math.round(ms / 60000.0);
  }
}
