package com.wesbos.homehq;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import javax.net.ssl.X509TrustManager;

/** Host checks for the kiosk's pure-Java classes. Run via test-kitchen-api.py from dashboard/kiosk. */
public class KitchenApiTests {
  static final String ISRG_X1 = "96bcec06264976f37460779acf28c5a7cfe8a3c0aae11a8ffcee05c0bddf08c6";
  static final String PEM = "res/raw/isrg_root_x1.pem";

  static void check(String name, boolean ok) {
    if (!ok) throw new AssertionError(name);
    System.out.println("PASS " + name);
  }

  public static void main(String[] args) throws Exception {
    InputStream in = new FileInputStream(PEM);
    try {
      check("isrg root fingerprint", ISRG_X1.equals(TrustRoots.sha256Hex(TrustRoots.readCert(in))));
    } finally {
      in.close();
    }

    X509TrustManager platform = TrustRoots.platformTrustManager();
    in = new FileInputStream(PEM);
    X509TrustManager combined;
    try {
      combined = TrustRoots.withExtraRoot(platform, in);
    } finally {
      in.close();
    }
    X509Certificate[] issuers = combined.getAcceptedIssuers();
    boolean found = false;
    for (X509Certificate c : issuers) {
      if (ISRG_X1.equals(TrustRoots.sha256Hex(c))) found = true;
    }
    check("extra root trusted", found && issuers.length > 1);
    check("socket factory builds", TrustRoots.socketFactory(combined) != null);

    // Stub platform that trusts nothing, so only the bundled PEM can explain a pass.
    X509TrustManager stub = new X509TrustManager() {
      public void checkClientTrusted(X509Certificate[] c, String a) throws CertificateException {
        throw new CertificateException("stub trusts nothing");
      }
      public void checkServerTrusted(X509Certificate[] c, String a) throws CertificateException {
        throw new CertificateException("stub trusts nothing");
      }
      public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
    };
    in = new FileInputStream(PEM);
    X509Certificate isrg;
    try {
      isrg = TrustRoots.readCert(in);
    } finally {
      in.close();
    }
    in = new FileInputStream(PEM);
    X509TrustManager viaStub;
    try {
      viaStub = TrustRoots.withExtraRoot(stub, in);
    } finally {
      in.close();
    }
    X509Certificate[] only = viaStub.getAcceptedIssuers();
    check("extra root used when platform knows nothing",
        only.length == 1 && ISRG_X1.equals(TrustRoots.sha256Hex(only[0])));

    boolean accepted = true;
    try {
      viaStub.checkServerTrusted(new X509Certificate[] {isrg}, "RSA");
    } catch (CertificateException e) {
      accepted = false;
    }
    check("extra root accepts its own chain", accepted);

    X509Certificate other = null;
    for (X509Certificate c : platform.getAcceptedIssuers()) {
      String fp = TrustRoots.sha256Hex(c);
      if (!fp.equals(ISRG_X1) && !c.getSubjectX500Principal().getName().contains("ISRG Root X2")) {
        other = c;
        break;
      }
    }
    if (other == null) throw new AssertionError("no unrelated root in platform trust store");
    boolean rejected = false;
    try {
      viaStub.checkServerTrusted(new X509Certificate[] {other}, "RSA");
    } catch (CertificateException e) {
      rejected = true;
    }
    check("unrelated chain rejected", rejected);

    weatherChecks();
    photoChecks();
    apiChecks();
    statusChecks();
    reconnectChecks();
  }

  static class FakeFetcher implements WeatherService.Fetcher {
    int calls;
    boolean fail;
    IOException error = null;
    String body = "{\"x\":1}";
    String url;
    public String get(String url) throws IOException {
      calls++;
      this.url = url;
      if (error != null) {
        throw error;
      }
      if (fail) throw new IOException("down");
      return body;
    }
  }

  static class FakeClock implements WeatherService.Clock {
    long now;
    public long nowMs() { return now; }
  }

  static final long MIN = 60 * 1000L;

  static void weatherChecks() throws Exception {
    check("weather url", WeatherService.forecastUrl(31.778, 35.234).equals(
        "https://api.open-meteo.com/v1/forecast?latitude=31.778&longitude=35.234"
        + "&hourly=temperature_2m,precipitation_probability,weather_code,is_day,uv_index,wind_gusts_10m"
        + "&current=temperature_2m,weather_code,is_day"
        + "&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset,uv_index_max"
        + "&timezone=Asia%2FJerusalem&forecast_days=7"));
    check("rain url", WeatherService.rainUrl(31.778, 35.234).equals(
        "https://api.open-meteo.com/v1/forecast?latitude=31.778&longitude=35.234"
        + "&hourly=precipitation&daily=precipitation_sum"
        + "&models=ecmwf_ifs025,gfs_seamless,icon_seamless,meteofrance_seamless,ukmo_seamless"
        + "&timezone=Asia%2FJerusalem&forecast_days=7"));
    check("rain cache is its own file", WeatherService.rainCacheName().startsWith("rain-")
        && !WeatherService.rainCacheName().equals(WeatherService.cacheName()));
    check("json str escapes", Json.str("a\"b\\c\n\u0001").equals("\"a\\\"b\\\\c\\n\\u0001\""));
    check("https fetcher builds", new HttpsFetcher(TrustRoots.socketFactory(TrustRoots.platformTrustManager())) != null);

    File dir = File.createTempFile("homehq-weather", "");
    dir.delete();
    dir.mkdir();
    File cache = new File(dir, "weather.cache");
    FakeFetcher f = new FakeFetcher();
    FakeClock clock = new FakeClock();
    WeatherService svc = new WeatherService(f, cache, clock);

    clock.now = 1000;
    WeatherService.Result r = svc.get(31.778, 35.234);
    check("weather fresh fetch", r.status == 200 && r.json.contains("\"fetchedAt\":1000")
        && r.json.contains("\"stale\":false") && r.json.contains("\"forecast\":{\"x\":1}")
        && f.calls == 1 && cache.length() > 0);

    clock.now = 1000 + 29 * MIN;
    r = svc.get(31.778, 35.234);
    check("weather cached within 30 min", f.calls == 1 && r.status == 200 && r.json.contains("\"fetchedAt\":1000"));

    clock.now = 1000 + 31 * MIN;
    r = svc.get(31.778, 35.234);
    check("weather refresh after 30 min", f.calls == 2 && r.json.contains("\"fetchedAt\":" + clock.now));

    long good = clock.now;
    f.fail = true;
    clock.now = good + 40 * MIN;
    r = svc.get(31.778, 35.234);
    check("weather failure serves stale", f.calls == 3 && r.status == 200
        && r.json.contains("\"stale\":true") && r.json.contains("\"fetchedAt\":" + good));

    FakeFetcher down = new FakeFetcher();
    down.fail = true;
    WeatherService restarted = new WeatherService(down, cache, clock);
    r = restarted.get(31.778, 35.234);
    check("weather cache survives restart", r.status == 200 && r.json.contains("\"stale\":true")
        && r.json.contains("\"fetchedAt\":" + good) && r.json.contains("\"forecast\":{\"x\":1}"));

    File none = new File(dir, "none.cache");
    r = new WeatherService(down, none, clock).get(31.778, 35.234);
    check("weather nothing at all", r.status == 503 && r.json.equals("{\"error\":\"unavailable\"}"));

    int before = f.calls;
    f.fail = false;
    WeatherService s2 = new WeatherService(f, new File(dir, "bad.cache"), clock);
    WeatherService.Result a = s2.get(91, 0);
    WeatherService.Result b = s2.get(Double.NaN, 0);
    check("weather bad location", a.status == 400 && b.status == 400
        && a.json.equals("{\"error\":\"bad-location\"}") && f.calls == before);

    clock.now = 5000;
    s2.get(10, 20);
    int c1 = f.calls;
    s2.get(10, 20);
    check("weather same location cached", f.calls == c1);
    clock.now = 6000;
    s2.get(11, 20);
    check("weather location change refetches", f.calls == c1 + 1);

    File corrupt = new File(dir, "corrupt.cache");
    FileOutputStream out = new FileOutputStream(corrupt);
    out.write(new byte[] {1, 2, 3, (byte) 0xff, 10, 10, 10});
    out.close();
    FakeFetcher ok = new FakeFetcher();
    r = new WeatherService(ok, corrupt, clock).get(31.778, 35.234);
    check("weather corrupt cache ignored", r.status == 200 && ok.calls == 1 && r.json.contains("\"stale\":false"));
    clock.now += 40 * MIN;
    r = new WeatherService(down, corrupt, clock).get(31.778, 35.234);
    check("weather rewritten cache readable", r.status == 200 && r.json.contains("\"stale\":true"));

    File blocked = new File(dir, "nodir/sub/weather.cache");
    r = new WeatherService(new FakeFetcher(), blocked, clock).get(31.778, 35.234);
    check("weather unwritable cache still serves", r.status == 200 && r.json.contains("\"stale\":false"));
  }

  static File tempDir() throws IOException {
    File d = File.createTempFile("homehq-photos", "");
    if (!d.delete() || !d.mkdir()) throw new IOException("temp dir " + d);
    return d;
  }

  static void deleteTree(File f) {
    File[] kids = f.listFiles();
    if (kids != null) for (File k : kids) deleteTree(k);
    f.delete();
  }

  static File touch(File dir, String name, long mtime) throws IOException {
    File f = new File(dir, name);
    FileOutputStream o = new FileOutputStream(f);
    o.write(name.getBytes("UTF-8"));
    o.close();
    f.setLastModified(mtime);
    return f;
  }

  static void photoChecks() throws Exception {
    File d = tempDir();
    try {
      touch(d, "a.JPG", 5000000);
      touch(d, "b.png", 4000000);
      touch(d, "c.webp", 3000000);
      touch(d, "d.jpeg", 2000000);
      touch(d, "e.txt", 6000000);
      touch(d, ".nomedia", 6000000);
      touch(d, ".hidden.jpg", 6000000);
      new File(d, "sub.jpg").mkdir();
      new File(d, "sub").mkdir();
      PhotoStore.Scan s = new PhotoStore(d).scan();
      List<String> names = new ArrayList<String>();
      for (PhotoStore.Photo p : s.photos) names.add(p.file.getName());
      check("photos filters images", names.size() == 4 && names.get(0).equals("a.JPG")
          && names.get(1).equals("b.png") && names.get(2).equals("c.webp") && names.get(3).equals("d.jpeg")
          && s.photos.get(0).mime.equals("image/jpeg") && s.photos.get(1).mime.equals("image/png")
          && s.photos.get(2).mime.equals("image/webp") && s.photos.get(3).mime.equals("image/jpeg")
          && s.reason == null && s.scannedAt > 0);
    } finally {
      deleteTree(d);
    }

    File gone = new File(System.getProperty("java.io.tmpdir"), "homehq-no-such-dir-" + System.nanoTime());
    PhotoStore.Scan m = new PhotoStore(gone).scan();
    check("photos missing dir", m.photos.isEmpty() && "missing".equals(m.reason));

    d = tempDir();
    try {
      touch(d, "e.txt", 1000);
      PhotoStore.Scan e = new PhotoStore(d).scan();
      check("photos empty dir", e.photos.isEmpty() && "empty".equals(e.reason));
    } finally {
      deleteTree(d);
    }

    d = tempDir();
    try {
      touch(d, "a.jpg", 1000000);
      PhotoStore store = new PhotoStore(d);
      String id1 = store.scan().photos.get(0).id;
      String id2 = new PhotoStore(d).scan().photos.get(0).id;
      check("photos id stable and opaque", id1.equals(id2) && id1.matches("[0-9a-f]{16}")
          && id1.indexOf('/') < 0 && id1.indexOf('.') < 0);
      check("photos find unknown", store.find("../../etc/hosts") == null && store.find("0000000000000000") == null
          && store.find(null) == null);
      PhotoStore.Photo found = store.find(id1);
      check("photos find known", found != null && found.file.getName().equals("a.jpg"));
      new File(d, "a.jpg").delete();
      check("photos deleted after scan", store.find(id1) == null);
    } finally {
      deleteTree(d);
    }

    d = tempDir();
    try {
      touch(d, "a.jpg", 1000000);
      PhotoStore store = new PhotoStore(d);
      store.scan();
      touch(d, "b.jpg", 2000000);
      PhotoStore.Scan s = store.scan();
      check("photos new file picked up", s.photos.size() == 2 && s.photos.get(0).file.getName().equals("b.jpg"));
      touch(d, "c.jpg", 3000000);
      String cid = null;
      PhotoStore.Photo c = new PhotoStore(d).scan().photos.get(0);
      cid = c.id;
      check("photos find rescans once", store.find(cid) != null);
    } finally {
      deleteTree(d);
    }
  }

  static Map<String, String> q(String... kv) {
    Map<String, String> m = new HashMap<String, String>();
    for (int i = 0; i + 1 < kv.length; i += 2) m.put(kv[i], kv[i + 1]);
    return m;
  }

  static String text(LocalApi.Response r) throws Exception {
    return new String(r.body, "UTF-8");
  }

  static void apiChecks() throws Exception {
    File d = tempDir();
    File cache = File.createTempFile("homehq-weather", ".json");
    try {
      touch(d, "a.jpg", 2000000);
      touch(d, "b.png", 1000000);
      PhotoStore store = new PhotoStore(d);
      FakeFetcher fetcher = new FakeFetcher();
      FakeClock clock = new FakeClock();
      clock.now = 1000;
      WeatherService weather = new WeatherService(fetcher, cache, clock);
      LocalApi api = new LocalApi(store, weather);

      // Screen: on/off and the brightness level the page asks for.
      final List<String> calls = new ArrayList<String>();
      LocalApi lit = new LocalApi(store, weather).withScreen(new LocalApi.Screen() {
        @Override public void setDark(boolean dark) { calls.add(dark ? "dark" : "on"); }
        @Override public void setBrightness(int level) { calls.add("b" + level); }
      });
      LocalApi.Response s = lit.handle("/api/screen", q("brightness", "30"));
      check("screen brightness 30", s.status == 200 && text(s).equals("{\"brightness\":30}"));
      check("screen brightness 0 and 255", lit.handle("/api/screen", q("brightness", "0")).status == 200
          && lit.handle("/api/screen", q("brightness", "255")).status == 200);
      check("screen state off/on", lit.handle("/api/screen", q("state", "off")).status == 200
          && lit.handle("/api/screen", q("state", "on")).status == 200);
      check("screen calls in order", calls.toString().equals("[b30, b0, b255, dark, on]"));
      for (String bad : new String[] {"256", "-1", "", "3.5", "1e2", "abc", "0300"}) {
        check("screen brightness rejects '" + bad + "'", lit.handle("/api/screen", q("brightness", bad)).status == 400);
      }
      check("screen without a screen", api.handle("/api/screen", q("brightness", "30")).status == 400
          && api.handle("/api/screen", q("state", "on")).status == 400);
      check("screen calls untouched by bad input", calls.size() == 5);

      check("api non-api path", api.handle("/index.html", q()) == null && api.handle("/apix", q()) == null
          && api.handle("/", q()) == null);

      LocalApi.Response r = api.handle("/api/photos", q());
      String body = text(r);
      check("api photos json", r.status == 200 && "application/json".equals(r.mime) && r.file == null
          && body.startsWith("{\"photos\":[{\"id\":\"") && body.contains("\"mtime\":2000000")
          && body.contains("\"mtime\":1000000") && body.split("\"id\":").length == 3
          && body.contains("\"scanned\":") && body.endsWith("\"reason\":null}"));

      PhotoStore.Photo first = store.scan().photos.get(0);
      r = api.handle("/api/photo/" + first.id, q());
      check("api photo bytes", r.status == 200 && r.file != null && r.body == null
          && r.file.equals(first.file) && r.mime.equals("image/jpeg"));
      check("api photo unknown", api.handle("/api/photo/0000000000000000", q()).status == 404);
      check("api photo malformed id", api.handle("/api/photo/..%2Fetc", q()).status == 404
          && api.handle("/api/photo/../../etc/hosts", q()).status == 404
          && api.handle("/api/photo/", q()).status == 404
          && api.handle("/api/photo/ABCDEF0123456789", q()).status == 404
          && api.handle("/api/photo/" + first.id + "0", q()).status == 404);

      r = api.handle("/api/weather", q("lat", "31.778", "lon", "35.234"));
      WeatherService.Result direct = weather.get(31.778, 35.234);
      check("api weather passes through", r.status == direct.status && text(r).equals(direct.json)
          && r.status == 200 && "application/json".equals(r.mime));
      check("api rain missing without a rain service", api.handle("/api/rain", q("lat", "31.778", "lon", "35.234")).status == 404);
      FakeFetcher rainFetcher = new FakeFetcher();
      rainFetcher.body = "{\"rain\":1}";
      File rainCache = File.createTempFile("homehq-rain", ".json");
      rainCache.delete();
      LocalApi withRain = new LocalApi(store, weather).withRain(WeatherService.rain(rainFetcher, rainCache, clock));
      r = withRain.handle("/api/rain", q("lat", "31.778", "lon", "35.234"));
      check("api rain fetches the five-forecast url", r.status == 200 && text(r).contains("\"forecast\":{\"rain\":1}")
          && rainFetcher.url.equals(WeatherService.rainUrl(31.778, 35.234)));
      withRain.handle("/api/rain", q("lat", "31.778", "lon", "35.234"));
      check("api rain cached on its own", rainFetcher.calls == 1 && rainCache.exists());
      rainFetcher.fail = true;
      clock.now += 31 * MIN;
      r = withRain.handle("/api/rain", q("lat", "31.778", "lon", "35.234"));
      check("api rain failure serves stale", r.status == 200 && text(r).contains("\"stale\":true"));
      clock.now -= 31 * MIN;
      check("api rain bad params", withRain.handle("/api/rain", q("lat", "abc", "lon", "35")).status == 400);
      rainCache.delete();
      check("api weather bad params", api.handle("/api/weather", q()).status == 400
          && api.handle("/api/weather", q("lat", "abc", "lon", "35")).status == 400
          && api.handle("/api/weather", q("lat", "32")).status == 400
          && api.handle("/api/weather", q("lat", "NaN", "lon", "35")).status == 400
          && api.handle("/api/weather", q("lat", "95", "lon", "35")).status == 400);

      r = api.handle("/api/nope", q());
      check("api unknown route", r.status == 404 && text(r).equals("{\"error\":\"not-found\"}"));

      fetcher.fail = true;
      clock.now += 60 * MIN;
      r = api.handle("/api/weather", q("lat", "40", "lon", "10"));
      check("api weather unavailable passes status", r.status == 503);

      File gone = new File(System.getProperty("java.io.tmpdir"), "homehq-api-gone-" + System.nanoTime());
      r = new LocalApi(new PhotoStore(gone), weather).handle("/api/photos", q());
      check("api photos reason", text(r).contains("\"photos\":[]") && text(r).contains("\"reason\":\"missing\""));
      check("api status missing without a status", api.handle("/api/status", q()).status == 404);
    } finally {
      deleteTree(d);
      cache.delete();
    }
  }

  static class FakeWifi implements NetStatus.Wifi {
    String state = NetStatus.WIFI_CONNECTED;
    public String state() { return state; }
  }

  static class FakeProbe implements NetStatus.Probe {
    int calls;
    boolean online;
    public boolean online() {
      calls++;
      return online;
    }
  }

  static void statusChecks() throws Exception {
    check("error code http", WeatherService.errorCode(new WeatherService.HttpError(503)).equals("http-503"));
    check("error code timeout", WeatherService.errorCode(new java.net.SocketTimeoutException("Read timed out")).equals("timeout"));
    check("error code dns", WeatherService.errorCode(new java.net.UnknownHostException("api.open-meteo.com")).equals("dns"));
    check("error code connect", WeatherService.errorCode(new java.net.ConnectException("refused")).equals("connect"));
    check("error code no route", WeatherService.errorCode(new java.net.NoRouteToHostException("x")).equals("no-route"));
    check("error code tls", WeatherService.errorCode(new javax.net.ssl.SSLHandshakeException("cert not yet valid")).equals("tls"));
    check("error code other io", WeatherService.errorCode(new IOException("weird text")).equals("io"));
    check("error code runtime", WeatherService.errorCode(new IllegalStateException("bug")).equals("internal"));

    File dir = tempDir();
    try {
      FakeFetcher f = new FakeFetcher();
      FakeClock wall = new FakeClock();
      FakeClock mono = new FakeClock();
      wall.now = 1796750000000L;
      WeatherService weather = new WeatherService(f, new File(dir, "w.cache"), wall);
      FakeWifi wifi = new FakeWifi();
      FakeProbe probe = new FakeProbe();
      NetStatus status = new NetStatus(wifi, probe, weather, mono);
      LocalApi api = new LocalApi(new PhotoStore(dir), weather).withStatus(status);

      LocalApi.Response r = api.handle("/api/status", q());
      check("status before any weather probes", r.status == 200 && "application/json".equals(r.mime)
          && text(r).equals("{\"wifi\":\"connected\",\"internet\":false,\"weather\":{\"okAt\":null,\"error\":null}}")
          && probe.calls == 1);

      weather.get(31.778, 35.234);
      r = api.handle("/api/status", q());
      check("status weather ok: internet without a probe", text(r).equals(
          "{\"wifi\":\"connected\",\"internet\":true,\"weather\":{\"okAt\":1796750000000,\"error\":null}}")
          && probe.calls == 1);

      f.error = new java.net.UnknownHostException("api.open-meteo.com: secret detail");
      wall.now += 31 * MIN;
      weather.get(31.778, 35.234);
      probe.online = true;
      mono.now += NetStatus.PROBE_EVERY_MS;
      String body = text(api.handle("/api/status", q()));
      check("status weather failing: probe decides, short error, okAt kept", body.equals(
          "{\"wifi\":\"connected\",\"internet\":true,\"weather\":{\"okAt\":1796750000000,\"error\":\"dns\"}}")
          && probe.calls == 2 && !body.contains("secret"));

      probe.online = false;
      mono.now += 30 * 1000L;
      check("status probe at most once a minute", text(api.handle("/api/status", q())).contains("\"internet\":true")
          && probe.calls == 2);
      mono.now += 30 * 1000L;
      check("status probe again after a minute", text(api.handle("/api/status", q())).contains("\"internet\":false")
          && probe.calls == 3);

      wifi.state = NetStatus.WIFI_DISCONNECTED;
      mono.now += 5 * MIN;
      check("status disconnected: no probe", text(api.handle("/api/status", q())).startsWith(
          "{\"wifi\":\"disconnected\",\"internet\":false,") && probe.calls == 3);
      wifi.state = NetStatus.WIFI_OFF;
      check("status off", text(api.handle("/api/status", q())).startsWith("{\"wifi\":\"off\",\"internet\":false,"));

      f.error = new WeatherService.HttpError(503);
      wall.now += 31 * MIN;
      weather.get(31.778, 35.234);
      check("status http error code", text(api.handle("/api/status", q())).contains("\"error\":\"http-503\""));

      f.error = null;
      wall.now += 31 * MIN;
      weather.get(31.778, 35.234);
      wifi.state = NetStatus.WIFI_CONNECTED;
      check("status weather back: error cleared, okAt moves", text(api.handle("/api/status", q())).equals(
          "{\"wifi\":\"connected\",\"internet\":true,\"weather\":{\"okAt\":" + wall.now + ",\"error\":null}}"));

      WeatherService restarted = new WeatherService(f, new File(dir, "w.cache"), wall);
      check("status okAt survives a restart", restarted.okAt() == wall.now && !restarted.lastFetchOk()
          && restarted.lastError() == null);
    } finally {
      deleteTree(dir);
    }
  }

  static class FakeRadio implements WifiReconnect.Radio {
    boolean enabled = true;
    boolean connected;
    boolean refuse;
    int[] saved = {3, 7};
    final List<String> calls = new ArrayList<String>();
    public boolean enabled() { return enabled; }
    public boolean connected() { return connected; }
    public int[] saved() { return saved; }
    public boolean enable(int id) {
      calls.add("enable " + id);
      if (refuse && id == 7) {
        throw new SecurityException("uid 10050 cannot modify network 7");
      }
      return !refuse;
    }
    public boolean select(int id) {
      calls.add("select " + id);
      if (refuse) {
        throw new SecurityException("uid 10050 cannot modify network " + id);
      }
      return true;
    }
    public boolean reconnect() {
      calls.add("reconnect");
      return true;
    }
  }

  static void reconnectChecks() {
    FakeRadio radio = new FakeRadio();
    final List<String> logs = new ArrayList<String>();
    WifiReconnect.Log log = new WifiReconnect.Log() {
      public void info(String m) { logs.add("I " + m); }
      public void warn(String m) { logs.add("W " + m); }
    };
    WifiReconnect w = new WifiReconnect(radio, log);
    long t = 1000;
    radio.connected = true;
    check("reconnect connected: nothing", !w.check(t) && radio.calls.isEmpty());

    radio.connected = false;
    long downStart = t += MIN;
    check("reconnect first minute down: wait", !w.check(downStart));
    check("reconnect one minute down: wait", !w.check(t += MIN) && radio.calls.isEmpty());
    check("reconnect two minutes down: select the first saved network and reconnect", w.check(t += MIN)
        && radio.calls.toString().equals("[select 3, reconnect]")
        && logs.toString().equals("[I Wi-Fi disconnected 2+ min; selected saved network and reconnected]"));

    boolean quiet = true;
    for (int i = 0; i < 29; i++) {
      quiet = quiet && w.check(t += MIN) && logs.size() == 1;
    }
    check("reconnect every minute while down, without logging the same outcome", quiet && radio.calls.size() == 60
        && !radio.calls.contains("enable 3") && !radio.calls.contains("select 7"));
    check("reconnect reminder after 30 min of attempts", w.check(t += MIN) && logs.size() == 2
        && logs.get(1).equals("I Wi-Fi still down after 32 min; 31 reconnect attempts"));

    radio.refuse = true;
    check("reconnect a new refusal is logged once", w.check(t += MIN) && w.check(t += MIN) && logs.size() == 3
        && logs.get(2).equals("W Reconnect attempt 32: select network 3 failed: "
            + "java.lang.SecurityException: uid 10050 cannot modify network 3"));
    radio.refuse = false;
    check("reconnect accepted again is logged once", w.check(t += MIN) && w.check(t += MIN) && logs.size() == 4
        && logs.get(3).equals("I Reconnect attempt 34: select and reconnect() now accepted"));

    radio.connected = true;
    check("reconnect one line when Wi-Fi is back", !w.check(t += MIN) && logs.size() == 5
        && logs.get(4).equals("I Wi-Fi back after " + (t - downStart) / MIN + " min"));
    check("reconnect connected again: nothing more", !w.check(t += MIN) && logs.size() == 5);

    radio.connected = false;
    w.check(t += MIN);
    w.check(t += MIN);
    radio.connected = true;
    check("reconnect a short drop says nothing", !w.check(t += MIN) && logs.size() == 5);
    radio.connected = false;
    check("reconnect back up resets the 2 minutes", !w.check(t += MIN) && !w.check(t += MIN) && w.check(t += MIN));

    radio.calls.clear();
    logs.clear();
    radio.enabled = false;
    check("reconnect Wi-Fi off stays off, quietly", !w.check(t += MIN) && !w.check(t += 10 * MIN)
        && radio.calls.isEmpty() && logs.isEmpty());

    radio.enabled = true;
    radio.refuse = true;
    w.check(t += MIN);
    w.check(t += MIN);
    check("reconnect reports refusals exactly on the first attempt", w.check(t += MIN) && logs.size() == 2
        && logs.get(1).equals("W select network 3 failed: java.lang.SecurityException: uid 10050 cannot modify network 3"));

    radio.saved = new int[0];
    radio.refuse = false;
    w.reset();
    logs.clear();
    w.check(t += MIN);
    w.check(t += MIN);
    check("reconnect with no saved network still reconnects and says so", w.check(t += MIN)
        && logs.get(1).equals("W no saved network"));
    radio.saved = new int[] {3, 7};

    radio.calls.clear();
    w.reset();
    check("reconnect reset waits 2 minutes again", !w.check(t += MIN) && !w.check(t += MIN) && radio.calls.isEmpty());

    logs.clear();
    radio.calls.clear();
    radio.connected = true;
    radio.refuse = false;
    w.startupCheck();
    check("startup check: only enables, never selects or reconnects", radio.calls.toString().equals("[enable 3, enable 7]")
        && logs.toString().equals("[I Startup check: enableNetwork(3) ok, I Startup check: enableNetwork(7) ok]"));
    logs.clear();
    radio.refuse = true;
    w.startupCheck();
    check("startup check: refusals with the exact error", logs.toString().equals(
        "[W Startup check: enableNetwork(3) refused, "
        + "W Startup check: enableNetwork(7) java.lang.SecurityException: uid 10050 cannot modify network 7]"));
    logs.clear();
    radio.calls.clear();
    radio.connected = false;
    w.startupCheck();
    radio.connected = true;
    radio.enabled = false;
    w.startupCheck();
    check("startup check: only while Wi-Fi is on and connected", radio.calls.isEmpty() && logs.isEmpty());
  }
}
