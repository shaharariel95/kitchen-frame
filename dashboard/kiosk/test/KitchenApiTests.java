package com.wesbos.homehq;

import java.io.FileInputStream;
import java.io.InputStream;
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
  }
}
