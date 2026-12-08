package com.wesbos.homehq;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.net.URLConnection;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocketFactory;

/** HTTPS GET with a caller-supplied socket factory and the default hostname verifier. */
final class HttpsFetcher implements WeatherService.Fetcher {
  private static final int CONNECT_TIMEOUT_MS = 10000;
  private static final int READ_TIMEOUT_MS = 15000;
  private static final int MAX_BYTES = 2 * 1024 * 1024;

  private final SSLSocketFactory factory;

  HttpsFetcher(SSLSocketFactory factory) {
    this.factory = factory;
  }

  @Override
  public String get(String url) throws IOException {
    URLConnection raw = new URL(url).openConnection();
    if (!(raw instanceof HttpsURLConnection)) throw new IOException("not https: " + url);
    HttpsURLConnection conn = (HttpsURLConnection) raw;
    try {
      conn.setSSLSocketFactory(factory);
      conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
      conn.setReadTimeout(READ_TIMEOUT_MS);
      conn.setRequestMethod("GET");
      int code = conn.getResponseCode();
      if (code != 200) {
        throw new WeatherService.HttpError(code);
      }
      InputStream in = conn.getInputStream();
      try {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) {
          out.write(buf, 0, n);
          if (out.size() > MAX_BYTES) throw new IOException("response too large");
        }
        return new String(out.toByteArray(), "UTF-8");
      } finally {
        in.close();
      }
    } finally {
      conn.disconnect();
    }
  }
}
