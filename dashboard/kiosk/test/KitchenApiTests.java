package com.wesbos.homehq;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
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
  }

  static class FakeFetcher implements WeatherService.Fetcher {
    int calls;
    boolean fail;
    String body = "{\"x\":1}";
    public String get(String url) throws IOException {
      calls++;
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
        + "&hourly=temperature_2m,precipitation_probability,weather_code,is_day"
        + "&current=temperature_2m,weather_code,is_day"
        + "&daily=temperature_2m_max,temperature_2m_min"
        + "&timezone=Asia%2FJerusalem&forecast_days=2"));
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
}
