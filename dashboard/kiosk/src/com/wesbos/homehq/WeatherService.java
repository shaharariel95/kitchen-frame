package com.wesbos.homehq;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.math.RoundingMode;
import java.util.Locale;

/** Open-Meteo forecast with a 30 minute in-memory plus on-disk cache. Pure Java, no android.* imports. */
final class WeatherService {
  static final long REFRESH_MS = 30 * 60 * 1000L;

  interface Fetcher {
    String get(String url) throws IOException;
  }

  interface Clock {
    long nowMs();
  }

  static final class Result {
    final int status;
    final String json;

    Result(int status, String json) {
      this.status = status;
      this.json = json;
    }
  }

  /** A forecast server answer other than 200. */
  static final class HttpError extends IOException {
    final int code;

    HttpError(int code) {
      super("HTTP " + code);
      this.code = code;
    }
  }

  private static final class BadBody extends IOException {
    BadBody() {
      super("unexpected forecast body");
    }
  }

  /** A short code for the page ("timeout", "dns", "http-503"...), never the exception's own text. */
  static String errorCode(Exception e) {
    if (e instanceof HttpError) {
      return "http-" + ((HttpError) e).code;
    }
    if (e instanceof BadBody) {
      return "bad-body";
    }
    if (e instanceof java.net.SocketTimeoutException) {
      return "timeout";
    }
    if (e instanceof java.net.UnknownHostException) {
      return "dns";
    }
    if (e instanceof java.net.NoRouteToHostException) {
      return "no-route";
    }
    if (e instanceof java.net.ConnectException) {
      return "connect";
    }
    if (e instanceof javax.net.ssl.SSLException) {
      return "tls";
    }
    if (e instanceof IOException) {
      return "io";
    }
    return "internal";
  }

  private final Fetcher fetcher;
  private final File cacheFile;
  private final Clock clock;
  private final boolean rain;

  private boolean loaded;
  private boolean haveCache;
  private double cacheLat;
  private double cacheLon;
  private long cacheFetchedAt;
  private String cacheForecast;
  // The last fetch from the network (not the cache): unknown until one is made.
  private boolean fetched;
  private boolean lastFetchOk;
  private String lastError;

  WeatherService(Fetcher fetcher, File cacheFile, Clock clock) {
    this(fetcher, cacheFile, clock, false);
  }

  private WeatherService(Fetcher fetcher, File cacheFile, Clock clock, boolean rain) {
    this.fetcher = fetcher;
    this.cacheFile = cacheFile;
    this.clock = clock;
    this.rain = rain;
  }

  /** The five-forecast rain amounts, with the same cache rules as the main forecast. */
  static WeatherService rain(Fetcher fetcher, File cacheFile, Clock clock) {
    return new WeatherService(fetcher, cacheFile, clock, true);
  }

  /** Cache file name tied to the requested fields, so changing the request starts a fresh cache. */
  static String cacheName() {
    return "weather-" + Integer.toHexString(forecastUrl(0, 0).hashCode()) + ".json";
  }

  static String rainCacheName() {
    return "rain-" + Integer.toHexString(rainUrl(0, 0).hashCode()) + ".json";
  }

  static String rainUrl(double lat, double lon) {
    return "https://api.open-meteo.com/v1/forecast?latitude=" + coord(lat) + "&longitude=" + coord(lon)
        + "&hourly=precipitation&daily=precipitation_sum"
        + "&models=ecmwf_ifs025,gfs_seamless,icon_seamless,meteofrance_seamless,ukmo_seamless"
        + "&timezone=Asia%2FJerusalem&forecast_days=7";
  }

  static String forecastUrl(double lat, double lon) {
    return "https://api.open-meteo.com/v1/forecast?latitude=" + coord(lat) + "&longitude=" + coord(lon)
        + "&hourly=temperature_2m,precipitation_probability,weather_code,is_day,uv_index,wind_gusts_10m"
        + "&current=temperature_2m,weather_code,is_day"
        + "&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset,uv_index_max"
        + "&timezone=Asia%2FJerusalem&forecast_days=7";
  }

  private static String coord(double v) {
    DecimalFormat f = new DecimalFormat("0.###", new DecimalFormatSymbols(Locale.ROOT));
    f.setRoundingMode(RoundingMode.HALF_UP);
    String s = f.format(v);
    return s.equals("-0") ? "0" : s;
  }

  synchronized Result get(double lat, double lon) {
    if (Double.isNaN(lat) || Double.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return new Result(400, "{\"error\":\"bad-location\"}");
    }
    ensureLoaded();
    long now = clock.nowMs();
    boolean sameLocation = haveCache && cacheLat == lat && cacheLon == lon;
    if (sameLocation) {
      long age = now - cacheFetchedAt;
      if (age >= 0 && age < REFRESH_MS) return ok(false);
    }
    try {
      String body = fetcher.get(rain ? rainUrl(lat, lon) : forecastUrl(lat, lon));
      if (body == null || !body.trim().startsWith("{")) throw new BadBody();
      cacheLat = lat;
      cacheLon = lon;
      cacheFetchedAt = now;
      cacheForecast = body.trim();
      haveCache = true;
      saveCache();
      fetched = true;
      lastFetchOk = true;
      lastError = null;
      return ok(false);
    } catch (IOException | RuntimeException e) {
      fetched = true;
      lastFetchOk = false;
      lastError = errorCode(e);
      if (sameLocation) return ok(true);
      return new Result(503, "{\"error\":\"unavailable\"}");
    }
  }

  /** When the forecast was last fetched successfully (also before a restart), or 0. */
  synchronized long okAt() {
    ensureLoaded();
    return haveCache ? cacheFetchedAt : 0;
  }

  /** Whether the last network fetch worked; false before any fetch. */
  synchronized boolean lastFetchOk() {
    return fetched && lastFetchOk;
  }

  /** The last network fetch's error code, or null. */
  synchronized String lastError() {
    return lastError;
  }

  private void ensureLoaded() {
    if (loaded) {
      return;
    }
    loaded = true;
    loadCache();
  }

  private Result ok(boolean stale) {
    return new Result(200, "{\"fetchedAt\":" + cacheFetchedAt + ",\"stale\":" + stale
        + ",\"forecast\":" + cacheForecast + "}");
  }

  /** Cache file: lat, lon, fetchedAt on three lines, then the raw forecast JSON. A bad file means no cache. */
  private void loadCache() {
    try {
      InputStream in = new FileInputStream(cacheFile);
      byte[] data;
      try {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        data = out.toByteArray();
      } finally {
        in.close();
      }
      String text = new String(data, "UTF-8");
      int a = text.indexOf('\n');
      int b = a < 0 ? -1 : text.indexOf('\n', a + 1);
      int c = b < 0 ? -1 : text.indexOf('\n', b + 1);
      if (c < 0) return;
      double lat = Double.parseDouble(text.substring(0, a));
      double lon = Double.parseDouble(text.substring(a + 1, b));
      long at = Long.parseLong(text.substring(b + 1, c));
      String forecast = text.substring(c + 1).trim();
      if (!forecast.startsWith("{") || Double.isNaN(lat) || Double.isNaN(lon)) return;
      cacheLat = lat;
      cacheLon = lon;
      cacheFetchedAt = at;
      cacheForecast = forecast;
      haveCache = true;
    } catch (IOException | RuntimeException e) {
      haveCache = false;
    }
  }

  private void saveCache() {
    File tmp = new File(cacheFile.getPath() + ".tmp");
    try {
      String text = cacheLat + "\n" + cacheLon + "\n" + cacheFetchedAt + "\n" + cacheForecast;
      OutputStream out = new FileOutputStream(tmp);
      try {
        out.write(text.getBytes("UTF-8"));
      } finally {
        out.close();
      }
      if (!tmp.renameTo(cacheFile)) {
        cacheFile.delete();
        if (!tmp.renameTo(cacheFile)) tmp.delete();
      }
    } catch (IOException | RuntimeException e) {
      tmp.delete();
    }
  }
}
