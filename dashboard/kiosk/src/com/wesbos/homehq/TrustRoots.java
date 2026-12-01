package com.wesbos.homehq;

import java.io.InputStream;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

/** Trust helpers: the platform roots plus one bundled root the device lacks. No android.* imports. */
final class TrustRoots {
  private TrustRoots() {}

  static X509TrustManager platformTrustManager() throws Exception {
    return firstX509(null);
  }

  /** Accepts a chain if the platform manager or a manager holding only the PEM's certificate does. */
  static X509TrustManager withExtraRoot(final X509TrustManager platform, InputStream pem)
      throws Exception {
    X509Certificate extra = readCert(pem);
    KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
    store.load(null, null);
    store.setCertificateEntry("extra-root", extra);
    final X509TrustManager extraOnly = firstX509(store);
    return new X509TrustManager() {
      @Override
      public void checkClientTrusted(X509Certificate[] chain, String authType)
          throws CertificateException {
        try {
          platform.checkClientTrusted(chain, authType);
        } catch (CertificateException e) {
          extraOnly.checkClientTrusted(chain, authType);
        }
      }

      @Override
      public void checkServerTrusted(X509Certificate[] chain, String authType)
          throws CertificateException {
        try {
          platform.checkServerTrusted(chain, authType);
        } catch (CertificateException e) {
          extraOnly.checkServerTrusted(chain, authType);
        }
      }

      @Override
      public X509Certificate[] getAcceptedIssuers() {
        X509Certificate[] a = platform.getAcceptedIssuers();
        X509Certificate[] b = extraOnly.getAcceptedIssuers();
        X509Certificate[] all = new X509Certificate[a.length + b.length];
        System.arraycopy(a, 0, all, 0, a.length);
        System.arraycopy(b, 0, all, a.length, b.length);
        return all;
      }
    };
  }

  static SSLSocketFactory socketFactory(X509TrustManager tm) throws Exception {
    SSLContext context = SSLContext.getInstance("TLS");
    context.init(null, new TrustManager[] {tm}, null);
    return context.getSocketFactory();
  }

  static X509Certificate readCert(InputStream in) throws Exception {
    return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(in);
  }

  static String sha256Hex(X509Certificate cert) throws Exception {
    byte[] digest = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
    StringBuilder sb = new StringBuilder();
    for (byte b : digest) sb.append(String.format("%02x", b & 0xff));
    return sb.toString();
  }

  private static X509TrustManager firstX509(KeyStore store) throws Exception {
    TrustManagerFactory factory =
        TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
    factory.init(store);
    for (TrustManager tm : factory.getTrustManagers()) {
      if (tm instanceof X509TrustManager) return (X509TrustManager) tm;
    }
    throw new IllegalStateException("no X509TrustManager");
  }
}
