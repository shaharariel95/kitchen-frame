package com.wesbos.homehq;

import java.io.FileInputStream;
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
  }
}
