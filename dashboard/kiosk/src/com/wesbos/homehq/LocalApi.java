package com.wesbos.homehq;

import java.io.File;
import java.io.UnsupportedEncodingException;
import java.util.Map;

/** Routes the kiosk's local /api/* requests (photos, weather, status). Pure Java, no android.* imports. */
final class LocalApi {
  static final class Response {
    final int status;
    final String mime;
    final byte[] body;
    final File file;

    Response(int status, String mime, byte[] body, File file) {
      this.status = status;
      this.mime = mime;
      this.body = body;
      this.file = file;
    }
  }

  private static final String PHOTO_PREFIX = "/api/photo/";
  private static final String NOT_FOUND = "{\"error\":\"not-found\"}";
  private static final String BAD_REQUEST = "{\"error\":\"bad-request\"}";

  private final PhotoStore photos;
  private final WeatherService weather;

  /** When a photo was taken (epoch ms), or 0 if unknown. The kiosk reads it from EXIF. */
  interface PhotoInfo {
    long taken(File file);
  }

  private PhotoInfo info = new PhotoInfo() {
    @Override public long taken(File file) { return 0; }
  };

  /** Turns the backlight off (dark) or back on, and sets its level. The kiosk implements it on the UI thread. */
  interface Screen {
    void setDark(boolean dark);

    /** 0–255 for this window; 255 means the system brightness (no override). */
    void setBrightness(int level);
  }

  private Screen screen = null;
  private WeatherService rain = null;
  private NetStatus status = null;

  LocalApi withStatus(NetStatus status) {
    this.status = status;
    return this;
  }

  LocalApi withRain(WeatherService rain) {
    this.rain = rain;
    return this;
  }

  LocalApi withScreen(Screen screen) {
    this.screen = screen;
    return this;
  }

  LocalApi withPhotoInfo(PhotoInfo info) {
    this.info = info;
    return this;
  }

  LocalApi(PhotoStore photos, WeatherService weather) {
    this.photos = photos;
    this.weather = weather;
  }

  /** Returns null when {@code path} is not under /api/, so the caller can serve it as an asset. */
  Response handle(String path, Map<String, String> query) {
    if (path == null || !path.startsWith("/api/")) return null;
    if (path.equals("/api/photos")) return photoList();
    if (path.startsWith(PHOTO_PREFIX)) return photo(path.substring(PHOTO_PREFIX.length()));
    if (path.equals("/api/weather")) return forecast(weather, query);
    if (path.equals("/api/rain") && rain != null) return forecast(rain, query);
    if (path.equals("/api/status") && status != null) {
      return json(200, status.json());
    }
    if (path.equals("/api/screen")) {
      if (query.containsKey("brightness")) {
        int level = parseLevel(query.get("brightness"));
        if (screen == null || level < 0) return json(400, "{\"error\":\"bad-brightness\"}");
        screen.setBrightness(level);
        return json(200, "{\"brightness\":" + level + "}");
      }
      String state = query.get("state");
      if (screen == null || !("off".equals(state) || "on".equals(state))) return json(400, "{\"error\":\"bad-state\"}");
      screen.setDark("off".equals(state));
      return json(200, "{\"screen\":" + Json.str(state) + "}");
    }
    return json(404, NOT_FOUND);
  }

  /** 0–255 from a plain decimal string, or -1. */
  static int parseLevel(String v) {
    if (v == null || !v.matches("[0-9]{1,3}")) return -1;
    int n = Integer.parseInt(v);
    return n <= 255 ? n : -1;
  }

  private Response photoList() {
    PhotoStore.Scan scan = photos.scan();
    StringBuilder b = new StringBuilder("{\"photos\":[");
    boolean first = true;
    for (PhotoStore.Photo p : scan.photos) {
      if (!first) b.append(',');
      first = false;
      long taken = 0;
      try { taken = info.taken(p.file); } catch (RuntimeException e) { taken = 0; }
      b.append("{\"id\":").append(Json.str(p.id)).append(",\"mtime\":").append(p.mtime)
          .append(",\"taken\":").append(taken).append('}');
    }
    b.append("],\"scanned\":").append(scan.scannedAt).append(",\"reason\":")
        .append(scan.reason == null ? "null" : Json.str(scan.reason)).append('}');
    return json(200, b.toString());
  }

  private Response photo(String id) {
    // Reject garbage before find(), which rescans the folder for an unknown id.
    if (!id.matches("[0-9a-f]{16}")) return json(404, NOT_FOUND);
    PhotoStore.Photo p = photos.find(id);
    if (p == null) return json(404, NOT_FOUND);
    return new Response(200, p.mime, null, p.file);
  }

  private Response forecast(WeatherService service, Map<String, String> query) {
    Double lat = number(query == null ? null : query.get("lat"), 90);
    Double lon = number(query == null ? null : query.get("lon"), 180);
    if (lat == null || lon == null) return json(400, BAD_REQUEST);
    WeatherService.Result r = service.get(lat.doubleValue(), lon.doubleValue());
    return json(r.status, r.json);
  }

  private static Double number(String s, double limit) {
    if (s == null) return null;
    try {
      double v = Double.parseDouble(s);
      if (Double.isNaN(v) || Math.abs(v) > limit) return null;
      return Double.valueOf(v);
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static Response json(int status, String text) {
    try {
      return new Response(status, "application/json", text.getBytes("UTF-8"), null);
    } catch (UnsupportedEncodingException e) {
      throw new IllegalStateException(e);
    }
  }
}
